import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button as GlassButton, SegmentedControl as GlassSegmented } from 'glisse';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Check,
  ChevronDown,
  ChevronUp,
  FileSignature,
  Handshake,
  Landmark,
  Minus,
  PiggyBank,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';
import type {
  VaultCashStash,
  VaultCurrency,
  VaultIou,
  VaultSavingsGoal,
  VaultState,
  VaultTransaction,
} from '../../types/phoenix';
import { clampNumber, newId } from '../../utils/safety';
import {
  VAULT_EXPENSE_CATEGORIES,
  VAULT_INCOME_CATEGORIES,
  applyIouPayment,
  computeCashStashTotals,
  computeVaultTotals,
  formatMoney,
  getIouPaidAmount,
  getIouRemainingAmount,
  getSavingsProgress,
  normalizeExchangeRate,
  roundMoney,
  toggleIouPaid,
  validateIouInput,
} from '../../utils/vaultHelpers';
import { CashStashModal } from '../vault/CashStashModal';
import { IouSignModal } from '../vault/IouSignModal';
import '../vault/vault.css';

export interface VaultPanelProps {
  vault: VaultState;
  onUpdateVault: (updater: VaultState | ((prev: VaultState) => VaultState)) => void;
  onClose: () => void;
  onOpenPhoenixAI?: (prompt?: string) => void;
}

type VaultTab = 'overview' | 'ledger' | 'goals' | 'ious';
type TxTypeFilter = 'all' | 'income' | 'expense';
type CurrencyFilter = 'all' | VaultCurrency;
type IouDirection = 'owed_to_me' | 'i_owe';

const VAULT_TABS: ReadonlyArray<{ id: VaultTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'ledger', label: 'Ledger' },
  { id: 'goals', label: 'Goals' },
  { id: 'ious', label: 'IOUs' },
];

const RATE_MIN = 100;
const RATE_MAX = 100_000;

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseAmountInput(raw: string): number {
  const cleaned = raw.replace(/[\s,]/g, '').trim();
  if (!cleaned) return Number.NaN;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : Number.NaN;
}

function formatRateCompact(rate: number): string {
  return Math.round(rate).toLocaleString('en-US');
}

