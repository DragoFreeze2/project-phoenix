import type {
  VaultCashStash,
  VaultCurrency,
  VaultIou,
  VaultIouPayment,
  VaultSavingsGoal,
  VaultState,
} from '../types/phoenix';

export const DEFAULT_USD_TO_IQD_RATE = 1500;

export const IQD_BILL_DENOMINATIONS = [250, 500, 1000, 5000, 10000, 25000, 50000] as const;
export const USD_BILL_DENOMINATIONS = [1, 2, 5, 10, 20, 50, 100] as const;

export interface CashStashTotals {
  iqdBillsTotal: number;
  usdBillsTotal: number;
  iqdExtra: number;
  usdExtra: number;
  iqdTotal: number;
  usdTotal: number;
  iqdCount: number;
  usdCount: number;
}

export const VAULT_EXPENSE_CATEGORIES: readonly string[] = [
  'Food & Dining',
  'Transport & Fuel',
  'Groceries',
  'Bills & Utilities',
  'Shopping',
  'Health & Gym',
  'University & Books',
  'Subscriptions',
  'Entertainment',
  'Gifts & Charity',
  'Other',
];

export const VAULT_INCOME_CATEGORIES: readonly string[] = [
  'Salary',
  'Business',
  'Freelance',
  'Allowance',
  'Gift',
  'Refund',
  'IOU Repayment',
  'Other',
];

export interface VaultCurrencyTotals {
  income: number;
  expense: number;
  cashOnHand: number;
  net: number;
  savings: number;
}

export interface VaultIouTotals {
  iqd: number;
  usd: number;
  count: number;
}

