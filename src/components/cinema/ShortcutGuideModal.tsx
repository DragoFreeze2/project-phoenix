import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button as GlassButton } from 'glisse';
import { Check, Copy, Eye, EyeOff, Settings, Smartphone, X } from 'lucide-react';
import { normalizeVpsBaseUrl } from '../../services/cinemaApi';
import { triggerHaptic } from '../../services/haptics';
import './cinema.css';

export interface ShortcutGuideModalProps {
  open: boolean;
  vpsUrl: string;
  vpsToken: string;
  onClose: () => void;
  onOpenSettings?: () => void;
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function maskToken(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length <= 6) return '••••••';
  return `${'•'.repeat(Math.min(12, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

export const ShortcutGuideModal: React.FC<ShortcutGuideModalProps> = ({
  open,
  vpsUrl,
  vpsToken,
  onClose,
  onOpenSettings,
}) => {
  const [revealToken, setRevealToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'url' | 'header' | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!copiedKey) return;
    const timer = window.setTimeout(() => setCopiedKey(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedKey]);

  if (!open || typeof document === 'undefined') return null;

  const endpointUrl = `${normalizeVpsBaseUrl(vpsUrl)}/media/ingest`;
  const cleanToken = vpsToken.trim();
  const hasToken = cleanToken.length > 0;
  const realHeaderValue = `Bearer ${hasToken ? cleanToken : '<YOUR_VPS_TOKEN>'}`;
  const displayHeaderValue =
    hasToken && !revealToken ? `Bearer ${maskToken(cleanToken)}` : realHeaderValue;

  const handleCopy = async (key: 'url' | 'header', value: string) => {
    const ok = await copyText(value);
    if (ok) {
      triggerHaptic('success');
      setCopiedKey(key);
    }
  };

  const modal = (
    <div
      className="cin-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          triggerHaptic('light');
          onClose();
        }
      }}
    >
      <div
        className="cin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cin-shortcut-title"
      >
        <div className="cin-modal-header">
          <div className="cin-modal-title-wrap">
            <span className="cin-eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Smartphone size={12} aria-hidden="true" />
              iPhone Share Sheet
            </span>
            <h3 id="cin-shortcut-title" className="cin-modal-title">
              3-Block Apple Shortcut
            </h3>
          </div>
          <GlassButton
            variant="glass"
            size="lg"
            tint="#f4f1ea"
            icon={<X size={17} aria-hidden="true" />}
            aria-label="Close Shortcut Guide"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
          />
        </div>

        <div className="cin-modal-body">
          <p className="cin-modal-intro">
            iOS does not support Web Share Target natively for PWAs. Create this 3-action shortcut
            in Apple&apos;s <strong>Shortcuts</strong> app to send Instagram, YouTube, and TikTok
            links straight to The Cinema. Android &amp; Desktop already work directly via the PWA
            Share Target, and <strong>Telegram Saved Messages</strong> auto-syncs too.
          </p>

          {/* Step 1 */}
          <section className="cin-step-card">
            <div className="cin-step-head">
              <span className="cin-step-num">1</span>
              <h4 className="cin-step-title">Get URLs from Input</h4>
            </div>
            <p className="cin-step-desc">
              Add <strong>Get URLs from Input</strong> and set it to{' '}
              <span className="cin-pill-code">Shortcut Input</span>. Tap the shortcut&apos;s{' '}
              <strong>(i)</strong> details icon and enable <strong>Show in Share Sheet</strong> for{' '}
              <em>URLs</em> and <em>Safari web pages</em>.
            </p>
          </section>

          {/* Step 2 */}
          <section className="cin-step-card">
            <div className="cin-step-head">
              <span className="cin-step-num">2</span>
              <h4 className="cin-step-title">Get Contents of URL</h4>
            </div>

            <div className="cin-kv-list">
              <div className="cin-kv-item">
                <span className="cin-kv-key">URL</span>
                <div className="cin-code-row">
                  <div className="cin-code-box">{endpointUrl}</div>
                  <GlassButton
                    variant="glass"
                    size="lg"
                    tint={copiedKey === 'url' ? '#34d399' : '#f4f1ea'}
                    icon={
                      copiedKey === 'url' ? (
                        <Check size={16} aria-hidden="true" />
                      ) : (
                        <Copy size={16} aria-hidden="true" />
                      )
                    }
                    aria-label="Copy ingest URL"
                    onClick={() => void handleCopy('url', endpointUrl)}
                    style={{ minHeight: 44, minWidth: 44, width: 44, height: 44 }}
                  />
                </div>
              </div>

              <div className="cin-kv-inline">
                <span className="cin-kv-key">Method:</span>
                <span className="cin-pill-code">POST</span>
              </div>

              <div className="cin-kv-item">
                <span className="cin-kv-key">Header — Authorization</span>
                <div className="cin-code-row">
                  <div className="cin-code-box">{displayHeaderValue}</div>
                  {hasToken && (
                    <GlassButton
                      variant="glass"
                      size="lg"
                      tint="#f4f1ea"
                      icon={
                        revealToken ? (
                          <EyeOff size={16} aria-hidden="true" />
                        ) : (
                          <Eye size={16} aria-hidden="true" />
                        )
                      }
                      aria-label={revealToken ? 'Hide VPS token' : 'Reveal VPS token'}
                      onClick={() => setRevealToken((prev) => !prev)}
                      style={{ minHeight: 44, minWidth: 44, width: 44, height: 44 }}
                    />
                  )}
                  <GlassButton
                    variant="glass"
                    size="lg"
                    tint={copiedKey === 'header' ? '#34d399' : '#f4f1ea'}
                    icon={
                      copiedKey === 'header' ? (
                        <Check size={16} aria-hidden="true" />
                      ) : (
                        <Copy size={16} aria-hidden="true" />
                      )
                    }
                    aria-label="Copy Authorization header value"
                    onClick={() => void handleCopy('header', realHeaderValue)}
                    style={{ minHeight: 44, minWidth: 44, width: 44, height: 44 }}
                  />
                </div>
                {!hasToken && onOpenSettings && (
                  <div style={{ marginTop: 4 }}>
                    <GlassButton
                      variant="glass"
                      size="lg"
                      tint="#fbbf24"
                      icon={<Settings size={15} aria-hidden="true" />}
                      onClick={() => {
                        triggerHaptic('light');
                        onClose();
                        onOpenSettings();
                      }}
                      style={{ minHeight: 44 }}
                    >
                      Set VPS Token in Settings
                    </GlassButton>
                  </div>
                )}
              </div>

              <div className="cin-kv-item">
                <span className="cin-kv-key">Request Body — JSON</span>
                <div className="cin-kv-inline">
                  <span className="cin-pill-code">url</span>
                  <span>=</span>
                  <span className="cin-pill-code">URLs</span>
                  <span style={{ color: '#8e8e93', fontSize: 11.5 }}>(from Step 1)</span>
                </div>
                <div className="cin-kv-inline">
                  <span className="cin-pill-code">source</span>
                  <span>=</span>
                  <span className="cin-pill-code">shortcut</span>
                  <span style={{ color: '#8e8e93', fontSize: 11.5 }}>(optional)</span>
                </div>
              </div>
            </div>
          </section>

          {/* Step 3 */}
          <section className="cin-step-card">
            <div className="cin-step-head">
              <span className="cin-step-num">3</span>
              <h4 className="cin-step-title">Show Notification</h4>
            </div>
            <p className="cin-step-desc">
              Add <strong>Show Notification</strong> with the message{' '}
              <span className="cin-pill-code">Saved to The Cinema!</span>
            </p>
          </section>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
};

export default ShortcutGuideModal;
