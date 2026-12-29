import React, { useEffect, useRef, useState } from 'react';
import { Button as GlassButton, SegmentedControl as GlassSegmented } from 'glisse';
import { Banknote, Check, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';
import type { VaultCashStash, VaultCurrency } from '../../types/phoenix';
import {
  IQD_BILL_DENOMINATIONS,
  USD_BILL_DENOMINATIONS,
  computeCashStashTotals,
  createEmptyCashStash,
  formatMoney,
  roundMoney,
} from '../../utils/vaultHelpers';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';

export interface CashStashModalProps {
  open: boolean;
  initialCurrency?: VaultCurrency;
  cashStash?: VaultCashStash;
  usdToIqdRate: number;
  onSave: (next: VaultCashStash) => void;
  onClose: () => void;
}

function getBillLabel(denom: number, currency: VaultCurrency): string {
  if (currency === 'USD') return `$${denom}`;
  return `${denom.toLocaleString('en-US')} IQD`;
}

function getBillImagePath(denom: number, currency: VaultCurrency): string {
  return `./bills/${currency === 'USD' ? 'usd' : 'iqd'}-${denom}.webp`;
}

export const CashStashModal: React.FC<CashStashModalProps> = (props) => {
  if (!props.open) return null;
  return <CashStashModalBody {...props} />;
};

const CashStashModalBody: React.FC<CashStashModalProps> = ({
  initialCurrency = 'IQD',
  cashStash,
  usdToIqdRate,
  onSave,
  onClose,
}) => {
  const [currency, setCurrency] = useState<VaultCurrency>(initialCurrency);
  const [draft, setDraft] = useState<VaultCashStash>(() =>
    cashStash
      ? {
          iqdBills: { ...(cashStash.iqdBills || {}) },
          usdBills: { ...(cashStash.usdBills || {}) },
          iqdExtra: cashStash.iqdExtra || 0,
          usdExtra: cashStash.usdExtra || 0,
          ...(cashStash.note ? { note: cashStash.note } : {}),
        }
      : createEmptyCashStash()
  );
  const [iqdExtraText, setIqdExtraText] = useState(() =>
    cashStash?.iqdExtra ? String(Math.round(cashStash.iqdExtra)) : ''
  );
  const [usdExtraText, setUsdExtraText] = useState(() =>
    cashStash?.usdExtra ? String(cashStash.usdExtra) : ''
  );
  const [confirmReset, setConfirmReset] = useState(false);

  const modalRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(modalRef, true);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  const denoms = currency === 'IQD' ? IQD_BILL_DENOMINATIONS : USD_BILL_DENOMINATIONS;
  const billMap = currency === 'IQD' ? draft.iqdBills : draft.usdBills;
  const totals = computeCashStashTotals(draft);
  const activeCurrencyTotal = currency === 'IQD' ? totals.iqdTotal : totals.usdTotal;
  const activeBillCount = currency === 'IQD' ? totals.iqdCount : totals.usdCount;
  const rate = Number.isFinite(usdToIqdRate) && usdToIqdRate > 0 ? usdToIqdRate : 1500;
  const combinedIqd = roundMoney(totals.iqdTotal + totals.usdTotal * rate, 'IQD');

  const setBillCount = (denom: number, rawNext: number) => {
    const count = Math.max(0, Math.min(99999, Number.isFinite(rawNext) ? Math.floor(rawNext) : 0));
    const key = String(denom);
    setDraft((prev) => {
      const target = currency === 'IQD' ? { ...prev.iqdBills } : { ...prev.usdBills };
      if (count <= 0) delete target[key];
      else target[key] = count;
      return currency === 'IQD'
        ? { ...prev, iqdBills: target }
        : { ...prev, usdBills: target };
    });
  };

  const handleExtraChange = (val: string) => {
    if (currency === 'IQD') {
      setIqdExtraText(val);
      const parsed = Number.parseFloat(val.replace(/,/g, '').trim());
      setDraft((prev) => ({
        ...prev,
        iqdExtra: Number.isFinite(parsed) && parsed > 0 ? roundMoney(parsed, 'IQD') : 0,
      }));
    } else {
      setUsdExtraText(val);
      const parsed = Number.parseFloat(val.replace(/,/g, '').trim());
      setDraft((prev) => ({
        ...prev,
        usdExtra: Number.isFinite(parsed) && parsed > 0 ? roundMoney(parsed, 'USD') : 0,
      }));
    }
  };

  const handleReset = () => {
    if (!confirmReset) {
      triggerHaptic('medium');
      setConfirmReset(true);
      return;
    }
    triggerHaptic('light');
    setConfirmReset(false);
    setDraft((prev) =>
      currency === 'IQD'
        ? { ...prev, iqdBills: {}, iqdExtra: 0 }
        : { ...prev, usdBills: {}, usdExtra: 0 }
    );
    if (currency === 'IQD') setIqdExtraText('');
    else setUsdExtraText('');
  };

  const handleSave = () => {
    triggerHaptic('success');
    const note = (draft.note || '').trim().slice(0, 200);
    onSave({
      iqdBills: draft.iqdBills,
      usdBills: draft.usdBills,
      iqdExtra: draft.iqdExtra,
      usdExtra: draft.usdExtra,
      ...(note ? { note } : {}),
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="vlt-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Cash Stash — Tucked Away"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={modalRef} className="vlt-modal-sheet vlt-stash-sheet">
        <header className="vlt-stash-head">
          <div>
            <div className="vlt-eyebrow">ON HAND · NOT INCOME</div>
            <h3 className="vlt-stash-title">Cash Stash</h3>
          </div>
          <GlassButton
            type="button"
            variant="glass"
            size="lg"
            tint="#f4f1ea"
            icon={<X size={17} aria-hidden="true" />}
            aria-label="Close Cash Stash"
            onClick={onClose}
            style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
          />
        </header>

        {/* Live Total Banner */}
        <div className="vlt-stash-total-bar">
          <div className="vlt-stash-total-col">
            <span className="vlt-stash-total-lbl">
              {currency} Tucked Away · {activeBillCount} bill{activeBillCount === 1 ? '' : 's'}
            </span>
            <span className="vlt-stash-total-val">
              {formatMoney(activeCurrencyTotal, currency)}
            </span>
          </div>
          <div className="vlt-stash-combined">
            ≈ {formatMoney(combinedIqd, 'IQD')} total
          </div>
        </div>

        <div className="vlt-stash-seg-wrap">
          <GlassSegmented
            size="lg"
            aria-label="Select banknote currency"
            value={currency}
            onValueChange={(val) => {
              triggerHaptic('light');
              setConfirmReset(false);
              setCurrency(val as VaultCurrency);
            }}
            items={[
              { value: 'IQD', label: `IQD (${formatMoney(totals.iqdTotal, 'IQD')})` },
              { value: 'USD', label: `USD (${formatMoney(totals.usdTotal, 'USD')})` },
            ]}
          />
        </div>

        <div className="vlt-stash-scroll">
          {/* Quick / Loose Amount */}
          <div className="vlt-stash-extra-card">
            <div className="vlt-stash-extra-head">
              <Banknote size={15} color="#34d399" aria-hidden="true" />
              <label htmlFor="vlt-stash-extra-input">
                Quick {currency} amount (optional, without counting bills)
              </label>
            </div>
            <input
              id="vlt-stash-extra-input"
              type="text"
              inputMode={currency === 'USD' ? 'decimal' : 'numeric'}
              className="vlt-input"
              placeholder={currency === 'IQD' ? 'e.g. 250000' : 'e.g. 300'}
              value={currency === 'IQD' ? iqdExtraText : usdExtraText}
              onChange={(e) => handleExtraChange(e.target.value)}
            />
          </div>

          {/* Banknote Studio Grid */}
          <div className="vlt-bill-grid">
            {denoms.map((denom) => {
              const count = billMap[String(denom)] || 0;
              const subtotal = denom * count;
              const active = count > 0;
              return (
                <div
                  key={`${currency}-${denom}`}
                  className={`vlt-bill-card${active ? ' is-active' : ''}`}
                >
                  <div className="vlt-bill-img-wrap">
                    <img
                      className="vlt-bill-img"
                      src={getBillImagePath(denom, currency)}
                      alt={`${getBillLabel(denom, currency)} banknote`}
                      loading="lazy"
                      draggable={false}
                    />
                    <span className="vlt-bill-denom-badge">
                      {getBillLabel(denom, currency)}
                    </span>
                    {active && (
                      <span className="vlt-bill-sub-badge">
                        {formatMoney(subtotal, currency)}
                      </span>
                    )}
                  </div>

                  <div className="vlt-bill-controls">
                    <button
                      type="button"
                      className="vlt-bill-step-btn"
                      aria-label={`Remove one ${getBillLabel(denom, currency)} bill`}
                      disabled={count <= 0}
                      onClick={() => {
                        triggerHaptic('light');
                        setBillCount(denom, count - 1);
                      }}
                    >
                      <Minus size={16} aria-hidden="true" />
                    </button>

                    <input
                      type="text"
                      inputMode="numeric"
                      className="vlt-bill-qty-input"
                      aria-label={`Quantity of ${getBillLabel(denom, currency)} bills`}
                      value={String(count)}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^0-9]/g, '');
                        setBillCount(denom, cleaned ? Number.parseInt(cleaned, 10) : 0);
                      }}
                    />

                    <button
                      type="button"
                      className="vlt-bill-step-btn vlt-bill-step-btn--plus"
                      aria-label={`Add one ${getBillLabel(denom, currency)} bill`}
                      onClick={() => {
                        triggerHaptic('light');
                        setBillCount(denom, count + 1);
                      }}
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="vlt-stash-extra-card">
            <label htmlFor="vlt-stash-note" className="vlt-stash-note-lbl">
              Where is it kept? (optional note)
            </label>
            <input
              id="vlt-stash-note"
              type="text"
              className="vlt-input"
              placeholder="e.g. Wallet + bedroom drawer"
              value={draft.note || ''}
              onChange={(e) => setDraft((prev) => ({ ...prev, note: e.target.value }))}
            />
          </div>
        </div>

        <footer className="vlt-stash-foot">
          <GlassButton
            type="button"
            variant="glass"
            size="lg"
            tint={confirmReset ? '#fb7185' : '#f4f1ea'}
            icon={<RotateCcw size={15} aria-hidden="true" />}
            onClick={handleReset}
            style={{ minHeight: 44 }}
          >
            {confirmReset ? `Clear ${currency}?` : `Clear ${currency}`}
          </GlassButton>
          <GlassButton
            type="button"
            variant="filled"
            size="lg"
            tint="#10b981"
            icon={<Check size={16} aria-hidden="true" />}
            onClick={handleSave}
            style={{ flex: 1, minHeight: 44 }}
          >
            Save Cash Stash
          </GlassButton>
        </footer>
      </div>
    </div>
  );
};

export default CashStashModal;
