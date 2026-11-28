import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Send, Sparkles, Trash2, X } from 'lucide-react';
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

const QUICK_PROMPTS = [
  'Give me a realistic 3-step comeback plan for the rest of today based on my stats.',
  'Turn my Data Center inbox items into one concrete Antigravity prompt.',
  'Run a 2-minute Ember Smoke & Flavor sales pitch drill with me.',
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
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Phoenix AI Copilot">
      <div className="modal-card">
        <div className="sheet-header">
          <div className="sheet-title-wrap">
            <div className="sheet-icon-box">
              <Sparkles size={19} />
            </div>
            <div>
              <h2>Phoenix AI</h2>
              <div className="sheet-subtitle">
                {state.settings.geminiApiKey ? `Connected · ${state.settings.geminiModel}` : 'Connect Gemini key in Settings'}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="sheet-close-btn"
              aria-label="Clear chat history"
              title="Clear chat"
              onClick={() => updateState((prev) => ({ ...prev, chatHistory: prev.chatHistory.slice(0, 1) }))}
            >
              <Trash2 size={16} />
            </button>
            <button type="button" className="sheet-close-btn" aria-label="Close Phoenix AI" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="sheet-body">
          <div className="input-row" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={copyContextForExternalAI}>
              {copiedCtx ? <Check size={14} /> : <Copy size={14} />}
              {copiedCtx ? 'Snapshot Copied' : 'Copy City Context for Antigravity'}
            </button>
            <a
              className="btn btn-secondary btn-sm"
              href="https://aistudio.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: 'none' }}
            >
              AI Studio <ExternalLink size={13} />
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

          <div className="tag-row">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ fontSize: 12, textAlign: 'left' }}
                onClick={() => void sendMessage(qp)}
              >
                {qp.slice(0, 48)}...
              </button>
            ))}
          </div>

          <form
            className="input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
          >
            <input
              className="input"
              placeholder="Talk to Phoenix AI..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={loading || !input.trim()} aria-label="Send message">
              <Send size={16} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
