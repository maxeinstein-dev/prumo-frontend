/**
 * Presentation logic of the purchase simulator (P20, lote L2). Pure: no React, so tests/t59_purchase_simulation.mts
 * runs it under tsx (PURCHASE_SIMULATION_MODULE points it at a mutated copy).
 *
 * Every number comes from the server (POST /dashboard/purchase-simulation); nothing here recalculates the months. This file
 * only builds the request from what was typed and writes the sentences about the answer.
 */

import { appLocale, dayMonthYear, decimalText, parseMoneyInput, parseTypedNumber } from './locale';
import { peopleTx } from './peopleTexts';
import { simTx } from './purchaseSimulatorTexts';

/* ---------- contract (see specs/planos/P20-simulador-de-compra-parcelada.md) ---------- */

export interface SimulationMonth {
  month: string;
  committed: number;
  committedPosted: number;
  committedForecast: number;
  postedByCategory: Record<string, number>;
  newInstallment: number;
  total: number;
  expectedIncome: number;
  leftover: number;
  leftoverWithoutPurchase: number;
}

export interface SimulationBudgetOverrun {
  month: string;
  scope: 'GENERAL' | 'CATEGORY';
  categoryName: string;
  limit: number;
  projected: number;
  withoutPurchase: number;
}

export interface PurchaseSimulation {
  firstMonth: string;
  installments: number[];
  months: SimulationMonth[];
  hasExpectedIncome: boolean;
  tightest: { month: string; leftover: number; leftoverWithoutPurchase: number } | null;
  budgetOverruns: SimulationBudgetOverrun[];
  averageExpense: { months: number; amount: number };
  /** My part of the purchase, in percent (100 = not split). Older answers do not carry it. */
  ownSharePercent?: number;
  /** What is left in the ceilings both ways. Older answers do not carry it. */
  ceilings?: PurchaseCeiling[];
  /** At once or in installments; null without a price at once. Older answers do not carry it. */
  comparison?: PurchaseComparison | null;
}

export interface CeilingAfterPurchase {
  month: string;
  limit: number;
  projected: number;
  left: number;
}

export interface PurchaseCeiling {
  scope: 'GENERAL' | 'CATEGORY';
  categoryName: string;
  cash: CeilingAfterPurchase | null;
  installments: CeilingAfterPurchase | null;
}

/** Whether the account can pay it; null when there is no account to look at. */
interface PaymentFit {
  fits: boolean | null;
  shortfall: number | null;
  negativeOn: string | null;
}

export interface PurchaseComparison {
  recommended: 'CASH' | 'INSTALLMENTS' | 'EITHER' | 'NONE';
  reason: 'COST' | 'MONEY' | 'TIE';
  cheaper: 'CASH' | 'INSTALLMENTS' | 'TIE';
  savings: number;
  ownSavings: number;
  cash: { price: number } & PaymentFit;
  installments: {
    total: number;
    downPayment: number;
    cashback: number;
    /** More than the price at once, cashback taken off, before the yield; negative when it costs less. */
    extraCost: number;
    todayValue: number;
    yieldGain: number;
    firstDueDate: string;
    monthlyInterestPct: number | null;
  } & PaymentFit;
  negativeWithoutPurchaseOn: string | null;
  checkedUntil: string;
  yield: { cdiPercent: number; monthlyPct: number | null; cdiDate: string | null };
  /** The average everyday spending already taken off the account; months 0 = there was none to average. */
  everyday: { monthly: number; months: number };
}

export interface SimulationRequestBody {
  householdId: string;
  totalAmount: number;
  installments: number;
  accountId?: string;
  categoryName?: string;
  firstMonth?: string;
  ownSharePercent?: number;
  cashPrice?: number;
  downPayment?: number;
  cashbackPercent?: number;
  yieldCdiPercent?: number;
}

export const MAX_INSTALLMENTS = 24;
export const INSTALLMENT_SHORTCUTS = [3, 6, 10, 12] as const;

/* ---------- the request ---------- */

/**
 * The amount as typed ("1.234,56", "1234,56", "1234.56", "R$ 100"; "1,234.56" in English) in reais with at most 2 decimals; null when it is empty,
 * zero, negative or not a number.
 */
