import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button as GlassButton } from 'glisse';
import { FileSignature, Share2, X } from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';
import { generateIouPdf, shareOrDownloadPdf } from '../../services/iouPdf';
import type { VaultIou } from '../../types/phoenix';
import {
  formatMoney,
  getIouPaidAmount,
  getIouRemainingAmount,
} from '../../utils/vaultHelpers';
import { SignaturePad } from './SignaturePad';

const SIGNER_NAME_KEY = 'phoenix_iou_signer_name_v1';

export interface IouSignModalProps {
  iou: VaultIou;
  onClose: () => void;
}

function readStoredSignerName(): string {
  try {
    return window.localStorage.getItem(SIGNER_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeStoredSignerName(name: string): void {
  try {
    const trimmed = name.trim();
    if (trimmed) {
      window.localStorage.setItem(SIGNER_NAME_KEY, trimmed);
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function toSafeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || 'record';
}

export function IouSignModal({ iou, onClose }: IouSignModalProps) {
  const [signerName, setSignerName] = useState<string>(() => readStoredSignerName());
  // Kept strictly ephemeral in modal state — never persisted in VaultState/PhoenixState.
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; neutral?: boolean } | null>(null);

  const paidAmount = getIouPaidAmount(iou);
  const remainingAmount = getIouRemainingAmount(iou);
  const isPaid = iou.paid || remainingAmount <= 0;
  const isPartial = !isPaid && paidAmount > 0;
  const statusLabel = isPaid ? 'PAID' : isPartial ? 'PARTIAL' : 'OPEN';
  const statusClass = isPaid
    ? 'vlt-badge vlt-badge-emerald'
    : isPartial
      ? 'vlt-badge vlt-badge-gold'
      : 'vlt-badge vlt-badge-rose';

  const directionLabel = iou.direction === 'owed_to_me' ? 'Owed to Me' : 'I Owe';

  const handleClose = useCallback(() => {
    if (generating) return;
    triggerHaptic('light');
    onClose();
  }, [generating, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleSignatureChange = useCallback((dataUrl: string | null) => {
    setSignatureDataUrl(dataUrl);
    if (dataUrl) setError(null);
  }, []);

  const canSubmit = signerName.trim().length > 0 && signatureDataUrl !== null && !generating;

  const handleGenerateAndShare = async () => {
    const cleanName = signerName.trim();
    if (!cleanName || !signatureDataUrl || generating) return;

    setGenerating(true);
    setError(null);
    setToast(null);
    writeStoredSignerName(cleanName);

    try {
      const pdfBytes = await generateIouPdf({
        iou,
        signerName: cleanName,
        signatureDataUrl,
        remainingAmount,
        paidAmount,
      });

      const filename = `iou-${toSafeSlug(iou.personName)}-${iou.date || 'statement'}.pdf`;
      const title = `IOU Statement — ${iou.personName}`;
      const text = `${directionLabel}: ${formatMoney(iou.amount, iou.currency)} (Remaining: ${formatMoney(remainingAmount, iou.currency)})`;

      const outcome = await shareOrDownloadPdf(pdfBytes, filename, title, text);
      triggerHaptic('success');
      setToast({
        text: outcome === 'shared' ? 'Shared!' : 'PDF downloaded!',
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setToast({ text: 'Share cancelled', neutral: true });
      } else {
        setError(err instanceof Error ? err.message : 'Failed to generate IOU PDF.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const modalContent = (
    <div
      className="vlt-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vlt-sign-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="vlt-modal">
        <div className="vlt-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <FileSignature size={18} color="#34d399" aria-hidden="true" />
            <h3 id="vlt-sign-modal-title" className="vlt-modal-title">
              Sign &amp; Share IOU PDF
            </h3>
          </div>
          <GlassButton
            type="button"
            variant="glass"
            size="lg"
            tint="#f4f1ea"
            icon={<X size={17} aria-hidden="true" />}
            aria-label="Close sign IOU modal"
            disabled={generating}
            onClick={handleClose}
            style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
          />
        </div>

        <div className="vlt-modal-body">
          <div className="vlt-modal-summary">
            <div className="vlt-item-head">
              <div style={{ minWidth: 0 }}>
                <div className="vlt-item-title">{iou.personName}</div>
                <div className="vlt-item-sub">
                  {directionLabel} · {iou.date}
                  {iou.dueDate ? ` · Due ${iou.dueDate}` : ''}
                </div>
              </div>
              <span className={statusClass}>{statusLabel}</span>
            </div>

            <div className="vlt-stat-strip">
              <div className="vlt-stat-cell">
                <span className="vlt-stat-lbl">Original</span>
                <span className="vlt-stat-val">{formatMoney(iou.amount, iou.currency)}</span>
              </div>
              <div className="vlt-stat-cell">
                <span className="vlt-stat-lbl">Paid</span>
                <span className="vlt-stat-val">{formatMoney(paidAmount, iou.currency)}</span>
              </div>
              <div className="vlt-stat-cell">
                <span className="vlt-stat-lbl">Remaining</span>
                <span
                  className="vlt-stat-val"
                  style={{ color: isPaid ? '#34d399' : '#fbbf24' }}
                >
                  {formatMoney(remainingAmount, iou.currency)}
                </span>
              </div>
            </div>

            {iou.note.trim() && <p className="vlt-note-text">{iou.note}</p>}
          </div>

          <div className="vlt-field">
            <label htmlFor="vlt-signer-name" className="vlt-label">
              Signer Name
            </label>
            <input
              id="vlt-signer-name"
              type="text"
              className="vlt-input"
              placeholder="Your full name"
              autoComplete="name"
              value={signerName}
              disabled={generating}
              onChange={(e) => {
                setSignerName(e.target.value);
                if (error) setError(null);
              }}
            />
          </div>

          <div className="vlt-field">
            <span className="vlt-label">Signature (stays local &amp; ephemeral)</span>
            <SignaturePad onChange={handleSignatureChange} disabled={generating} />
          </div>

          {error && <div className="vlt-error">{error}</div>}
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className={`vlt-toast${toast.neutral ? ' is-neutral' : ''}`}
            >
              {toast.text}
            </div>
          )}
        </div>

        <div className="vlt-modal-footer">
          <GlassButton
            type="button"
            variant="filled"
            size="lg"
            tint="#10b981"
            icon={<Share2 size={16} aria-hidden="true" />}
            loading={generating}
            disabled={!canSubmit}
            onClick={() => void handleGenerateAndShare()}
            style={{ width: '100%', minHeight: 44 }}
          >
            {generating ? 'Generating PDF…' : 'Generate & Share PDF'}
          </GlassButton>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined' || !document.body) {
    return modalContent;
  }
  return createPortal(modalContent, document.body);
}
