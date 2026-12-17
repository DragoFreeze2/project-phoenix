import React, { useEffect, useId, useRef, useState } from 'react';
import { Button as GlassButton } from 'glisse';
import {
  AlertCircle,
  ArrowUp,
  Camera,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  Trash2,
  Vault,
  X,
} from 'lucide-react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { sendDevTicketToWorker } from '../services/devBridge';
import {
  buildFullAppContext,
  resumePendingAiJob,
  runPhoenixAgentTurn,
  type PendingDevTicket,
  type PhoenixProgressStep,
} from '../services/phoenixAgent';
import { triggerHaptic } from '../services/haptics';
import { usePhoenix } from '../store/phoenixContext';
import type { BuildingId, CinemaMediaItem } from '../types/phoenix';
import { newId } from '../utils/safety';
import { formatMoney } from '../utils/vaultHelpers';
import { CinemaVideoCard } from './cinema/CinemaVideoCard';

interface PhoenixAIModalProps {
  open: boolean;
  prefillPrompt?: string;
  onConsumePrefill: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
  onNavigateBuilding?: (building: BuildingId) => void;
}

interface QuickActionPrompt {
  label: string;
  prompt: string;
  autoSend?: boolean;
}

const QUICK_PROMPTS: QuickActionPrompt[] = [
  {
    label: 'Day Overview',
    prompt: 'Give me a sharp status check of my day across UKH, prayers, nutrition, and tasks.',
    autoSend: true,
  },
  {
    label: 'Tell Antigravity',
    prompt: "Tell Antigravity I don't like ",
    autoSend: false,
  },
  {
    label: 'Watch Video',
    prompt: 'Watch this YouTube video and summarize the key points: ',
    autoSend: false,
  },
  {
    label: 'Log Meal',
    prompt: 'Log my meal: ',
    autoSend: false,
  },
  {
    label: 'Add Exam / Quiz',
    prompt: 'Add an exam: ',
    autoSend: false,
  },
];

