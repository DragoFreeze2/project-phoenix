import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { askPhoenixAI, buildCityContextSummary } from '../services/gemini';
import { usePhoenix } from '../store/phoenixContext';
import { newId } from '../utils/safety';

interface PhoenixAIModalProps {
  open: boolean;
  prefillPrompt?: string;
  onConsumePrefill: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
}

interface QuickPromptChip {
  label: string;
  prompt: string;
}

const QUICK_PROMPTS: QuickPromptChip[] = [
  {
    label: '3-Step Comeback Plan',
    prompt: 'Give me a realistic 3-step comeback plan for the rest of today based on my stats.',
  },
  {
    label: 'Turn Inbox Into Prompt',
    prompt: 'Turn my Data Center inbox items into one concrete Antigravity prompt.',
  },
  {
    label: '2-Min ESF Pitch Drill',
    prompt: 'Run a 2-minute Ember Smoke & Flavor sales pitch drill with me.',
  },
];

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
  const scrollRef = useRef<HTMLDivElement | null>(null);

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

  const sendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || loading) return;

    const userMsg = {
      id: newId('msg'),
      role: 'user' as const,
      content: prompt,
      timestamp: new Date().toISOString(),
    };

    updateState((prev) => ({
      ...prev,
      chatHistory: [...prev.chatHistory, userMsg],
    }));
    setInput('');
    setLoading(true);

    try {
      const reply = await askPhoenixAI(prompt, state, todayKey);
      updateState((prev) => ({
        ...prev,
        chatHistory: [
          ...prev.chatHistory,
          {
            id: newId('msg'),
            role: 'assistant',
            content: reply,
            timestamp: new Date().toISOString(),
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
    const summary = `Project Phoenix Live Snapshot:\n${buildCityContextSummary(state, todayKey)}`;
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
      <div ref={dialogRef} tabIndex={-1} className="modal-card" data-building="townhall">
        <div className="sheet-header">
          <div className="sheet-title-wrap">
            <div className="sheet-icon-box">
              <Sparkles size={19} aria-hidden="true" />
            </div>
            <div>
              <h2 id="phoenix-ai-title">Phoenix AI</h2>
              <div className="sheet-subtitle meta-row">
                {state.settings.geminiApiKey ? (
                  <>
                    <span>Connected</span>
                    <span className="mono">{state.settings.geminiModel}</span>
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
              onClick={() => updateState((prev) => ({ ...prev, chatHistory: prev.chatHistory.slice(0, 1) }))}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
            <button type="button" className="sheet-close-btn" aria-label="Close Phoenix AI" onClick={onClose}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="sheet-body">
          <div className="row-wrap">
            <button type="button" className="btn btn-secondary btn-sm" onClick={copyContextForExternalAI}>
              {copiedCtx ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copiedCtx ? 'Snapshot Copied' : 'Copy City Context'}
            </button>
            <a
              className="btn btn-secondary btn-sm"
              href="https://aistudio.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: 'none' }}
            >
              AI Studio <ExternalLink size={13} aria-hidden="true" />
            </a>
            {!state.settings.geminiApiKey && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
                Add API Key
              </button>
            )}
          </div>

          <div className="chat-scroll" ref={scrollRef}>
            {state.chatHistory.map((m) => (
              <div key={m.id} className={`chat-bubble ${m.role}`}>
                {m.content}
              </div>
            ))}
            {loading && <div className="chat-bubble assistant">Thinking with your live city stats...</div>}
          </div>

          <div className="ai-prompt-chips" role="group" aria-label="Quick prompts">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                className="ai-prompt-chip"
                onClick={() => void sendMessage(qp.prompt)}
              >
                {qp.label}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-footer">
          <form
            className="input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
          >
            <label htmlFor="phoenix-ai-input" className="sr-only">
              Message Phoenix AI
            </label>
            <input
              id="phoenix-ai-input"
              className="input"
              placeholder="Talk to Phoenix AI..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={loading || !input.trim()} aria-label="Send message">
              <Send size={16} aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
