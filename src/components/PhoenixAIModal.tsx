import React, { useEffect, useRef, useState } from 'react';
import { Button as GlassButton } from 'glisse';
import {
  AlertCircle,
  Bot,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { buildFullAppContext, runPhoenixAgentTurn } from '../services/phoenixAgent';
import { triggerHaptic } from '../services/haptics';
import { usePhoenix } from '../store/phoenixContext';
import { newId } from '../utils/safety';

interface PhoenixAIModalProps {
  open: boolean;
  prefillPrompt?: string;
  onConsumePrefill: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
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
}) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedCtx, setCopiedCtx] = useState(false);
  const [attachedShot, setAttachedShot] = useState<string | null>(null);
  const [lastRagStats, setLastRagStats] = useState<{
    retrievedCount: number;
    totalChunks: number;
    retrievalMs: number;
  } | null>(null);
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
  }, [state.chatHistory.length, open, loading]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocusTrap(dialogRef, open);

  if (!open) return null;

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
    setLoading(true);

    try {
      const { reply, actions, ragStats } = await runPhoenixAgentTurn(
        prompt,
        state,
        todayKey,
        updateState,
        {
          attachedScreenshotDataUrl: shotToSend,
        }
      );
      if (ragStats) {
        setLastRagStats({
          retrievedCount: ragStats.retrievedCount,
          totalChunks: ragStats.totalChunks,
          retrievalMs: ragStats.retrievalMs,
        });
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
          },
        ],
      }));
    } catch (err) {
      updateState((prev) => ({
        ...prev,
        chatHistory: [
          ...prev.chatHistory,
          {
            id: newId('msg'),
            role: 'assistant',
            content: `Error talking to Gemini: ${err instanceof Error ? err.message : 'Request failed'}. Check your API key in Settings.`,
            timestamp: new Date().toISOString(),
          },
        ],
      }));
    } finally {
      setLoading(false);
    }
  };

  const copyContextForExternalAI = async () => {
    const summary = `Project Phoenix Live Snapshot:\n${buildFullAppContext(state, todayKey)}`;
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedCtx(true);
      window.setTimeout(() => setCopiedCtx(false), 1800);
    } catch {
      // Clipboard fallback
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="phoenix-ai-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="modal-card"
        data-building="townhall"
        style={{
          background: '#050507',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '14px',
        }}
      >
        <div className="sheet-header">
          <div className="sheet-title-wrap">
            <div className="sheet-icon-box" style={{ borderRadius: '8px' }}>
              <Bot size={19} aria-hidden="true" />
            </div>
            <div>
              <h2 id="phoenix-ai-title">Phoenix AI</h2>
              <div className="sheet-subtitle meta-row">
                {state.settings.geminiApiKey ? (
                  <>
                    <span>Agent Ready</span>
                    <span className="mono">{state.settings.geminiModel}</span>
                    <span className="mono" style={{ opacity: 0.78 }}>
                      {lastRagStats
                        ? `RAG · ${lastRagStats.retrievedCount}/${lastRagStats.totalChunks} chunks · ${lastRagStats.retrievalMs}ms`
                        : 'Vector RAG'}
                    </span>
                  </>
                ) : (
                  <span>Connect Gemini key in Settings</span>
                )}
              </div>
            </div>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn btn-ghost"
              aria-label="Clear chat history"
              title="Clear chat"
              style={{ borderRadius: '8px' }}
              onClick={() =>
                updateState((prev) => ({
                  ...prev,
                  chatHistory: prev.chatHistory.slice(0, 1),
                }))
              }
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="sheet-close-btn"
              aria-label="Close Phoenix AI"
              style={{ borderRadius: '8px' }}
              onClick={onClose}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="sheet-body">
          <div className="row-wrap" style={{ gap: '6px' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ borderRadius: '8px' }}
              onClick={copyContextForExternalAI}
            >
              {copiedCtx ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                <Copy size={14} aria-hidden="true" />
              )}
              {copiedCtx ? 'Snapshot Copied' : 'Copy City Context'}
            </button>
            <a
              className="btn btn-secondary btn-sm"
              href="https://aistudio.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: 'none', borderRadius: '8px' }}
            >
              AI Studio <ExternalLink size={13} aria-hidden="true" />
            </a>
            {!state.settings.geminiApiKey && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ borderRadius: '8px' }}
                onClick={onOpenSettings}
              >
                Add API Key
              </button>
            )}
          </div>

          <div className="chat-scroll" ref={scrollRef}>
            {state.chatHistory.map((m) => (
              <div
                key={m.id}
                className={`chat-bubble ${m.role}`}
                style={{
                  borderRadius: '8px',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {m.actions && m.actions.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      marginBottom: '8px',
                      paddingBottom: '8px',
                      borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
                    }}
                  >
                    {m.actions.map((act, idx) => (
                      <div
                        key={`${m.id}-act-${idx}`}
                        className="mono"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '11.5px',
                          lineHeight: 1.35,
                          color: act.ok ? '#34d399' : '#f87171',
                        }}
                      >
                        {act.ok ? (
                          <Check
                            size={13}
                            strokeWidth={2.6}
                            aria-hidden="true"
                            style={{ flexShrink: 0 }}
                          />
                        ) : (
                          <AlertCircle size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                        )}
                        <span>{act.label}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div>{m.content}</div>
              </div>
            ))}
            {loading && (
              <div className="chat-bubble assistant" style={{ borderRadius: '8px' }}>
                Running with your live city state...
              </div>
            )}
          </div>

          <div
            className="ai-prompt-chips"
            role="group"
            aria-label="Quick actions"
            style={{ gap: '6px' }}
          >
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                className="ai-prompt-chip"
                style={{ borderRadius: '8px' }}
                onClick={() => {
                  if (qp.autoSend) {
                    void sendMessage(qp.prompt);
                  } else {
                    setInput(qp.prompt);
                    inputRef.current?.focus();
                  }
                }}
              >
                {qp.label}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-footer" style={{ flexDirection: 'column', gap: '8px' }}>
          {attachedShot && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                padding: '6px 10px',
                borderRadius: '8px',
                background: 'rgba(212, 168, 75, 0.12)',
                border: '1px solid rgba(212, 168, 75, 0.35)',
                width: '100%',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <img
                  src={attachedShot}
                  alt="Attached screenshot preview"
                  style={{ width: 28, height: 28, objectFit: 'cover', borderRadius: 4 }}
                />
                <span className="mono" style={{ fontSize: '11.5px', color: '#f4f1ea' }}>
                  Screenshot ready for Antigravity
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAttachedShot(null)}
                aria-label="Remove attached screenshot"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#9ca3af',
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}

          <form
            className="input-row"
            style={{ width: '100%' }}
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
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
            <GlassButton
              type="button"
              variant="glass"
              size="lg"
              icon={<Camera size={16} aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach screenshot"
              title="Attach screenshot for Antigravity"
              style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
            />
            <label htmlFor="phoenix-ai-input" className="sr-only">
              Message Phoenix AI
            </label>
            <input
              ref={inputRef}
              id="phoenix-ai-input"
              className="input"
              style={{ borderRadius: '8px' }}
              placeholder="Log prayer/meal, paste YouTube link, or tell Antigravity..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <GlassButton
              type="submit"
              variant="filled"
              size="lg"
              tint="#d4a84b"
              icon={<Send size={16} aria-hidden="true" />}
              disabled={loading || !input.trim()}
              aria-label="Send message"
              style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
            />
          </form>
        </div>
      </div>
    </div>
  );
};