const GeminiSparkle: React.FC<{ size?: number; pulse?: boolean }> = ({
  size = 20,
  pulse = false,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    style={{
      flexShrink: 0,
      animation: pulse ? 'pulse 1.4s ease-in-out infinite' : undefined,
    }}
  >
    <defs>
      <linearGradient id="phoenix-gemini-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#4285F4" />
        <stop offset="52%" stopColor="#9B72CB" />
        <stop offset="100%" stopColor="#D96570" />
      </linearGradient>
    </defs>
    <path
      d="M12 2C12.35 7.45 16.55 11.65 22 12C16.55 12.35 12.35 16.55 12 22C11.65 16.55 7.45 12.35 2 12C7.45 11.65 11.65 7.45 12 2Z"
      fill="url(#phoenix-gemini-grad)"
    />
  </svg>
);

const GeminiSpinner: React.FC<{ size?: number }> = ({ size = 18 }) => {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{
        flexShrink: 0,
        animation: 'phoenix-ai-spin 0.85s linear infinite',
      }}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="35%" stopColor="#9B72CB" />
          <stop offset="70%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#D96570" />
        </linearGradient>
      </defs>
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="rgba(255, 255, 255, 0.08)"
        strokeWidth="2.4"
      />
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke={`url(#${gradId})`}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray="38 20"
      />
    </svg>
  );
};

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRe =
    /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^*\n]+?\*|https?:\/\/[^\s)<>]+)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    const k = `${keyPrefix}-${partIdx++}`;

    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={k} style={{ fontWeight: 650, color: '#f8fafc' }}>
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={k}
          className="mono"
          style={{
            fontSize: '0.88em',
            padding: '1px 5px',
            borderRadius: '6px',
            background: 'rgba(255, 255, 255, 0.08)',
            color: '#d3e3fd',
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={k} style={{ fontStyle: 'italic', color: '#c4c7c5' }}>
          {token.slice(1, -1)}
        </em>
      );
    } else if (/^https?:\/\//.test(token)) {
      nodes.push(
        <a
          key={k}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: '#8ab4f8', textDecoration: 'underline', wordBreak: 'break-all' }}
        >
          {token}
        </a>
      );
    } else {
      nodes.push(token);
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

function renderGeminiMarkdown(content: string): React.ReactNode {
  const blocks: React.ReactNode[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <pre
          key={`b-${blockKey++}`}
          className="mono"
          style={{
            margin: '8px 0',
            padding: '10px 12px',
            borderRadius: '12px',
            background: '#1e1f20',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            fontSize: '12.5px',
            lineHeight: 1.5,
            overflowX: 'auto',
            color: '#e3e3e3',
          }}
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Headings (# / ## / ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(
        <div
          key={`b-${blockKey++}`}
          style={{
            fontSize: level === 1 ? '17px' : level === 2 ? '15.5px' : '14.5px',
            fontWeight: 650,
            color: '#f8fafc',
            marginTop: blocks.length === 0 ? '0px' : '12px',
            marginBottom: '4px',
            lineHeight: 1.35,
          }}
        >
          {renderInlineMarkdown(headingMatch[2], `h-${blockKey}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // Unordered bullet list (* or -)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul
          key={`b-${blockKey++}`}
          style={{
            margin: '4px 0 8px',
            paddingLeft: '18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
          }}
        >
          {items.map((item, idx) => (
            <li key={`li-${blockKey}-${idx}`} style={{ paddingLeft: '2px' }}>
              {renderInlineMarkdown(item, `ul-${blockKey}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered numbered list (1. 2. ...)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={`b-${blockKey++}`}
          style={{
            margin: '4px 0 8px',
            paddingLeft: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
          }}
        >
          {items.map((item, idx) => (
            <li key={`oli-${blockKey}-${idx}`} style={{ paddingLeft: '2px' }}>
              {renderInlineMarkdown(item, `ol-${blockKey}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Regular paragraph line
    blocks.push(
      <p key={`b-${blockKey++}`} style={{ margin: '0 0 8px' }}>
        {renderInlineMarkdown(line, `p-${blockKey}`)}
      </p>
    );
    i += 1;
  }

  return blocks;
}

function compressImageFileToJpeg(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const maxDim = 1280;
        const ratio = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const PhoenixAIModal: React.FC<PhoenixAIModalProps> = ({
  open,
  prefillPrompt,
  onConsumePrefill,
  onClose,
  onOpenSettings,
  onNavigateBuilding,
}) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [progressSteps, setProgressSteps] = useState<PhoenixProgressStep[]>([]);
  const [streamingReply, setStreamingReply] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedCtx, setCopiedCtx] = useState(false);
  const [attachedShot, setAttachedShot] = useState<string | null>(null);
  const [lastRagStats, setLastRagStats] = useState<{
    retrievedCount: number;
    totalChunks: number;
    retrievalMs: number;
  } | null>(null);
  const [pendingTicket, setPendingTicket] = useState<
    (PendingDevTicket & { sending?: boolean }) | null
  >(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && prefillPrompt) {
      setInput(prefillPrompt);
      onConsumePrefill();
    }
  }, [open, prefillPrompt, onConsumePrefill]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [
    state.chatHistory.length,
    open,
    loading,
    pendingTicket,
    progressSteps.length,
    streamingReply.length,
  ]);

  const dialogRef = useRef<HTMLDivElement>(null);
  const resumingRef = useRef(false);
  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    const token = (state.settings.vpsToken || '').trim();
    if (!token) return;
    const tryResume = async () => {
      if (loading || resumingRef.current) return;
      resumingRef.current = true;
      try {
        const res = await resumePendingAiJob({
          vpsUrl: state.settings.vpsUrl,
          vpsToken: token,
          onStatus: (label, kind) => {
            setLoading(true);
            setProgressSteps([{ id: 'resume', label, status: 'running', kind }]);
          },
          onStreamText: (txt) => setStreamingReply(txt),
        });
        if (res) {
          if (res.isError && res.prompt) {
            setLastFailedPrompt(res.prompt);
          } else {
            triggerHaptic('success');
          }
          updateState((prev) => ({
            ...prev,
            chatHistory: [
              ...prev.chatHistory,
              {
                id: newId('msg'),
                role: 'assistant',
                content: res.reply,
                timestamp: new Date().toISOString(),
              },
            ],
          }));
        }
      } finally {
        resumingRef.current = false;
        setLoading(false);
        setProgressSteps([]);
        setStreamingReply('');
      }
    };

    if (open) {
      void tryResume();
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void tryResume();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [open, loading, state.settings.vpsToken, state.settings.vpsUrl, updateState]);

  if (!open) return null;

  const confirmPendingTicket = async () => {
    if (!pendingTicket || pendingTicket.sending) return;
    triggerHaptic('light');
    const draft = pendingTicket;
    setPendingTicket({ ...draft, sending: true });

    const res = await sendDevTicketToWorker({
      workerUrl: state.settings.pushWorkerUrl,
      title: draft.title,
      userFeedback: draft.userFeedback,
      aiSummary: draft.aiSummary,
      includeScreenshot: draft.includeScreenshot,
      attachedScreenshotDataUrl: draft.attachedScreenshotDataUrl,
    });

    setPendingTicket(null);

    if (!res.ok) {
      updateState((prev) => ({
        ...prev,
        chatHistory: [
          ...prev.chatHistory,
          {
            id: newId('msg'),
            role: 'assistant',
            content: `Couldn't send to Antigravity: ${res.error || 'Request failed'}.`,
            timestamp: new Date().toISOString(),
            actions: [{ tool: 'send_to_dev_ai', label: `Dev Inbox failed: ${res.error || 'error'}`, ok: false }],
          },
        ],
      }));
      return;
    }

    triggerHaptic('success');
    const issueSuffix = res.issueNumber ? ` · Issue #${res.issueNumber}` : '';
    const label = `Sent to Antigravity (${res.id})${issueSuffix}${res.hasScreenshot ? ' + screenshot' : ''}`;
    updateState((prev) => ({
      ...prev,
      chatHistory: [
        ...prev.chatHistory,
        {
          id: newId('msg'),
          role: 'assistant',
          content: `Saved to \`/dev/inbox\` as \`${res.id}\`. Antigravity will see it on the next check.`,
          timestamp: new Date().toISOString(),
          actions: [{ tool: 'send_to_dev_ai', label, ok: true }],
        },
      ],
    }));
  };

  const cancelPendingTicket = () => {
    if (!pendingTicket || pendingTicket.sending) return;
    triggerHaptic('light');
    setPendingTicket(null);
    updateState((prev) => ({
      ...prev,
      chatHistory: [
        ...prev.chatHistory,
        {
          id: newId('msg'),
          role: 'assistant',
          content: "Canceled — didn't send anything to Antigravity.",
          timestamp: new Date().toISOString(),
        },
      ],
    }));
  };

  const handleAttachPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressImageFileToJpeg(file);
    if (compressed) {
      triggerHaptic('light');
      setAttachedShot(compressed);
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || loading) return;

    triggerHaptic('light');
    const shotToSend = attachedShot;
    const userMsg = {
      id: newId('msg'),
      role: 'user' as const,
      content: shotToSend ? `${prompt}\n[Screenshot attached]` : prompt,
      timestamp: new Date().toISOString(),
    };

    updateState((prev) => ({
      ...prev,
      chatHistory: [...prev.chatHistory, userMsg],
    }));
    setInput('');
    setAttachedShot(null);
    setProgressSteps([]);
    setStreamingReply('');
    setLastFailedPrompt(null);
    setLoading(true);

    try {
      const { reply, actions, ragStats, pendingDevTicket, mediaCards } = await runPhoenixAgentTurn(
        prompt,
        state,
        todayKey,
        updateState,
        {
          attachedScreenshotDataUrl: shotToSend,
          onProgress: (steps) => setProgressSteps(steps),
          onStreamText: (txt) => setStreamingReply(txt),
        }
      );
      if (ragStats) {
        setLastRagStats({
          retrievedCount: ragStats.retrievedCount,
          totalChunks: ragStats.totalChunks,
          retrievalMs: ragStats.retrievalMs,
        });
      }
      if (pendingDevTicket) {
        setPendingTicket(pendingDevTicket);
      }
      if (actions.some((a) => a.ok)) {
        triggerHaptic('success');
      }
      updateState((prev) => ({
        ...prev,
        chatHistory: [
          ...prev.chatHistory,
          {
            id: newId('msg'),
            role: 'assistant',
            content: reply,
            timestamp: new Date().toISOString(),
            actions: actions.length > 0 ? actions : undefined,
            mediaCards: mediaCards && mediaCards.length > 0 ? mediaCards : undefined,
          },
        ],
      }));
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'Request failed';
      const isAuthError = /\b(401|403)\b|api key|api_key|invalid key|permission denied/i.test(rawMessage);
      const isFriendlyError =
        rawMessage.startsWith('Connection paused') ||
        rawMessage.startsWith('Gemini took too long') ||
        rawMessage.startsWith('Gemini servers are temporarily busy') ||
        rawMessage.startsWith('Free-tier rate limit');
      const errorContent = isFriendlyError
        ? rawMessage
        : isAuthError
          ? `Error talking to Gemini: ${rawMessage}. Check your API key in Settings.`
          : `Error talking to Gemini: ${rawMessage}`;
      setLastFailedPrompt(prompt);
      updateState((prev) => ({
        ...prev,
        chatHistory: [
          ...prev.chatHistory,
          {
            id: newId('msg'),
            role: 'assistant',
            content: errorContent,
            timestamp: new Date().toISOString(),
          },
        ],
      }));
    } finally {
      setLoading(false);
      setProgressSteps([]);
      setStreamingReply('');
    }
  };

  const copyContextForExternalAI = async () => {
    const summary = `Project Phoenix Live Snapshot:\n${buildFullAppContext(state, todayKey)}`;
    try {
      await navigator.clipboard.writeText(summary);
      triggerHaptic('light');
      setCopiedCtx(true);
      window.setTimeout(() => setCopiedCtx(false), 1800);
    } catch {
      // Clipboard fallback
    }
  };

  const canSend = Boolean(input.trim()) && !loading;
  const hasUserMessages = state.chatHistory.some((m) => m.role === 'user');

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="phoenix-ai-title"
      style={{
        padding: 0,
        background: '#131314',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        alignItems: 'stretch',
        justifyContent: 'center',
      }}
    >
      <style>{`@keyframes phoenix-ai-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      <div
        ref={dialogRef}
        tabIndex={-1}
        data-building="townhall"
        style={{
          background: '#131314',
          width: '100%',
          maxWidth: '760px',
          height: '100dvh',
          maxHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          outline: 'none',
        }}
      >
        {/* Minimal Gemini-style Full-Screen Top Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 'calc(14px + env(safe-area-inset-top, 0px)) 16px 12px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <GeminiSparkle size={22} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2
                  id="phoenix-ai-title"
                  style={{
                    margin: 0,
                    fontSize: '17px',
                    fontWeight: 600,
                    letterSpacing: '-0.015em',
                    color: '#e3e3e3',
                  }}
                >
                  Phoenix
                </h2>
                {state.settings.geminiApiKey && (
                  <span
                    className="mono"
                    style={{
                      fontSize: '10.5px',
                      color: '#9aa0a6',
                      background: 'rgba(255, 255, 255, 0.06)',
                      padding: '2px 7px',
                      borderRadius: '8px',
                    }}
                  >
                    {state.settings.geminiModel.replace(/^gemini-/, '')}
                  </span>
                )}
              </div>
              <div
                className="mono"
                style={{
                  fontSize: '10.5px',
                  color: '#8e918f',
                  marginTop: '1px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {state.settings.geminiApiKey
                  ? lastRagStats
                    ? `RAG · ${lastRagStats.retrievedCount}/${lastRagStats.totalChunks} chunks · ${lastRagStats.retrievalMs}ms`
                    : 'Vector RAG · Ready'
                  : 'Connect Gemini API key in Settings'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={copyContextForExternalAI}
              aria-label={copiedCtx ? 'City snapshot copied' : 'Copy city context'}
              title={copiedCtx ? 'Copied!' : 'Copy city snapshot'}
              style={{
                width: 36,
                height: 36,
                minWidth: 36,
                minHeight: 36,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '12px',
                color: copiedCtx ? '#34d399' : '#c4c7c5',
                cursor: 'pointer',
              }}
            >
              {copiedCtx ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Copy size={15} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label="Clear chat history"
              title="Clear chat"
              onClick={() => {
                triggerHaptic('light');
                updateState((prev) => ({
                  ...prev,
                  chatHistory: [],
                }));
                setPendingTicket(null);
                setAttachedShot(null);
                setLastFailedPrompt(null);
                setStreamingReply('');
                setProgressSteps([]);
              }}
              style={{
                width: 36,
                height: 36,
                minWidth: 36,
                minHeight: 36,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '12px',
                color: '#c4c7c5',
                cursor: 'pointer',
              }}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Close Phoenix AI"
              onClick={onClose}
              style={{
                width: 36,
                height: 36,
                minWidth: 36,
                minHeight: 36,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '12px',
                color: '#e3e3e3',
                cursor: 'pointer',
              }}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Missing API key prompt (only shown if key not set) */}
        {!state.settings.geminiApiKey && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              margin: '10px 16px 0',
              padding: '10px 12px',
              borderRadius: '14px',
              background: 'rgba(66, 133, 244, 0.12)',
              border: '1px solid rgba(66, 133, 244, 0.28)',
              flexShrink: 0,
            }}
          >
            <span style={{ fontSize: '12.5px', color: '#d3e3fd' }}>
              Add your free Gemini API key to chat
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <a
                href="https://aistudio.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '12px',
                  color: '#a8c7fa',
                  textDecoration: 'none',
                  padding: '6px 8px',
                }}
              >
                AI Studio <ExternalLink size={12} aria-hidden="true" />
              </a>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onOpenSettings}
                style={{ minHeight: 34, padding: '0 12px' }}
              >
                Settings
              </button>
            </div>
          </div>
        )}

        {/* Gemini-Style Borderless Chat Feed */}
        <div
          ref={scrollRef}
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '18px 16px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {!hasUserMessages && (
            <div style={{ padding: '14px 4px 4px' }}>
              <div
                style={{
                  fontSize: '26px',
                  fontWeight: 600,
                  letterSpacing: '-0.025em',
                  lineHeight: 1.2,
                  background: 'linear-gradient(90deg, #4285F4 0%, #9B72CB 52%, #D96570 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                Hello, Muhannad
              </div>
              <div style={{ fontSize: '15px', color: '#8e918f', marginTop: '4px' }}>
                How can I help with your day?
              </div>
            </div>
          )}

          {state.chatHistory.map((m) =>
            m.role === 'user' ? (
              <div
                key={m.id}
                style={{
                  alignSelf: 'flex-end',
                  maxWidth: '84%',
                  background: '#282a2c',
                  color: '#e3e3e3',
                  padding: '11px 16px',
                  borderRadius: '20px 20px 6px 20px',
                  fontSize: '14.5px',
                  lineHeight: 1.5,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                {m.content}
              </div>
            ) : (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  width: '100%',
                }}
              >
                <div style={{ paddingTop: '2px' }}>
                  <GeminiSparkle size={18} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {m.actions && m.actions.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '6px',
                        marginBottom: '8px',
                      }}
                    >
                      {m.actions.map((act, idx) => (
                        <div
                          key={`${m.id}-act-${idx}`}
                          className="mono"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '11px',
                            lineHeight: 1.3,
                            padding: '4px 9px',
                            borderRadius: '10px',
                            background: act.ok
                              ? 'rgba(52, 211, 153, 0.1)'
                              : 'rgba(248, 113, 113, 0.12)',
                            border: act.ok
                              ? '1px solid rgba(52, 211, 153, 0.24)'
                              : '1px solid rgba(248, 113, 113, 0.28)',
                            color: act.ok ? '#6ee7b7' : '#fca5a5',
                          }}
                        >
                          {act.ok ? (
                            <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                          ) : (
                            <AlertCircle size={12} aria-hidden="true" />
                          )}
                          <span>{act.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {m.mediaCards && m.mediaCards.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        marginBottom: '10px',
                        minWidth: 0,
                        maxWidth: '100%',
                      }}
                    >
                      {m.mediaCards.map((card, idx) => {
                        if (card.kind === 'cinema_media') {
                          return (
                            <CinemaVideoCard
                              key={`${m.id}-media-${card.item.id}`}
                              item={card.item}
                              vpsUrl={state.settings.vpsUrl}
                              vpsToken={state.settings.vpsToken}
                              compact
                              onUpdated={(updated: CinemaMediaItem) => {
                                updateState((prev) => ({
                                  ...prev,
                                  chatHistory: prev.chatHistory.map((msg) =>
                                    msg.id !== m.id || !msg.mediaCards
                                      ? msg
                                      : {
                                          ...msg,
                                          mediaCards: msg.mediaCards.map((c) =>
                                            c.kind === 'cinema_media' && c.item.id === updated.id
                                              ? { ...c, item: updated }
                                              : c
                                          ),
                                        }
                                  ),
                                }));
                              }}
                              onDeleted={(deletedId: string) => {
                                updateState((prev) => ({
                                  ...prev,
                                  chatHistory: prev.chatHistory.map((msg) => {
                                    if (msg.id !== m.id || !msg.mediaCards) return msg;
                                    const nextCards = msg.mediaCards.filter(
                                      (c) => !(c.kind === 'cinema_media' && c.item.id === deletedId)
                                    );
                                    return {
                                      ...msg,
                                      mediaCards: nextCards.length > 0 ? nextCards : undefined,
                                    };
                                  }),
                                }));
                              }}
                            />
                          );
                        }
                        const openIous = card.owedToMeCount + card.iOweCount;
                        return (
                          <div
                            key={`${m.id}-vault-${idx}`}
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '10px',
                              padding: '12px 14px',
                              borderRadius: '16px',
                              background: 'rgba(5, 150, 105, 0.1)',
                              border: '1px solid rgba(5, 150, 105, 0.3)',
                              minWidth: 0,
                              maxWidth: '100%',
                              boxSizing: 'border-box',
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 }}>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '12px',
                                  fontWeight: 600,
                                  color: '#6ee7b7',
                                }}
                              >
                                <Vault size={14} aria-hidden="true" />
                                <span>The Vault</span>
                              </div>
                              <div
                                className="mono"
                                style={{
                                  fontSize: '13.5px',
                                  fontWeight: 600,
                                  color: '#f3f4f6',
                                  overflowWrap: 'anywhere',
                                }}
                              >
                                {formatMoney(card.iqdNet, 'IQD')} · {formatMoney(card.usdNet, 'USD')}
                              </div>
                              <div style={{ fontSize: '11.5px', color: 'rgba(229, 231, 235, 0.78)' }}>
                                {openIous === 0
                                  ? 'No open IOUs'
                                  : `Owed to me: ${card.owedToMeCount} · I owe: ${card.iOweCount}`}
                              </div>
                            </div>
                            {onNavigateBuilding && (
                              <GlassButton
                                variant="glass"
                                size="md"
                                tint="#10b981"
                                onClick={() => {
                                  triggerHaptic('light');
                                  onNavigateBuilding('vault');
                                }}
                                style={{ minHeight: 44, paddingLeft: 14, paddingRight: 14, flexShrink: 0 }}
                              >
                                Open Vault
                              </GlassButton>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: '14.5px',
                      lineHeight: 1.62,
                      color: '#e3e3e3',
                      wordBreak: 'break-word',
                    }}
                  >
                    {renderGeminiMarkdown(m.content)}
                  </div>
                </div>
              </div>
            )
          )}

          {loading && (
            <div
              role="status"
              aria-live="polite"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                padding: '2px 0',
              }}
            >
              {progressSteps.length === 0 ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <GeminiSpinner size={18} />
                  <span style={{ fontSize: '14px', color: '#c4c7c5' }}>Connecting…</span>
                </div>
              ) : (
                progressSteps.map((step) => {
                  const isRunning = step.status === 'running';
                  const isError = step.status === 'error';
                  const isThinking = step.kind === 'think';
                  return (
                    <div
                      key={step.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        fontSize: isRunning ? '14px' : '12.5px',
                        color: isRunning ? '#e3e3e3' : isError ? '#fca5a5' : '#9aa0a6',
                        fontWeight: isRunning ? 500 : 400,
                      }}
                    >
                      {isRunning ? (
                        isThinking ? (
                          <GeminiSparkle size={16} pulse />
                        ) : (
                          <GeminiSpinner size={16} />
                        )
                      ) : isError ? (
                        <AlertCircle size={14} color="#fca5a5" aria-hidden="true" />
                      ) : (
                        <Check size={14} color="#4ade80" aria-hidden="true" />
                      )}
                      <span>{step.label}</span>
                    </div>
                  );
                })
              )}

              {streamingReply.trim() && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '12px',
                    width: '100%',
                    marginTop: '4px',
                  }}
                >
                  <div style={{ paddingTop: '2px' }}>
                    <GeminiSparkle size={18} pulse />
                  </div>
                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: '14.5px',
                      lineHeight: 1.62,
                      color: '#e3e3e3',
                      wordBreak: 'break-word',
                    }}
                  >
                    {renderGeminiMarkdown(streamingReply)}
                  </div>
                </div>
              )}
            </div>
          )}

          {!loading && lastFailedPrompt && (
            <div style={{ display: 'flex', alignItems: 'center', paddingLeft: '30px' }}>
              <GlassButton
                variant="glass"
                size="lg"
                tint="#f4f1ea"
                onClick={() => void sendMessage(lastFailedPrompt)}
                style={{ height: 44, minHeight: 44, padding: '0 18px', fontWeight: 600 }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <RotateCcw size={15} aria-hidden="true" />
                  Retry
                </span>
              </GlassButton>
            </div>
          )}

          {pendingTicket && (
            <div
              role="region"
              aria-label="Confirm sending to Antigravity"
              style={{
                background: '#1e1f20',
                border: '1px solid rgba(168, 199, 250, 0.28)',
                borderRadius: '18px',
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <GeminiSparkle size={16} />
                  <span style={{ fontSize: '13.5px', fontWeight: 600, color: '#e3e3e3' }}>
                    Send to Antigravity?
                  </span>
                </div>
                {pendingTicket.includeScreenshot && (
                  <span
                    className="mono"
                    style={{
                      fontSize: '10.5px',
                      color: '#a8c7fa',
                      background: 'rgba(168, 199, 250, 0.12)',
                      padding: '2px 7px',
                      borderRadius: '8px',
                    }}
                  >
                    + screenshot
                  </span>
                )}
              </div>

              <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#f8fafc' }}>
                {pendingTicket.title}
              </div>
              {pendingTicket.aiSummary && (
                <div style={{ fontSize: '12.5px', lineHeight: 1.45, color: '#c4c7c5' }}>
                  {pendingTicket.aiSummary}
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                <GlassButton
                  variant="glass"
                  size="lg"
                  tint="#f4f1ea"
                  disabled={Boolean(pendingTicket.sending)}
                  onClick={cancelPendingTicket}
                  style={{ flex: 1, height: 42, minHeight: 42, fontWeight: 600 }}
                >
                  Cancel
                </GlassButton>
                <GlassButton
                  variant="glass"
                  size="lg"
                  tint="#fbbf24"
                  disabled={Boolean(pendingTicket.sending)}
                  onClick={() => void confirmPendingTicket()}
                  style={{ flex: 1.4, height: 42, minHeight: 42, fontWeight: 600 }}
                >
                  {pendingTicket.sending ? 'Sending...' : 'Send to Antigravity'}
                </GlassButton>
              </div>
            </div>
          )}
        </div>

        {/* Single-Row Scrollable Quick Suggestions (only on fresh chat to keep active chat uncluttered) */}
        {!hasUserMessages && (
          <div
            role="group"
            aria-label="Quick actions"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '4px 16px 10px',
              overflowX: 'auto',
              flexShrink: 0,
              scrollbarWidth: 'none',
            }}
          >
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                onClick={() => {
                  if (qp.autoSend) {
                    void sendMessage(qp.prompt);
                  } else {
                    setInput(qp.prompt);
                    inputRef.current?.focus();
                  }
                }}
                style={{
                  flexShrink: 0,
                  minHeight: 34,
                  padding: '0 13px',
                  borderRadius: '12px',
                  background: '#1e1f20',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  color: '#c4c7c5',
                  fontSize: '12.5px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {qp.label}
              </button>
            ))}
          </div>
        )}

        {/* Signature Gemini Floating Composer */}
        <div
          style={{
            padding: '0 14px calc(14px + env(safe-area-inset-bottom, 0px))',
            flexShrink: 0,
          }}
        >
          {attachedShot && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                padding: '6px 10px',
                marginBottom: '8px',
                borderRadius: '14px',
                background: 'rgba(168, 199, 250, 0.1)',
                border: '1px solid rgba(168, 199, 250, 0.25)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <img
                  src={attachedShot}
                  alt="Attached screenshot preview"
                  style={{ width: 28, height: 28, objectFit: 'cover', borderRadius: 6 }}
                />
                <span className="mono" style={{ fontSize: '11.5px', color: '#d3e3fd' }}>
                  Screenshot attached
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAttachedShot(null)}
                aria-label="Remove attached screenshot"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#9aa0a6',
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            style={{
              background: '#1e1f20',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '24px',
              padding: '10px 10px 8px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleAttachPhoto(e)}
              style={{ display: 'none' }}
              aria-hidden="true"
            />
            <label htmlFor="phoenix-ai-input" className="sr-only">
              Ask Phoenix
            </label>
            <input
              ref={inputRef}
              id="phoenix-ai-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Phoenix"
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: '#e3e3e3',
                fontSize: '16px',
                lineHeight: 1.4,
                padding: '2px 4px 2px 0',
                boxShadow: 'none',
              }}
            />
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
              }}
            >
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach screenshot"
                title="Attach screenshot for Antigravity"
                style={{
                  width: 38,
                  height: 38,
                  minWidth: 38,
                  minHeight: 38,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '13px',
                  color: '#c4c7c5',
                  cursor: 'pointer',
                }}
              >
                <Camera size={17} aria-hidden="true" />
              </button>

              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                style={{
                  width: 38,
                  height: 38,
                  minWidth: 38,
                  minHeight: 38,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '13px',
                  border: 'none',
                  background: canSend ? '#e3e3e3' : 'rgba(255, 255, 255, 0.08)',
                  color: canSend ? '#131314' : '#6e7275',
                  cursor: canSend ? 'pointer' : 'default',
                  transition: 'background 0.16s ease, color 0.16s ease, transform 0.14s ease',
                }}
              >
                <ArrowUp size={18} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