export function parseAmountText(text: string): number | null {
  const value = parseMoneyInput(text, { currency: true });
  if (value === null || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

export interface SimulatorForm {
  /** The price at once; empty = only the installments are simulated. */
  cashPrice?: string;
  installments: number | string;
  /** What each installment costs; empty = the price at once divided, with no interest. */
  installmentAmount?: string;
  downPayment?: string;
  /** Percent of the installments given back. */
  cashback?: string;
  /** What the money kept yields, in % of the CDI; empty = the server's default (100%). */
  yieldCdi?: string;
  accountId?: string;
  categoryName?: string;
  firstMonth?: string;
  /** My part, in percent, of a purchase that will be split ("50", "33,33"); empty = not split. */
  ownShare?: string;
}

export type SimulatorError = 'amount' | 'installments' | 'tooSmall' | 'ownShare' | 'downPayment' | 'cashback' | 'yieldCdi';

export type SimulationRequestResult = { ok: true; body: SimulationRequestBody } | { ok: false; error: SimulatorError };

const cents = (value: number): number => Math.round(value * 100);

function installmentCount(form: Pick<SimulatorForm, 'installments'>): number | null {
  const n = Number(String(form.installments).trim());
  return Number.isInteger(n) && n >= 1 && n <= MAX_INSTALLMENTS ? n : null;
}

/** Preview while typing: what the installments add up to, down payment included; null while it cannot be told. */
export function installmentsTotal(form: Pick<SimulatorForm, 'installments' | 'installmentAmount' | 'downPayment'>): number | null {
  const count = installmentCount(form);
  const each = parseAmountText(form.installmentAmount ?? '');
  if (count === null || each === null) return null;
  return (cents(each) * count + cents(parseAmountText(form.downPayment ?? '') ?? 0)) / 100;
}

/** A typed percentage from 0 to `max` (a trailing % is fine); undefined when empty, null when refused. */
function typedPercent(text: string | undefined, max: number): number | null | undefined {
  const clean = (text ?? '').trim().replace(/%$/, '');
  if (!clean) return undefined;
  const value = parseTypedNumber(clean, { maxDecimals: 2 });
  return value === null || value > max ? null : value;
}

/** The request body from the form; only what was filled is sent, so the server decides the defaults. */
export function simulationRequest(form: SimulatorForm, householdId: string): SimulationRequestResult {
  const cashPrice = parseAmountText(form.cashPrice ?? '');
  const each = parseAmountText(form.installmentAmount ?? '');
  if (cashPrice === null && each === null) return { ok: false, error: 'amount' };
  const installments = installmentCount(form);
  if (installments === null) return { ok: false, error: 'installments' };
  const downPayment = parseAmountText(form.downPayment ?? '');
  const financed = each !== null ? cents(each) * installments : cents(cashPrice!) - cents(downPayment ?? 0);
  if (financed <= 0) return { ok: false, error: 'downPayment' };
  if (financed < installments) return { ok: false, error: 'tooSmall' };
  const body: SimulationRequestBody = { householdId, totalAmount: financed / 100, installments };
  if (cashPrice !== null) body.cashPrice = cashPrice;
  if (downPayment !== null) body.downPayment = downPayment;
  const cashback = typedPercent(form.cashback, 100);
  if (cashback === null) return { ok: false, error: 'cashback' };
  if (cashback !== undefined) body.cashbackPercent = cashback;
  const yieldCdi = typedPercent(form.yieldCdi, 300);
  if (yieldCdi === null) return { ok: false, error: 'yieldCdi' };
  if (yieldCdi !== undefined) body.yieldCdiPercent = yieldCdi;
  if (form.accountId) body.accountId = form.accountId;
  if (form.categoryName) body.categoryName = form.categoryName;
  if (form.firstMonth) body.firstMonth = form.firstMonth;
  const shareText = (form.ownShare ?? '').trim();
  if (shareText) {
    const percent = parseAmountText(shareText.replace(/%$/, ''));
    if (percent === null || percent > 100) return { ok: false, error: 'ownShare' };
    if (percent < 100) body.ownSharePercent = percent;
  }
  return { ok: true, body };
}

/* ---------- the answer ---------- */

const MONTHS_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'dez/2026' for '2026-12' ('Dec/2026' in English). */
export function monthLabel(month: string): string {
  return `${(appLocale() === 'en-US' ? MONTHS_EN : MONTHS_PT)[Number(month.slice(5, 7)) - 1] ?? month.slice(5, 7)}/${month.slice(0, 4)}`;
}

export interface SimulationRow extends SimulationMonth {
  label: string;
  /** The month holds an installment of the new purchase. */
  hasInstallment: boolean;
  /** The purchase takes a budget (the general one or the category's) above its limit in this month. */
  overBudget: boolean;
  leftoverNegative: boolean;
}

/** The table rows, one per month, as the server sent them. */
export function simulationRows(sim: PurchaseSimulation): SimulationRow[] {
  const over = new Set(sim.budgetOverruns.map((o) => o.month));
  return sim.months.map((m) => ({
    ...m,
    label: monthLabel(m.month),
    hasInstallment: m.newInstallment > 0,
    overBudget: over.has(m.month),
    leftoverNegative: m.leftover < 0,
  }));
}

export interface SimulationSummary {
  /** "O mês mais apertado é ..."; null without an installment month. */
  tightest: string | null;
  /** The income is an estimate; says so, or says there was none. */
  incomeNote: string;
  /** One line per month that breaks a budget. */
  overruns: string[];
  /** The average of the last months against the tightest month; null when there is no average yet. */
  average: string | null;
  /** A split purchase: only my part counts in the figures; null when it is not split. */
  share: string | null;
}

const abs = (n: number): number => Math.abs(n);

/** The sentences about the answer. `money` formats a value in reais. */
export function simulationSummary(
  sim: PurchaseSimulation,
  money: (value: number) => string,
  /** The name of a category as the screens show it ('' when unknown: the internal id is never shown). */
  categoryLabel: (categoryName: string) => string = (categoryName) => categoryName,
): SimulationSummary {
  const t = sim.tightest;
  const tightest = t
    ? peopleTx('pplPsTightest', { month: monthLabel(t.month), detail: t.leftover < 0 ? peopleTx('pplPsShort', { amount: money(abs(t.leftover)) }) : peopleTx('pplPsSurplus', { amount: money(t.leftover) }), without: money(t.leftoverWithoutPurchase) })
    : null;

  const incomeNote = sim.hasExpectedIncome
    ? peopleTx('pplPsIncomeEstimate')
    : peopleTx('pplPsIncomeNone');

  const overruns = sim.budgetOverruns.map((o) => {
    const label = o.scope === 'GENERAL' ? '' : categoryLabel(o.categoryName);
    const what = o.scope === 'GENERAL' ? peopleTx('pplPsBudgetGeneral') : label && !label.startsWith('CUSTOM:') ? peopleTx('pplPsBudgetOf', { label }) : peopleTx('pplPsBudgetCategory');
    return peopleTx('pplPsOverrun', { month: monthLabel(o.month), what, projected: money(o.projected), limit: money(o.limit), without: money(o.withoutPurchase) });
  });

  let average: string | null = null;
  const avg = sim.averageExpense;
  const row = t ? sim.months.find((m) => m.month === t.month) : undefined;
  if (avg.amount > 0 && row) {
    const diff = Math.round((row.total - avg.amount) * 100) / 100;
    const relation = diff === 0 ? peopleTx('pplPsRelEqual') : peopleTx(diff > 0 ? 'pplPsRelAbove' : 'pplPsRelBelow', { amount: money(abs(diff)) });
    average = peopleTx('pplPsAverage', { months: avg.months, amount: money(avg.amount), month: monthLabel(row.month), relation });
  }
  const percent = sim.ownSharePercent ?? 100;
  const share = percent < 100
    ? peopleTx('pplPsShare', { percent: decimalText(percent) })
    : null;
  return { tightest, incomeNote, overruns, average, share };
}

export interface ComparisonView {
  /** Which way is better and how much it saves. */
  headline: string;
  /** Why, in one sentence. */
  reason: string;
  /** What the check of the account assumes about everyday spending; always shown. */
  everyday: string;
  /** The math behind the answer: label and value. */
  lines: Array<[string, string]>;
  notes: string[];
}

function comparisonHeadline(c: PurchaseComparison, amount: string): string {
  if (c.recommended === 'NONE') return simTx('statementSimFitsNone');
  if (c.recommended === 'EITHER') return simTx('statementSimBestEither', { amount });
  const cash = c.recommended === 'CASH';
  if (c.reason === 'MONEY') return simTx(cash ? 'statementSimFitsCash' : 'statementSimFitsInstallments');
  return simTx(cash ? 'statementSimBestCash' : 'statementSimBestInstallments', { amount });
}

function comparisonReason(c: PurchaseComparison, money: (value: number) => string): string {
  const { extraCost, yieldGain } = c.installments;
  const savings = money(c.savings);
  if (c.recommended === 'NONE') {
    if (c.negativeWithoutPurchaseOn) return simTx('statementSimAlreadyNegative', { date: dayMonthYear(c.negativeWithoutPurchaseOn) });
    return simTx('statementSimMissBoth', { short: money(c.cash.shortfall ?? 0), date: dayMonthYear(c.installments.negativeOn) });
  }
  if (c.recommended === 'EITHER') return simTx('statementSimWhyTie');
  if (c.reason === 'MONEY') {
    const tie = c.cheaper === 'TIE';
    if (c.recommended === 'INSTALLMENTS') return simTx(tie ? 'statementSimMissCashTie' : 'statementSimMissCash', { savings, short: money(c.cash.shortfall ?? 0) });
    return simTx(tie ? 'statementSimMissInstallmentsTie' : 'statementSimMissInstallments', { savings, short: money(c.installments.shortfall ?? 0) });
  }
  const gain = money(yieldGain);
  if (c.recommended === 'CASH') return simTx(yieldGain > 0 ? 'statementSimWhyCash' : 'statementSimWhyCashNoYield', { extra: money(extraCost), gain });
  if (extraCost > 0) return simTx('statementSimWhyCovered', { extra: money(extraCost), gain });
  if (extraCost === 0) return simTx('statementSimWhySamePrice', { gain });
  return simTx('statementSimWhyCheaper', { less: money(abs(extraCost)), gain });
}

function everydayNotice(c: PurchaseComparison, money: (value: number) => string): string {
  if (c.cash.fits === null) return simTx('statementSimNoAccount');
  const { monthly, months } = c.everyday;
  if (months === 0) return simTx('statementSimEverydayNone');
  return simTx(months === 1 ? 'statementSimEverydayOne' : 'statementSimEveryday', { amount: money(monthly), months });
}

/** At once or in installments: the answer first, then the math; null when the server compared nothing. */
export function comparisonView(sim: PurchaseSimulation, money: (value: number) => string): ComparisonView | null {
  const c = sim.comparison;
  if (!c) return null;
  const inst = c.installments;
  const split = (sim.ownSharePercent ?? 100) < 100;
  const perMonth = (pct: number): string => simTx('statementSimPerMonth', { percent: decimalText(pct) });
  const lines: Array<[string, string]> = [
    [simTx('statementSimColCash'), money(c.cash.price)],
    [simTx('statementSimLineTotal'), money(inst.total)],
  ];
  if (inst.downPayment > 0) lines.push([simTx('statementSimLineDown'), money(inst.downPayment)]);
  if (inst.cashback > 0) lines.push([simTx('statementSimLineCashback'), `− ${money(inst.cashback)}`]);
  if (inst.yieldGain > 0) lines.push([simTx('statementSimLineYield'), `− ${money(inst.yieldGain)}`]);
  lines.push([simTx('statementSimLineToday'), money(inst.todayValue)]);
  if (inst.monthlyInterestPct !== null) lines.push([simTx('statementSimLineInterest'), perMonth(inst.monthlyInterestPct)]);
  if (c.yield.monthlyPct !== null) lines.push([simTx('statementSimLineMyYield'), perMonth(c.yield.monthlyPct)]);
  lines.push([simTx('statementSimLineFirstDue'), dayMonthYear(inst.firstDueDate)]);
  if (split && c.cheaper !== 'TIE') lines.push([simTx('statementSimLineOwnSavings'), money(c.ownSavings)]);

  const notes: string[] = [];
  if (c.cash.fits !== null) notes.push(simTx('statementSimNoteCheck', { date: dayMonthYear(c.checkedUntil) }));
  notes.push(c.yield.monthlyPct === null ? simTx('statementSimNoteNoYield') : simTx('statementSimNoteYield', { percent: decimalText(c.yield.cdiPercent) }));
  if (split) notes.push(simTx('statementSimNoteWhole'));
  return { headline: comparisonHeadline(c, money(c.savings)), reason: comparisonReason(c, money), everyday: everydayNotice(c, money), lines, notes };
}

export interface CeilingCell {
  text: string;
  month: string;
  over: boolean;
}

export interface CeilingRow {
  key: string;
  label: string;
  cash: CeilingCell | null;
  installments: CeilingCell | null;
}

/** What is left in each ceiling paying at once and in installments, as the server sent it. */
export function ceilingRows(sim: PurchaseSimulation, money: (value: number) => string, categoryLabel: (categoryName: string) => string = (categoryName) => categoryName): CeilingRow[] {
  const cell = (c: CeilingAfterPurchase | null): CeilingCell | null =>
    c && { text: simTx(c.left < 0 ? 'statementSimCeilingOver' : 'statementSimCeilingLeft', { amount: money(abs(c.left)) }), month: monthLabel(c.month), over: c.left < 0 };
  return (sim.ceilings ?? []).map((c) => {
    const label = c.scope === 'GENERAL' ? simTx('statementSimCeilingGeneral') : categoryLabel(c.categoryName);
    return { key: `${c.scope}:${c.categoryName}`, label: label && !label.startsWith('CUSTOM:') ? label : peopleTx('pplPsBudgetCategory'), cash: cell(c.cash), installments: cell(c.installments) };
  });
}

/** The messages for a refused form. */
export const SIMULATOR_ERRORS = {
  get amount() { return peopleTx('pplPsErrAmount'); },
  get installments() { return peopleTx('pplPsErrInstallments', { max: MAX_INSTALLMENTS }); },
  get tooSmall() { return peopleTx('pplPsErrTooSmall'); },
  get downPayment() { return peopleTx('pplPsErrDownPayment'); },
  get cashback() { return peopleTx('pplPsErrCashback'); },
  get yieldCdi() { return peopleTx('pplPsErrYield'); },
  get ownShare() { return peopleTx('pplPsErrOwnShare'); },
};