export function VaultPanel({
  vault,
  onUpdateVault,
  onClose,
  onOpenPhoenixAI,
}: VaultPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const deleteTimerRef = useRef<number | null>(null);

  const [tab, setTab] = useState<VaultTab>('overview');
  const [combinedCurrency, setCombinedCurrency] = useState<VaultCurrency>(
    vault.defaultCurrency || 'IQD'
  );
  const [rateDraft, setRateDraft] = useState<string | null>(null);
  const [rateSavedFlash, setRateSavedFlash] = useState(false);

  // 2-tap delete confirmation key (e.g. "tx:<id>", "goal:<id>", "iou:<id>")
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  // Ledger state
  const [txFormOpen, setTxFormOpen] = useState(false);
  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txCurrency, setTxCurrency] = useState<VaultCurrency>(vault.defaultCurrency || 'IQD');
  const [txCategory, setTxCategory] = useState<string>(VAULT_EXPENSE_CATEGORIES[0] ?? 'Other');
  const [txDate, setTxDate] = useState<string>(() => todayIsoDate());
  const [txNote, setTxNote] = useState('');
  const [txError, setTxError] = useState<string | null>(null);
  const [txFilterType, setTxFilterType] = useState<TxTypeFilter>('all');
  const [txFilterCurrency, setTxFilterCurrency] = useState<CurrencyFilter>('all');

  // Goals state
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrency, setGoalCurrency] = useState<VaultCurrency>(vault.defaultCurrency || 'IQD');
  const [goalDeadline, setGoalDeadline] = useState('');
  const [goalNote, setGoalNote] = useState('');
  const [goalError, setGoalError] = useState<string | null>(null);
  const [goalDeltaDrafts, setGoalDeltaDrafts] = useState<Record<string, string>>({});

  // IOUs state
  const [iouDirectionTab, setIouDirectionTab] = useState<IouDirection>('owed_to_me');
  const [iouFormOpen, setIouFormOpen] = useState(false);
  const [iouPerson, setIouPerson] = useState('');
  const [iouAmount, setIouAmount] = useState('');
  const [iouCurrency, setIouCurrency] = useState<VaultCurrency>(vault.defaultCurrency || 'IQD');
  const [iouDate, setIouDate] = useState<string>(() => todayIsoDate());
  const [iouDueDate, setIouDueDate] = useState('');
  const [iouNote, setIouNote] = useState('');
  const [iouError, setIouError] = useState<string | null>(null);
  const [expandedPayments, setExpandedPayments] = useState<Record<string, boolean>>({});
  const [paymentDrafts, setPaymentDrafts] = useState<
    Record<string, { amount: string; note: string; error?: string }>
  >({});
  const [signingIouId, setSigningIouId] = useState<string | null>(null);
  const [cashStashOpen, setCashStashOpen] = useState(false);

  const activeRate = useMemo(() => normalizeExchangeRate(vault.usdToIqdRate), [vault.usdToIqdRate]);
  const cashStashTotals = useMemo(() => computeCashStashTotals(vault.cashStash), [vault.cashStash]);

  const handleSaveCashStash = useCallback(
    (nextStash: VaultCashStash) => {
      onUpdateVault((prev) => ({
        ...prev,
        cashStash: nextStash,
      }));
    },
    [onUpdateVault]
  );

  useEffect(() => {
    if (!rateSavedFlash) return;
    const t = window.setTimeout(() => setRateSavedFlash(false), 1800);
    return () => window.clearTimeout(t);
  }, [rateSavedFlash]);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
      }
    };
  }, []);

  const totals = useMemo(() => computeVaultTotals(vault), [vault]);

  const sortedTransactions = useMemo(() => {
    return [...vault.transactions].sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [vault.transactions]);

  const recentTransactions = useMemo(() => sortedTransactions.slice(0, 5), [sortedTransactions]);

  const filteredTransactions = useMemo(() => {
    return sortedTransactions.filter((tx) => {
      if (txFilterType !== 'all' && tx.type !== txFilterType) return false;
      if (txFilterCurrency !== 'all' && tx.currency !== txFilterCurrency) return false;
      return true;
    });
  }, [sortedTransactions, txFilterType, txFilterCurrency]);

  const filteredIous = useMemo(() => {
    return vault.ious
      .filter((iou) => iou.direction === iouDirectionTab)
      .sort((a, b) => {
        if (a.paid !== b.paid) return a.paid ? 1 : -1;
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [vault.ious, iouDirectionTab]);

  const signingIou = useMemo(
    () => (signingIouId ? vault.ious.find((item) => item.id === signingIouId) ?? null : null),
    [vault.ious, signingIouId]
  );

  const armOrConfirmDelete = useCallback(
    (key: string, onConfirm: () => void) => {
      if (confirmDeleteKey === key) {
        if (deleteTimerRef.current !== null) {
          window.clearTimeout(deleteTimerRef.current);
          deleteTimerRef.current = null;
        }
        setConfirmDeleteKey(null);
        triggerHaptic('medium');
        onConfirm();
        return;
      }
      triggerHaptic('light');
      setConfirmDeleteKey(key);
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
      }
      deleteTimerRef.current = window.setTimeout(() => {
        deleteTimerRef.current = null;
        setConfirmDeleteKey((prev) => (prev === key ? null : prev));
      }, 3500);
    },
    [confirmDeleteKey]
  );

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleTabChange = (next: VaultTab) => {
    if (next === tab) return;
    triggerHaptic('light');
    setTab(next);
    setConfirmDeleteKey(null);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = VAULT_TABS.findIndex((t) => t.id === tab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleTabChange(VAULT_TABS[(idx + 1) % VAULT_TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleTabChange(VAULT_TABS[(idx - 1 + VAULT_TABS.length) % VAULT_TABS.length].id);
    }
  };

  // ---- Exchange rate ----
  const commitExchangeRate = useCallback(() => {
    if (rateDraft === null) return;
    const parsed = parseAmountInput(rateDraft);
    const clamped = Math.round(clampNumber(parsed, RATE_MIN, RATE_MAX, activeRate));
    setRateDraft(null);
    if (clamped !== Math.round(activeRate)) {
      triggerHaptic('light');
      onUpdateVault((prev) => ({
        ...prev,
        usdToIqdRate: clamped,
      }));
      setRateSavedFlash(true);
    }
  }, [activeRate, onUpdateVault, rateDraft]);

  // ---- Quick Actions ----
  const openQuickTx = (type: 'income' | 'expense') => {
    triggerHaptic('light');
    setTxType(type);
    const cats = type === 'income' ? VAULT_INCOME_CATEGORIES : VAULT_EXPENSE_CATEGORIES;
    setTxCategory(cats[0] ?? 'Other');
    setTxCurrency(vault.defaultCurrency || 'IQD');
    setTxDate(todayIsoDate());
    setTxError(null);
    setTxFormOpen(true);
    setTab('ledger');
    scrollToTop();
  };

  const openQuickIou = () => {
    triggerHaptic('light');
    setIouCurrency(vault.defaultCurrency || 'IQD');
    setIouDate(todayIsoDate());
    setIouError(null);
    setIouFormOpen(true);
    setTab('ious');
    scrollToTop();
  };

  // ---- Transactions ----
  const handleTxTypeChange = (next: 'expense' | 'income') => {
    setTxType(next);
    const cats = next === 'income' ? VAULT_INCOME_CATEGORIES : VAULT_EXPENSE_CATEGORIES;
    setTxCategory(cats[0] ?? 'Other');
  };

  const handleAddTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    const rawAmt = parseAmountInput(txAmount);
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
      setTxError('Please enter a valid positive amount.');
      return;
    }
    const cleanAmt = roundMoney(rawAmt, txCurrency);
    if (cleanAmt <= 0) {
      setTxError('Amount is too small for the selected currency.');
      return;
    }
    const newTx: VaultTransaction = {
      id: newId('tx'),
      type: txType,
      amount: cleanAmt,
      currency: txCurrency,
      category: txCategory || 'Other',
      note: txNote.trim(),
      date: txDate || todayIsoDate(),
      createdAt: new Date().toISOString(),
    };
    onUpdateVault((prev) => ({
      ...prev,
      transactions: [newTx, ...prev.transactions],
    }));
    triggerHaptic('success');
    setTxAmount('');
    setTxNote('');
    setTxError(null);
    setTxFormOpen(false);
  };

  const handleDeleteTransaction = (id: string) => {
    onUpdateVault((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((tx) => tx.id !== id),
    }));
  };

  // ---- Savings Goals ----
  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const title = goalTitle.trim();
    if (!title) {
      setGoalError('Please enter a goal title.');
      return;
    }
    const rawTarget = parseAmountInput(goalTarget);
    if (!Number.isFinite(rawTarget) || rawTarget <= 0) {
      setGoalError('Please enter a valid target amount.');
      return;
    }
    const cleanTarget = roundMoney(rawTarget, goalCurrency);
    if (cleanTarget <= 0) {
      setGoalError('Target amount is too small.');
      return;
    }
    const newGoal: VaultSavingsGoal = {
      id: newId('goal'),
      title,
      targetAmount: cleanTarget,
      currentAmount: 0,
      currency: goalCurrency,
      ...(goalDeadline ? { deadline: goalDeadline } : {}),
      ...(goalNote.trim() ? { note: goalNote.trim() } : {}),
      createdAt: new Date().toISOString(),
    };
    onUpdateVault((prev) => ({
      ...prev,
      savingsGoals: [newGoal, ...prev.savingsGoals],
    }));
    triggerHaptic('success');
    setGoalTitle('');
    setGoalTarget('');
    setGoalDeadline('');
    setGoalNote('');
    setGoalError(null);
    setGoalFormOpen(false);
  };

  const handleAdjustGoal = (goal: VaultSavingsGoal, sign: 1 | -1) => {
    const raw = parseAmountInput(goalDeltaDrafts[goal.id] ?? '');
    if (!Number.isFinite(raw) || raw <= 0) return;
    const delta = roundMoney(raw, goal.currency);
    if (delta <= 0) return;

    onUpdateVault((prev) => ({
      ...prev,
      savingsGoals: prev.savingsGoals.map((g) => {
        if (g.id !== goal.id) return g;
        const nextCurrent = Math.max(0, roundMoney(g.currentAmount + sign * delta, g.currency));
        return { ...g, currentAmount: nextCurrent };
      }),
    }));
    triggerHaptic(sign > 0 ? 'success' : 'light');
    setGoalDeltaDrafts((prev) => ({ ...prev, [goal.id]: '' }));
  };

  const handleDeleteGoal = (id: string) => {
    onUpdateVault((prev) => ({
      ...prev,
      savingsGoals: prev.savingsGoals.filter((g) => g.id !== id),
    }));
  };

  // ---- IOUs ----
  const handleAddIou = (e: React.FormEvent) => {
    e.preventDefault();
    const rawAmt = parseAmountInput(iouAmount);
    const check = validateIouInput({
      personName: iouPerson,
      amount: rawAmt,
      currency: iouCurrency,
      direction: iouDirectionTab,
      date: iouDate || todayIsoDate(),
      dueDate: iouDueDate || undefined,
    });
    if (!check.ok) {
      setIouError(check.error);
      return;
    }
    const cleanAmt = roundMoney(rawAmt, iouCurrency);
    const newIou: VaultIou = {
      id: newId('iou'),
      direction: iouDirectionTab,
      personName: iouPerson.trim(),
      amount: cleanAmt,
      currency: iouCurrency,
      date: iouDate || todayIsoDate(),
      ...(iouDueDate ? { dueDate: iouDueDate } : {}),
      note: iouNote.trim(),
      payments: [],
      paid: false,
      createdAt: new Date().toISOString(),
    };
    onUpdateVault((prev) => ({
      ...prev,
      ious: [newIou, ...prev.ious],
    }));
    triggerHaptic('success');
    setIouPerson('');
    setIouAmount('');
    setIouDueDate('');
    setIouNote('');
    setIouError(null);
    setIouFormOpen(false);
  };

  const handleAddIouPayment = (iou: VaultIou) => {
    const draft = paymentDrafts[iou.id] ?? { amount: '', note: '' };
    const rawAmt = parseAmountInput(draft.amount);
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
      setPaymentDrafts((prev) => ({
        ...prev,
        [iou.id]: { ...draft, error: 'Enter a positive payment amount.' },
      }));
      return;
    }
    const nowIso = new Date().toISOString();
    onUpdateVault((prev) => ({
      ...prev,
      ious: prev.ious.map((item) =>
        item.id === iou.id
          ? applyIouPayment(
              item,
              {
                id: newId('pay'),
                amount: rawAmt,
                date: todayIsoDate(),
                note: draft.note.trim() || undefined,
              },
              nowIso
            )
          : item
      ),
    }));
    triggerHaptic('success');
    setPaymentDrafts((prev) => ({
      ...prev,
      [iou.id]: { amount: '', note: '' },
    }));
    setExpandedPayments((prev) => ({ ...prev, [iou.id]: true }));
  };

  const handleToggleIouPaid = (iou: VaultIou) => {
    triggerHaptic(iou.paid ? 'light' : 'success');
    const nowIso = new Date().toISOString();
    onUpdateVault((prev) => ({
      ...prev,
      ious: prev.ious.map((item) => (item.id === iou.id ? toggleIouPaid(item, nowIso) : item)),
    }));
  };

  const handleDeleteIou = (id: string) => {
    if (signingIouId === id) setSigningIouId(null);
    onUpdateVault((prev) => ({
      ...prev,
      ious: prev.ious.filter((item) => item.id !== id),
    }));
  };

  const categories = txType === 'income' ? VAULT_INCOME_CATEGORIES : VAULT_EXPENSE_CATEGORIES;

  const renderDeleteButton = (key: string, label: string, onConfirm: () => void) => {
    const armed = confirmDeleteKey === key;
    return (
      <button
        type="button"
        className={`vlt-del-btn${armed ? ' is-confirm' : ''}`}
        aria-label={armed ? `Confirm delete ${label}` : `Delete ${label}`}
        onClick={() => armOrConfirmDelete(key, onConfirm)}
      >
        <Trash2 size={14} aria-hidden="true" />
        {armed && <span>Confirm?</span>}
      </button>
    );
  };

  const combinedDisplayText =
    combinedCurrency === 'IQD'
      ? `≈ ${formatMoney(totals.combinedIqdNet, 'IQD')}`
      : `≈ ${formatMoney(totals.combinedUsdNet, 'USD')}`;

  return (
    <div className="vlt-panel" role="region" aria-label="The Vault">
      {/* OLED Header + 4-Tab Segmented Control */}
      <div className="vlt-top">
        <header className="vlt-header">
          <div className="vlt-header-left">
            <div className="vlt-eyebrow">MONEY · SAVINGS · IOUS</div>
            <h2 className="vlt-title">THE VAULT</h2>
          </div>

          <div className="vlt-header-right">
            <div className="vlt-rate-pill" title={`Exchange rate: 1 USD = ${formatRateCompact(activeRate)} IQD`}>
              <Landmark size={13} aria-hidden="true" />
              <span>1$ = {formatRateCompact(activeRate)}</span>
            </div>

            {onOpenPhoenixAI && (
              <GlassButton
                type="button"
                variant="glass"
                size="lg"
                tint="#34d399"
                icon={<Sparkles size={16} aria-hidden="true" />}
                aria-label="Ask Phoenix AI about The Vault"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenPhoenixAI('Review my Vault balances, savings goals, and open IOUs.');
                }}
                style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
              />
            )}

            <GlassButton
              type="button"
              variant="glass"
              size="lg"
              tint="#f4f1ea"
              icon={<X size={17} aria-hidden="true" />}
              aria-label="Close The Vault"
              onClick={() => {
                triggerHaptic('light');
                onClose();
              }}
              style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
            />
          </div>
        </header>

        <div className="vlt-tabs-wrap">
          <GlassSegmented
            className="vlt-seg-4"
            size="lg"
            aria-label="Vault sections"
            onKeyDown={handleTabKeyDown}
            value={tab}
            onValueChange={(val) => handleTabChange(val as VaultTab)}
            items={VAULT_TABS.map((t) => ({ value: t.id, label: t.label }))}
          />
        </div>
      </div>

      {/* Main Scroll Area */}
      <div ref={scrollRef} className="vlt-scroll">
        {/* ==================== OVERVIEW TAB ==================== */}
        {tab === 'overview' && (
          <>
            <section className="vlt-hero-card" aria-label="Net balance">
              <div className="vlt-hero-label">
                <span>Net Balance</span>
                <Wallet size={14} color="#34d399" aria-hidden="true" />
              </div>

              <div className="vlt-balances-grid">
                <div className="vlt-balance-cell">
                  <span className="vlt-balance-cur">IQD (IRAQI DINAR)</span>
                  <span
                    className={`vlt-balance-val${
                      totals.iqd.net > 0 ? ' is-pos' : totals.iqd.net < 0 ? ' is-neg' : ''
                    }`}
                  >
                    {formatMoney(totals.iqd.net, 'IQD')}
                  </span>
                </div>
                <div className="vlt-balance-cell">
                  <span className="vlt-balance-cur">USD (US DOLLAR)</span>
                  <span
                    className={`vlt-balance-val${
                      totals.usd.net > 0 ? ' is-pos' : totals.usd.net < 0 ? ' is-neg' : ''
                    }`}
                  >
                    {formatMoney(totals.usd.net, 'USD')}
                  </span>
                </div>
              </div>

              <div className="vlt-combined-row">
                <button
                  type="button"
                  className="vlt-combined-toggle"
                  onClick={() => {
                    triggerHaptic('light');
                    setCombinedCurrency((prev) => (prev === 'IQD' ? 'USD' : 'IQD'));
                  }}
                  title="Tap to switch combined estimate currency"
                >
                  <RefreshCw size={13} color="#fbbf24" aria-hidden="true" />
                  <span>Est. {combinedDisplayText}</span>
                </button>

                <div className="vlt-rate-editor">
                  <label htmlFor="vlt-exchange-rate">1 USD =</label>
                  <input
                    id="vlt-exchange-rate"
                    type="text"
                    inputMode="numeric"
                    className="vlt-rate-input"
                    aria-label="USD to IQD exchange rate"
                    value={rateDraft ?? String(Math.round(activeRate))}
                    onChange={(e) => setRateDraft(e.target.value)}
                    onBlur={commitExchangeRate}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                  />
                  <span>IQD</span>
                  <GlassButton
                    type="button"
                    variant="glass"
                    size="sm"
                    tint={rateSavedFlash ? '#34d399' : '#fbbf24'}
                    onClick={commitExchangeRate}
                    aria-label="Save exchange rate"
                    style={{ minHeight: 44, padding: '0 10px' }}
                  >
                    {rateSavedFlash ? <Check size={15} aria-hidden="true" /> : 'Save'}
                  </GlassButton>
                </div>
              </div>
            </section>

            {/* Cash Stash (Tucked Away / On Hand — separate from Income) */}
            <button
              type="button"
              className="vlt-stash-entry-card"
              onClick={() => {
                triggerHaptic('light');
                setCashStashOpen(true);
              }}
              aria-label="Edit Cash Stash — money currently tucked away"
            >
              <div className="vlt-stash-entry-left">
                <div className="vlt-stash-entry-icon" aria-hidden="true">
                  <Banknote size={19} color="#34d399" />
                </div>
                <div className="vlt-stash-entry-copy">
                  <span className="vlt-stash-entry-eyebrow">TUCKED AWAY · NOT INCOME</span>
                  <span className="vlt-stash-entry-vals">
                    {formatMoney(cashStashTotals.iqdTotal, 'IQD')}
                    <span className="vlt-stash-entry-dot">·</span>
                    {formatMoney(cashStashTotals.usdTotal, 'USD')}
                  </span>
                  <span className="vlt-stash-entry-sub">
                    {cashStashTotals.iqdCount + cashStashTotals.usdCount > 0
                      ? `${cashStashTotals.iqdCount + cashStashTotals.usdCount} bill${
                          cashStashTotals.iqdCount + cashStashTotals.usdCount === 1 ? '' : 's'
                        } counted`
                      : 'Tap to count bills or set cash on hand'}
                    {vault.cashStash?.note ? ` · ${vault.cashStash.note}` : ''}
                  </span>
                </div>
              </div>
              <span className="vlt-stash-entry-cta">Count</span>
            </button>

            {/* 2x2 KPI Summary */}
            <section className="vlt-kpi-grid" aria-label="Vault summary">
              <div className="vlt-kpi-card">
                <div className="vlt-kpi-head">
                  <span>Income</span>
                  <ArrowDownLeft size={14} color="#34d399" aria-hidden="true" />
                </div>
                <div className="vlt-kpi-primary" style={{ color: '#34d399' }}>
                  {formatMoney(totals.iqd.income, 'IQD')}
                </div>
                <div className="vlt-kpi-secondary">{formatMoney(totals.usd.income, 'USD')}</div>
              </div>

              <div className="vlt-kpi-card">
                <div className="vlt-kpi-head">
                  <span>Expenses</span>
                  <ArrowUpRight size={14} color="#fb7185" aria-hidden="true" />
                </div>
                <div className="vlt-kpi-primary" style={{ color: '#fb7185' }}>
                  {formatMoney(totals.iqd.expense, 'IQD')}
                </div>
                <div className="vlt-kpi-secondary">{formatMoney(totals.usd.expense, 'USD')}</div>
              </div>

              <div className="vlt-kpi-card">
                <div className="vlt-kpi-head">
                  <span>Savings</span>
                  <PiggyBank size={14} color="#fbbf24" aria-hidden="true" />
                </div>
                <div className="vlt-kpi-primary" style={{ color: '#fbbf24' }}>
                  {formatMoney(totals.iqd.savings, 'IQD')}
                </div>
                <div className="vlt-kpi-secondary">
                  {formatMoney(totals.usd.savings, 'USD')} · {vault.savingsGoals.length} goal
                  {vault.savingsGoals.length === 1 ? '' : 's'}
                </div>
              </div>

              <div className="vlt-kpi-card">
                <div className="vlt-kpi-head">
                  <span>Open IOUs</span>
                  <Handshake size={14} color="#d1d1d6" aria-hidden="true" />
                </div>
                <div className="vlt-kpi-primary" style={{ fontSize: 13 }}>
                  Owed to Me: <span style={{ color: '#34d399' }}>{totals.owedToMe.count}</span>
                </div>
                <div className="vlt-kpi-secondary">
                  I Owe: <span style={{ color: '#fbbf24' }}>{totals.iOwe.count}</span>
                </div>
              </div>
            </section>

            {/* Quick Actions */}
            <section className="vlt-quick-row" aria-label="Quick actions">
              <GlassButton
                type="button"
                variant="filled"
                size="md"
                tint="#10b981"
                icon={<Plus size={15} aria-hidden="true" />}
                onClick={() => openQuickTx('income')}
                style={{ width: '100%', minHeight: 44 }}
              >
                Income
              </GlassButton>
              <GlassButton
                type="button"
                variant="filled"
                size="md"
                tint="#e11d48"
                icon={<Minus size={15} aria-hidden="true" />}
                onClick={() => openQuickTx('expense')}
                style={{ width: '100%', minHeight: 44 }}
              >
                Expense
              </GlassButton>
              <GlassButton
                type="button"
                variant="glass"
                size="md"
                tint="#fbbf24"
                icon={<Plus size={15} aria-hidden="true" />}
                onClick={openQuickIou}
                style={{ width: '100%', minHeight: 44 }}
              >
                IOU
              </GlassButton>
            </section>

            {/* Recent Transactions */}
            <section className="vlt-card" aria-label="Recent transactions">
              <div className="vlt-section-head">
                <h3 className="vlt-section-title">Recent Activity</h3>
                {sortedTransactions.length > 0 && (
                  <button
                    type="button"
                    className="vlt-link-btn"
                    onClick={() => handleTabChange('ledger')}
                  >
                    View all
                  </button>
                )}
              </div>

              {recentTransactions.length === 0 ? (
                <div className="vlt-empty">
                  <Wallet size={22} color="#636366" aria-hidden="true" />
                  <span>No transactions yet. Tap + Income or - Expense to begin.</span>
                </div>
              ) : (
                <div className="vlt-list">
                  {recentTransactions.map((tx) => (
                    <div key={tx.id} className="vlt-tx-row">
                      <div className="vlt-tx-main">
                        <div className="vlt-tx-meta">
                          <span className="vlt-badge">{tx.category}</span>
                          <span className="vlt-tx-date">{tx.date}</span>
                        </div>
                        {tx.note && <div className="vlt-tx-note">{tx.note}</div>}
                      </div>
                      <span
                        className={`vlt-tx-amt ${tx.type === 'income' ? 'is-income' : 'is-expense'}`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatMoney(tx.amount, tx.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* ==================== LEDGER TAB ==================== */}
        {tab === 'ledger' && (
          <>
            <GlassButton
              type="button"
              variant={txFormOpen ? 'glass' : 'filled'}
              size="lg"
              tint="#10b981"
              icon={txFormOpen ? <ChevronUp size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              onClick={() => {
                triggerHaptic('light');
                setTxFormOpen((prev) => !prev);
                setTxError(null);
              }}
              style={{ width: '100%', minHeight: 44 }}
            >
              {txFormOpen ? 'Hide Add Transaction' : 'Add Transaction'}
            </GlassButton>

            {txFormOpen && (
              <form className="vlt-form" onSubmit={handleAddTransaction}>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <GlassSegmented
                    className="vlt-seg-2-form"
                    size="md"
                    aria-label="Transaction type"
                    value={txType}
                    onValueChange={(v) => handleTxTypeChange(v as 'expense' | 'income')}
                    items={[
                      { value: 'expense', label: 'Expense' },
                      { value: 'income', label: 'Income' },
                    ]}
                  />
                </div>

                <div className="vlt-row">
                  <div className="vlt-field">
                    <label htmlFor="vlt-tx-amount" className="vlt-label">
                      Amount
                    </label>
                    <input
                      id="vlt-tx-amount"
                      type="text"
                      inputMode="decimal"
                      className="vlt-input"
                      placeholder={txCurrency === 'IQD' ? '25,000' : '25.00'}
                      value={txAmount}
                      onChange={(e) => {
                        setTxAmount(e.target.value);
                        if (txError) setTxError(null);
                      }}
                    />
                  </div>
                  <div className="vlt-field" style={{ flex: '0 0 auto' }}>
                    <span className="vlt-label">Currency</span>
                    <GlassSegmented
                      className="vlt-seg-2-sm"
                      size="md"
                      aria-label="Transaction currency"
                      value={txCurrency}
                      onValueChange={(v) => setTxCurrency(v as VaultCurrency)}
                      items={[
                        { value: 'IQD', label: 'IQD' },
                        { value: 'USD', label: 'USD' },
                      ]}
                    />
                  </div>
                </div>

                <div className="vlt-grid-2">
                  <div className="vlt-field">
                    <label htmlFor="vlt-tx-category" className="vlt-label">
                      Category
                    </label>
                    <select
                      id="vlt-tx-category"
                      className="vlt-select"
                      value={txCategory}
                      onChange={(e) => setTxCategory(e.target.value)}
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="vlt-field">
                    <label htmlFor="vlt-tx-date" className="vlt-label">
                      Date
                    </label>
                    <input
                      id="vlt-tx-date"
                      type="date"
                      className="vlt-input"
                      value={txDate}
                      onChange={(e) => setTxDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="vlt-field">
                  <label htmlFor="vlt-tx-note" className="vlt-label">
                    Note (optional)
                  </label>
                  <input
                    id="vlt-tx-note"
                    type="text"
                    className="vlt-input"
                    placeholder="Lunch, fuel, salary..."
                    value={txNote}
                    onChange={(e) => setTxNote(e.target.value)}
                  />
                </div>

                {txError && <div className="vlt-error">{txError}</div>}

                <GlassButton
                  type="submit"
                  variant="filled"
                  size="lg"
                  tint={txType === 'income' ? '#10b981' : '#e11d48'}
                  style={{ width: '100%', minHeight: 44 }}
                >
                  Save {txType === 'income' ? 'Income' : 'Expense'}
                </GlassButton>
              </form>
            )}

            {/* Filters */}
            <div className="vlt-filter-bar" aria-label="Filter transactions">
              <div className="vlt-chip-group">
                {(['all', 'income', 'expense'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    className={`vlt-chip${txFilterType === opt ? ' is-active' : ''}`}
                    onClick={() => {
                      triggerHaptic('light');
                      setTxFilterType(opt);
                    }}
                  >
                    {opt === 'all' ? 'All Types' : opt === 'income' ? 'Income' : 'Expense'}
                  </button>
                ))}
              </div>
              <div className="vlt-chip-group">
                {(['all', 'IQD', 'USD'] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    className={`vlt-chip${txFilterCurrency === cur ? ' is-active-gold' : ''}`}
                    onClick={() => {
                      triggerHaptic('light');
                      setTxFilterCurrency(cur);
                    }}
                  >
                    {cur === 'all' ? 'All Currencies' : cur}
                  </button>
                ))}
              </div>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="vlt-empty">
                <Wallet size={22} color="#636366" aria-hidden="true" />
                <span>
                  {vault.transactions.length === 0
                    ? 'Your ledger is empty.'
                    : 'No transactions match these filters.'}
                </span>
              </div>
            ) : (
              <div className="vlt-list">
                {filteredTransactions.map((tx) => (
                  <div key={tx.id} className="vlt-tx-row">
                    <div className="vlt-tx-main">
                      <div className="vlt-tx-meta">
                        <span
                          className={`vlt-badge ${
                            tx.type === 'income' ? 'vlt-badge-emerald' : 'vlt-badge-rose'
                          }`}
                        >
                          {tx.category}
                        </span>
                        <span className="vlt-tx-date">{tx.date}</span>
                      </div>
                      {tx.note && <div className="vlt-tx-note">{tx.note}</div>}
                    </div>
                    <div className="vlt-tx-right">
                      <span
                        className={`vlt-tx-amt ${tx.type === 'income' ? 'is-income' : 'is-expense'}`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatMoney(tx.amount, tx.currency)}
                      </span>
                      {renderDeleteButton(`tx:${tx.id}`, `${tx.category} transaction`, () =>
                        handleDeleteTransaction(tx.id)
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ==================== GOALS TAB ==================== */}
        {tab === 'goals' && (
          <>
            <GlassButton
              type="button"
              variant={goalFormOpen ? 'glass' : 'filled'}
              size="lg"
              tint="#f59e0b"
              icon={goalFormOpen ? <ChevronUp size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              onClick={() => {
                triggerHaptic('light');
                setGoalFormOpen((prev) => !prev);
                setGoalError(null);
              }}
              style={{ width: '100%', minHeight: 44 }}
            >
              {goalFormOpen ? 'Hide Add Goal' : 'Add Savings Goal'}
            </GlassButton>

            {goalFormOpen && (
              <form className="vlt-form" onSubmit={handleAddGoal}>
                <div className="vlt-field">
                  <label htmlFor="vlt-goal-title" className="vlt-label">
                    Goal Title
                  </label>
                  <input
                    id="vlt-goal-title"
                    type="text"
                    className="vlt-input"
                    placeholder="Emergency fund, laptop, trip..."
                    value={goalTitle}
                    onChange={(e) => {
                      setGoalTitle(e.target.value);
                      if (goalError) setGoalError(null);
                    }}
                  />
                </div>

                <div className="vlt-row">
                  <div className="vlt-field">
                    <label htmlFor="vlt-goal-target" className="vlt-label">
                      Target Amount
                    </label>
                    <input
                      id="vlt-goal-target"
                      type="text"
                      inputMode="decimal"
                      className="vlt-input"
                      placeholder={goalCurrency === 'IQD' ? '1,500,000' : '1,000.00'}
                      value={goalTarget}
                      onChange={(e) => {
                        setGoalTarget(e.target.value);
                        if (goalError) setGoalError(null);
                      }}
                    />
                  </div>
                  <div className="vlt-field" style={{ flex: '0 0 auto' }}>
                    <span className="vlt-label">Currency</span>
                    <GlassSegmented
                      className="vlt-seg-2-sm"
                      size="md"
                      aria-label="Goal currency"
                      value={goalCurrency}
                      onValueChange={(v) => setGoalCurrency(v as VaultCurrency)}
                      items={[
                        { value: 'IQD', label: 'IQD' },
                        { value: 'USD', label: 'USD' },
                      ]}
                    />
                  </div>
                </div>

                <div className="vlt-field">
                  <label htmlFor="vlt-goal-deadline" className="vlt-label">
                    Deadline (optional)
                  </label>
                  <input
                    id="vlt-goal-deadline"
                    type="date"
                    className="vlt-input"
                    value={goalDeadline}
                    onChange={(e) => setGoalDeadline(e.target.value)}
                  />
                </div>

                <div className="vlt-field">
                  <label htmlFor="vlt-goal-note" className="vlt-label">
                    Note (optional)
                  </label>
                  <input
                    id="vlt-goal-note"
                    type="text"
                    className="vlt-input"
                    placeholder="Optional details..."
                    value={goalNote}
                    onChange={(e) => setGoalNote(e.target.value)}
                  />
                </div>

                {goalError && <div className="vlt-error">{goalError}</div>}

                <GlassButton
                  type="submit"
                  variant="filled"
                  size="lg"
                  tint="#f59e0b"
                  style={{ width: '100%', minHeight: 44 }}
                >
                  Create Goal
                </GlassButton>
              </form>
            )}

            {vault.savingsGoals.length === 0 ? (
              <div className="vlt-empty">
                <PiggyBank size={22} color="#636366" aria-hidden="true" />
                <span>No savings goals yet. Set a target in IQD or USD.</span>
              </div>
            ) : (
              vault.savingsGoals.map((goal) => {
                const { pct, remaining } = getSavingsProgress(goal);
                const draft = goalDeltaDrafts[goal.id] ?? '';
                return (
                  <article key={goal.id} className="vlt-card">
                    <div className="vlt-item-head">
                      <div style={{ minWidth: 0 }}>
                        <h3 className="vlt-item-title">{goal.title}</h3>
                        <div className="vlt-item-sub">
                          {formatMoney(goal.currentAmount, goal.currency)} /{' '}
                          {formatMoney(goal.targetAmount, goal.currency)}
                          {goal.deadline ? ` · Due ${goal.deadline}` : ''}
                        </div>
                      </div>
                      <span
                        className={`vlt-badge ${pct >= 100 ? 'vlt-badge-emerald' : 'vlt-badge-gold'}`}
                      >
                        {pct}%
                      </span>
                    </div>

                    <div
                      className="vlt-progress-track"
                      role="progressbar"
                      aria-label={`${goal.title} progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                    >
                      <div
                        className={`vlt-progress-fill${pct >= 100 ? '' : ' is-gold'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="vlt-section-head">
                      <span className="vlt-item-sub">
                        {remaining <= 0
                          ? 'Goal reached!'
                          : `${formatMoney(remaining, goal.currency)} remaining`}
                      </span>
                      {renderDeleteButton(`goal:${goal.id}`, goal.title, () =>
                        handleDeleteGoal(goal.id)
                      )}
                    </div>

                    {goal.note && <p className="vlt-note-text">{goal.note}</p>}

                    <div className="vlt-row-wrap">
                      <input
                        type="text"
                        inputMode="decimal"
                        className="vlt-input"
                        style={{ flex: '1 1 110px' }}
                        aria-label={`Amount to add or withdraw for ${goal.title}`}
                        placeholder={goal.currency === 'IQD' ? '50,000' : '50.00'}
                        value={draft}
                        onChange={(e) =>
                          setGoalDeltaDrafts((prev) => ({ ...prev, [goal.id]: e.target.value }))
                        }
                      />
                      <GlassButton
                        type="button"
                        variant="filled"
                        size="md"
                        tint="#10b981"
                        icon={<Plus size={14} aria-hidden="true" />}
                        onClick={() => handleAdjustGoal(goal, 1)}
                        style={{ minHeight: 44 }}
                      >
                        Add
                      </GlassButton>
                      <GlassButton
                        type="button"
                        variant="glass"
                        size="md"
                        tint="#fb7185"
                        icon={<Minus size={14} aria-hidden="true" />}
                        disabled={goal.currentAmount <= 0}
                        onClick={() => handleAdjustGoal(goal, -1)}
                        style={{ minHeight: 44 }}
                      >
                        Withdraw
                      </GlassButton>
                    </div>
                  </article>
                );
              })
            )}
          </>
        )}

        {/* ==================== IOUS TAB ==================== */}
        {tab === 'ious' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <GlassSegmented
                className="vlt-seg-2"
                size="lg"
                aria-label="IOU direction"
                value={iouDirectionTab}
                onValueChange={(v) => {
                  triggerHaptic('light');
                  setIouDirectionTab(v as IouDirection);
                }}
                items={[
                  { value: 'owed_to_me', label: `Owed to Me (${totals.owedToMe.count})` },
                  { value: 'i_owe', label: `I Owe (${totals.iOwe.count})` },
                ]}
              />
            </div>

            <GlassButton
              type="button"
              variant={iouFormOpen ? 'glass' : 'filled'}
              size="lg"
              tint="#10b981"
              icon={iouFormOpen ? <ChevronUp size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              onClick={() => {
                triggerHaptic('light');
                setIouFormOpen((prev) => !prev);
                setIouError(null);
              }}
              style={{ width: '100%', minHeight: 44 }}
            >
              {iouFormOpen
                ? 'Hide Add IOU'
                : `Add IOU (${iouDirectionTab === 'owed_to_me' ? 'Owed to Me' : 'I Owe'})`}
            </GlassButton>

            {iouFormOpen && (
              <form className="vlt-form" onSubmit={handleAddIou}>
                <div className="vlt-field">
                  <label htmlFor="vlt-iou-person" className="vlt-label">
                    Person Name
                  </label>
                  <input
                    id="vlt-iou-person"
                    type="text"
                    className="vlt-input"
                    placeholder="Full name"
                    value={iouPerson}
                    onChange={(e) => {
                      setIouPerson(e.target.value);
                      if (iouError) setIouError(null);
                    }}
                  />
                </div>

                <div className="vlt-row">
                  <div className="vlt-field">
                    <label htmlFor="vlt-iou-amount" className="vlt-label">
                      Amount
                    </label>
                    <input
                      id="vlt-iou-amount"
                      type="text"
                      inputMode="decimal"
                      className="vlt-input"
                      placeholder={iouCurrency === 'IQD' ? '100,000' : '100.00'}
                      value={iouAmount}
                      onChange={(e) => {
                        setIouAmount(e.target.value);
                        if (iouError) setIouError(null);
                      }}
                    />
                  </div>
                  <div className="vlt-field" style={{ flex: '0 0 auto' }}>
                    <span className="vlt-label">Currency</span>
                    <GlassSegmented
                      className="vlt-seg-2-sm"
                      size="md"
                      aria-label="IOU currency"
                      value={iouCurrency}
                      onValueChange={(v) => setIouCurrency(v as VaultCurrency)}
                      items={[
                        { value: 'IQD', label: 'IQD' },
                        { value: 'USD', label: 'USD' },
                      ]}
                    />
                  </div>
                </div>

                <div className="vlt-grid-2">
                  <div className="vlt-field">
                    <label htmlFor="vlt-iou-date" className="vlt-label">
                      Date
                    </label>
                    <input
                      id="vlt-iou-date"
                      type="date"
                      className="vlt-input"
                      value={iouDate}
                      onChange={(e) => setIouDate(e.target.value)}
                    />
                  </div>
                  <div className="vlt-field">
                    <label htmlFor="vlt-iou-due" className="vlt-label">
                      Due Date (optional)
                    </label>
                    <input
                      id="vlt-iou-due"
                      type="date"
                      className="vlt-input"
                      value={iouDueDate}
                      onChange={(e) => setIouDueDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="vlt-field">
                  <label htmlFor="vlt-iou-note" className="vlt-label">
                    Note / Reason
                  </label>
                  <input
                    id="vlt-iou-note"
                    type="text"
                    className="vlt-input"
                    placeholder="What is this IOU for?"
                    value={iouNote}
                    onChange={(e) => setIouNote(e.target.value)}
                  />
                </div>

                {iouError && <div className="vlt-error">{iouError}</div>}

                <GlassButton
                  type="submit"
                  variant="filled"
                  size="lg"
                  tint="#10b981"
                  style={{ width: '100%', minHeight: 44 }}
                >
                  Save IOU
                </GlassButton>
              </form>
            )}

            {filteredIous.length === 0 ? (
              <div className="vlt-empty">
                <Handshake size={22} color="#636366" aria-hidden="true" />
                <span>
                  {iouDirectionTab === 'owed_to_me'
                    ? 'No one owes you anything right now.'
                    : 'You do not owe anyone right now.'}
                </span>
              </div>
            ) : (
              filteredIous.map((iou) => {
                const paidAmt = getIouPaidAmount(iou);
                const remAmt = getIouRemainingAmount(iou);
                const unpaidRemaining = getIouRemainingAmount({ ...iou, paid: false });
                const isPaid = iou.paid || remAmt <= 0;
                const isPartial = !isPaid && paidAmt > 0;
                const statusLabel = isPaid ? 'PAID' : isPartial ? 'PARTIAL' : 'OPEN';
                const statusClass = isPaid
                  ? 'vlt-badge vlt-badge-emerald'
                  : isPartial
                    ? 'vlt-badge vlt-badge-gold'
                    : 'vlt-badge vlt-badge-rose';
                const pct =
                  iou.amount > 0
                    ? Math.min(100, Math.max(0, Math.round((paidAmt / iou.amount) * 100)))
                    : isPaid
                      ? 100
                      : 0;
                const logOpen = Boolean(expandedPayments[iou.id]);
                const payDraft = paymentDrafts[iou.id] ?? { amount: '', note: '' };

                return (
                  <article key={iou.id} className="vlt-card">
                    <div className="vlt-item-head">
                      <div style={{ minWidth: 0 }}>
                        <h3 className="vlt-item-title">{iou.personName}</h3>
                        <div className="vlt-item-sub">
                          {iou.date}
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
                        <span className="vlt-stat-val">{formatMoney(paidAmt, iou.currency)}</span>
                      </div>
                      <div className="vlt-stat-cell">
                        <span className="vlt-stat-lbl">Remaining</span>
                        <span
                          className="vlt-stat-val"
                          style={{ color: isPaid ? '#34d399' : '#fbbf24' }}
                        >
                          {formatMoney(remAmt, iou.currency)}
                        </span>
                      </div>
                    </div>

                    <div
                      className="vlt-progress-track"
                      role="progressbar"
                      aria-label={`${iou.personName} repayment progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                    >
                      <div
                        className={`vlt-progress-fill${isPaid ? '' : ' is-gold'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    {iou.note.trim() && <p className="vlt-note-text">{iou.note}</p>}

                    {/* Partial payment log */}
                    {iou.payments.length > 0 && (
                      <div>
                        <button
                          type="button"
                          className="vlt-expand-btn"
                          aria-expanded={logOpen}
                          onClick={() => {
                            triggerHaptic('light');
                            setExpandedPayments((prev) => ({ ...prev, [iou.id]: !logOpen }));
                          }}
                        >
                          <span>
                            Payment History ({iou.payments.length})
                          </span>
                          {logOpen ? (
                            <ChevronUp size={15} aria-hidden="true" />
                          ) : (
                            <ChevronDown size={15} aria-hidden="true" />
                          )}
                        </button>
                        {logOpen && (
                          <div className="vlt-payment-log">
                            {iou.payments.map((p) => (
                              <div key={p.id} className="vlt-payment-item">
                                <span style={{ color: '#8e8e93', fontVariantNumeric: 'tabular-nums' }}>
                                  {p.date}
                                  {p.note ? ` · ${p.note}` : ''}
                                </span>
                                <span style={{ fontWeight: 700, color: '#34d399', whiteSpace: 'nowrap' }}>
                                  +{formatMoney(p.amount, iou.currency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Inline Add Payment */}
                    {!isPaid && (
                      <div className="vlt-inline-form">
                        <div className="vlt-row-wrap">
                          <input
                            type="text"
                            inputMode="decimal"
                            className="vlt-input"
                            style={{ flex: '1 1 110px' }}
                            aria-label={`Payment amount for ${iou.personName}`}
                            placeholder="Payment amt"
                            value={payDraft.amount}
                            onChange={(e) =>
                              setPaymentDrafts((prev) => ({
                                ...prev,
                                [iou.id]: { ...payDraft, amount: e.target.value, error: undefined },
                              }))
                            }
                          />
                          <input
                            type="text"
                            className="vlt-input"
                            style={{ flex: '1 1 120px' }}
                            aria-label={`Payment note for ${iou.personName}`}
                            placeholder="Note (optional)"
                            value={payDraft.note}
                            onChange={(e) =>
                              setPaymentDrafts((prev) => ({
                                ...prev,
                                [iou.id]: { ...payDraft, note: e.target.value },
                              }))
                            }
                          />
                          <GlassButton
                            type="button"
                            variant="glass"
                            size="md"
                            tint="#34d399"
                            icon={<Plus size={14} aria-hidden="true" />}
                            onClick={() => handleAddIouPayment(iou)}
                            style={{ minHeight: 44 }}
                          >
                            Add Payment
                          </GlassButton>
                        </div>
                        {payDraft.error && <div className="vlt-error">{payDraft.error}</div>}
                      </div>
                    )}

                    {/* Card Actions */}
                    <div className="vlt-row-wrap" style={{ justifyContent: 'space-between' }}>
                      <div className="vlt-row-wrap" style={{ flex: 1 }}>
                        {isPaid && unpaidRemaining <= 0 ? (
                          <GlassButton
                            type="button"
                            variant="glass"
                            size="md"
                            tint="#10b981"
                            icon={<Check size={14} aria-hidden="true" />}
                            disabled
                            style={{ minHeight: 44 }}
                          >
                            Settled
                          </GlassButton>
                        ) : (
                          <GlassButton
                            type="button"
                            variant={iou.paid ? 'glass' : 'filled'}
                            size="md"
                            tint={iou.paid ? '#fbbf24' : '#10b981'}
                            icon={
                              iou.paid ? (
                                <RotateCcw size={14} aria-hidden="true" />
                              ) : (
                                <Check size={14} aria-hidden="true" />
                              )
                            }
                            onClick={() => handleToggleIouPaid(iou)}
                            style={{ minHeight: 44 }}
                          >
                            {iou.paid ? 'Reopen' : 'Mark Paid'}
                          </GlassButton>
                        )}

                        <GlassButton
                          type="button"
                          variant="glass"
                          size="md"
                          tint="#fbbf24"
                          icon={<FileSignature size={14} aria-hidden="true" />}
                          onClick={() => {
                            triggerHaptic('light');
                            setSigningIouId(iou.id);
                          }}
                          style={{ minHeight: 44 }}
                        >
                          Sign &amp; Share PDF
                        </GlassButton>
                      </div>

                      {renderDeleteButton(`iou:${iou.id}`, `${iou.personName} IOU`, () =>
                        handleDeleteIou(iou.id)
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </>
        )}
      </div>

      {signingIou && (
        <IouSignModal iou={signingIou} onClose={() => setSigningIouId(null)} />
      )}

      <CashStashModal
        open={cashStashOpen}
        initialCurrency={vault.defaultCurrency || 'IQD'}
        cashStash={vault.cashStash}
        usdToIqdRate={activeRate}
        onSave={handleSaveCashStash}
        onClose={() => setCashStashOpen(false)}
      />
    </div>
  );
}