export interface VaultTotals {
  iqd: VaultCurrencyTotals;
  usd: VaultCurrencyTotals;
  combinedIqdNet: number;
  combinedUsdNet: number;
  owedToMe: VaultIouTotals;
  iOwe: VaultIouTotals;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function roundMoney(amount: number, currency: VaultCurrency): number {
  if (!Number.isFinite(amount)) return 0;
  if (currency === 'IQD') {
    const rounded = Math.round(amount);
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  return round2(amount);
}

function addThousandsCommas(intDigits: string): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatMoney(amount: number, currency: VaultCurrency): string {
  const safe = roundMoney(amount, currency);
  const negative = safe < 0;
  const abs = Math.abs(safe);

  if (currency === 'IQD') {
    const formatted = addThousandsCommas(String(Math.round(abs)));
    return `${negative ? '-' : ''}${formatted} IQD`;
  }

  const fixed = abs.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  return `${negative ? '-' : ''}$${addThousandsCommas(intPart ?? '0')}.${decPart ?? '00'}`;
}

export function normalizeExchangeRate(usdToIqdRate: number): number {
  if (!Number.isFinite(usdToIqdRate) || usdToIqdRate <= 0) {
    return DEFAULT_USD_TO_IQD_RATE;
  }
  return usdToIqdRate;
}

export function convertCurrency(
  amount: number,
  from: VaultCurrency,
  to: VaultCurrency,
  usdToIqdRate: number
): number {
  if (!Number.isFinite(amount)) return 0;
  if (from === to) return roundMoney(amount, to);
  const rate = normalizeExchangeRate(usdToIqdRate);
  if (from === 'USD' && to === 'IQD') {
    return roundMoney(amount * rate, 'IQD');
  }
  return roundMoney(amount / rate, 'USD');
}

export function getIouPaidAmount(iou: VaultIou): number {
  const totalAmount = Number.isFinite(iou.amount) && iou.amount > 0 ? iou.amount : 0;
  const paymentSum = Array.isArray(iou.payments)
    ? iou.payments.reduce((sum, p) => {
        if (!p || !Number.isFinite(p.amount) || p.amount <= 0) return sum;
        return sum + p.amount;
      }, 0)
    : 0;
  const effective = iou.paid ? Math.max(paymentSum, totalAmount) : paymentSum;
  return roundMoney(effective, iou.currency);
}

export function getIouRemainingAmount(iou: VaultIou): number {
  const totalAmount = Number.isFinite(iou.amount) && iou.amount > 0 ? iou.amount : 0;
  if (iou.paid) return 0;
  const remaining = round2(totalAmount - getIouPaidAmount(iou));
  return Math.max(0, iou.currency === 'IQD' ? Math.round(remaining) : remaining);
}

export function applyIouPayment(
  iou: VaultIou,
  payment: VaultIouPayment,
  nowIso?: string
): VaultIou {
  if (!Number.isFinite(payment.amount) || payment.amount <= 0) {
    return iou;
  }
  const cleanPayment: VaultIouPayment = {
    id: payment.id,
    amount: roundMoney(payment.amount, iou.currency),
    date: payment.date,
    ...(payment.note && payment.note.trim() ? { note: payment.note.trim() } : {}),
  };
  if (cleanPayment.amount <= 0) {
    return iou;
  }
  const nextPayments = [...iou.payments, cleanPayment];
  const draft: VaultIou = {
    ...iou,
    payments: nextPayments,
    paid: false,
  };
  const remaining = getIouRemainingAmount(draft);
  if (remaining <= 0) {
    return {
      ...iou,
      payments: nextPayments,
      paid: true,
      paidAt: iou.paidAt ?? nowIso ?? new Date().toISOString(),
    };
  }
  return {
    ...iou,
    payments: nextPayments,
  };
}

export function toggleIouPaid(iou: VaultIou, nowIso: string): VaultIou {
  if (iou.paid) {
    const rest = { ...iou };
    delete rest.paidAt;
    return {
      ...rest,
      paid: false,
    };
  }
  return {
    ...iou,
    paid: true,
    paidAt: nowIso,
  };
}

export function getSavingsProgress(goal: VaultSavingsGoal): { pct: number; remaining: number } {
  const target = Number.isFinite(goal.targetAmount) && goal.targetAmount > 0 ? goal.targetAmount : 0;
  const current = Number.isFinite(goal.currentAmount) && goal.currentAmount > 0 ? goal.currentAmount : 0;
  if (target <= 0) {
    return { pct: current > 0 ? 100 : 0, remaining: 0 };
  }
  const rawPct = Math.round((current / target) * 100);
  const pct = Math.min(100, Math.max(0, rawPct));
  const remaining = Math.max(0, roundMoney(target - current, goal.currency));
  return { pct, remaining };
}

export function createEmptyCashStash(): VaultCashStash {
  return {
    iqdBills: {},
    usdBills: {},
    iqdExtra: 0,
    usdExtra: 0,
  };
}

export function computeCashStashTotals(stash?: VaultCashStash): CashStashTotals {
  let iqdBillsTotal = 0;
  let iqdCount = 0;
  for (const denom of IQD_BILL_DENOMINATIONS) {
    const raw = stash?.iqdBills?.[String(denom)];
    const count = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
    iqdBillsTotal += denom * count;
    iqdCount += count;
  }

  let usdBillsTotal = 0;
  let usdCount = 0;
  for (const denom of USD_BILL_DENOMINATIONS) {
    const raw = stash?.usdBills?.[String(denom)];
    const count = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
    usdBillsTotal += denom * count;
    usdCount += count;
  }

  const iqdExtra =
    typeof stash?.iqdExtra === 'number' && Number.isFinite(stash.iqdExtra) && stash.iqdExtra > 0
      ? roundMoney(stash.iqdExtra, 'IQD')
      : 0;
  const usdExtra =
    typeof stash?.usdExtra === 'number' && Number.isFinite(stash.usdExtra) && stash.usdExtra > 0
      ? roundMoney(stash.usdExtra, 'USD')
      : 0;

  return {
    iqdBillsTotal: roundMoney(iqdBillsTotal, 'IQD'),
    usdBillsTotal: roundMoney(usdBillsTotal, 'USD'),
    iqdExtra,
    usdExtra,
    iqdTotal: roundMoney(iqdBillsTotal + iqdExtra, 'IQD'),
    usdTotal: roundMoney(usdBillsTotal + usdExtra, 'USD'),
    iqdCount,
    usdCount,
  };
}

export function computeVaultTotals(vault: VaultState): VaultTotals {
  const rate = normalizeExchangeRate(vault.usdToIqdRate);
  const cashTotals = computeCashStashTotals(vault.cashStash);

  let iqdIncome = 0;
  let iqdExpense = 0;
  let usdIncome = 0;
  let usdExpense = 0;

  for (const tx of vault.transactions) {
    if (!tx || !Number.isFinite(tx.amount) || tx.amount <= 0) continue;
    if (tx.currency === 'USD') {
      if (tx.type === 'income') usdIncome += tx.amount;
      else usdExpense += tx.amount;
    } else {
      if (tx.type === 'income') iqdIncome += tx.amount;
      else iqdExpense += tx.amount;
    }
  }

  let iqdSavings = 0;
  let usdSavings = 0;
  for (const goal of vault.savingsGoals) {
    if (!goal || !Number.isFinite(goal.currentAmount) || goal.currentAmount <= 0) continue;
    if (goal.currency === 'USD') usdSavings += goal.currentAmount;
    else iqdSavings += goal.currentAmount;
  }

  const owedToMe: VaultIouTotals = { iqd: 0, usd: 0, count: 0 };
  const iOwe: VaultIouTotals = { iqd: 0, usd: 0, count: 0 };

  for (const iou of vault.ious) {
    if (!iou || iou.paid) continue;
    const remaining = getIouRemainingAmount(iou);
    if (remaining <= 0) continue;
    const bucket = iou.direction === 'owed_to_me' ? owedToMe : iOwe;
    if (iou.currency === 'USD') bucket.usd = round2(bucket.usd + remaining);
    else bucket.iqd = Math.round(bucket.iqd + remaining);
    bucket.count += 1;
  }

  const iqd: VaultCurrencyTotals = {
    income: roundMoney(iqdIncome, 'IQD'),
    expense: roundMoney(iqdExpense, 'IQD'),
    cashOnHand: cashTotals.iqdTotal,
    net: roundMoney(cashTotals.iqdTotal + iqdIncome - iqdExpense, 'IQD'),
    savings: roundMoney(iqdSavings, 'IQD'),
  };

  const usd: VaultCurrencyTotals = {
    income: roundMoney(usdIncome, 'USD'),
    expense: roundMoney(usdExpense, 'USD'),
    cashOnHand: cashTotals.usdTotal,
    net: roundMoney(cashTotals.usdTotal + usdIncome - usdExpense, 'USD'),
    savings: roundMoney(usdSavings, 'USD'),
  };

  const combinedIqdNet = roundMoney(iqd.net + usd.net * rate, 'IQD');
  const combinedUsdNet = roundMoney(usd.net + iqd.net / rate, 'USD');

  return {
    iqd,
    usd,
    combinedIqdNet,
    combinedUsdNet,
    owedToMe,
    iOwe,
  };
}

export function validateIouInput(input: {
  personName: string;
  amount: number;
  currency: VaultCurrency;
  direction: 'owed_to_me' | 'i_owe';
  date?: string;
  dueDate?: string;
}): { ok: true } | { ok: false; error: string } {
  if (!input.personName || !input.personName.trim()) {
    return { ok: false, error: 'Please enter the person’s name.' };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, error: 'Please enter a valid positive amount.' };
  }
  if (input.currency !== 'IQD' && input.currency !== 'USD') {
    return { ok: false, error: 'Currency must be IQD or USD.' };
  }
  if (input.direction !== 'owed_to_me' && input.direction !== 'i_owe') {
    return { ok: false, error: 'Invalid IOU direction.' };
  }
  if (input.dueDate && input.date && input.dueDate < input.date) {
    return { ok: false, error: 'Due date cannot be earlier than the IOU date.' };
  }
  return { ok: true };
}
