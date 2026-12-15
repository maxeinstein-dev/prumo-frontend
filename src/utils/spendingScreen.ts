/**
 * Presentation logic of the Gastos screen (P27 L6, specs/redesign-enxuto.md section 7). Pure: no React, so
 * tests/t82_spending_screen.mts runs it under tsx (SPENDING_SCREEN_MODULE points it at a mutated copy).
 *
 * It only shapes what the server answers: GET /budgets/summary (the ceiling of each category already resolved in
 * reais), GET /dashboard/home (the same "today and forecast" situation the Início shows), GET /review (the suggestions
 * of the P26) and GET /budgets/income-base. A ceiling that is a percentage with no income base in force arrives as
 * `null` and is drawn as "sem teto calculável": never as zero, never as R$ 0,00.
 *
 * Money: the budget endpoints speak reais, the review and the home speak cents; every text goes through `money(cents)`.
 */
import { decimalText, parseMoneyInput, parseTypedNumber } from './locale';
import { moneyFieldText } from './moneyField';
import { watchView, type CentsFormatter, type HomeSummaryData } from './homeMobile';
import { KIND_ORDER, type ReviewSuggestion } from './review';
import { monthLabel, shiftMonthKey } from './mobileShell';
import { peopleTx } from './peopleTexts';
import { homeTextPt, type HomeTx } from './homeTexts';

export const SPENDING_PATH = '/app/spending';

/** The ceiling of specs/redesign-enxuto.md, rule 1: no screen has more than five blocks. */
export const SPENDING_MAX_BLOCKS = 5;

export type SpendingBlock = 'categories' | 'watch' | 'cut' | 'comparison';

/** The blocks to draw, in order. "Para olhar" and "Onde cortar" are drawn only when they have something to say. */
export function spendingBlocks(input: { hasWatch: boolean; hasCut: boolean }): SpendingBlock[] {
  const blocks: SpendingBlock[] = ['categories'];
  if (input.hasWatch) blocks.push('watch');
  if (input.hasCut) blocks.push('cut');
  blocks.push('comparison');
  return blocks.slice(0, SPENDING_MAX_BLOCKS);
}

const toCents = (reais: number): number => Math.round(reais * 100);

/** A ceiling or a remainder from the API: a finite number, or null (null is "not calculable", never 0). */
export function limitFromApi(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** "Sem teto calculável", in the language in effect. */
export const noCeilingText = (): string => peopleTx('pplSpNoCeiling');

/** "R$ 625,00", or "Sem teto calculável" for a ceiling that has no value. */
export function limitText(limit: number | null, money: CentsFormatter): string {
  return limit === null ? noCeilingText() : money(toCents(limit));
}

/* ---------- GET /budgets/summary ---------- */

export type LimitForm = 'fixed' | 'share';

/** A row of GET /budgets/summary (reais). `monthlyLimit` and `remaining` are null for a percentage with no base. */
export interface SummaryRow {
  budgetId: string;
  categoryName: string;
  type?: string;
  monthlyLimit: number | null;
  spending: number;
  measured?: number;
  remaining: number | null;
  percentage?: number;
  isOverBudget?: boolean;
  limitForm?: LimitForm;
  incomeSharePercent?: number | null;
  /** First month in force ('YYYY-MM'). */
  month?: string;
  /** P26 L4: the average a reduced ceiling started from (reais); null for one set by hand. */
  referenceAmount?: number | null;
  /** Last month in force ('YYYY-MM'); null or absent = no end. */
  endMonth?: string | null;
  /** How the budget is measured (absent on an older API: the whole spending). */
  measure?: 'WHOLE' | 'OWN_SHARE';
}

/** A summary row with the amounts read the safe way (null stays null). */
export function summaryRowView(row: Pick<SummaryRow, 'budgetId' | 'categoryName'> & Partial<SummaryRow>): {
  budgetId: string;
  categoryName: string;
  limit: number | null;
  remaining: number | null;
  spending: number;
} {
  return {
    budgetId: row.budgetId,
    categoryName: row.categoryName,
    limit: limitFromApi(row.monthlyLimit),
    remaining: limitFromApi(row.remaining),
    spending: limitFromApi(row.spending) ?? 0,
  };
}

/** 12.5 -> "12,5", 10 -> "10" (pt-BR, up to four decimals like the server keeps). */
export function percentText(percent: number): string {
  return decimalText(Math.round(percent * 10000) / 10000);
}

type FormFields = Pick<SummaryRow, 'limitForm' | 'incomeSharePercent' | 'monthlyLimit'>;

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * Which form the ceiling has and the account behind it: "12,5% de R$ 5.000,00 = R$ 625,00" for a percentage,
 * "Valor fixo de R$ 600,00" for a fixed one. `baseReais` is the income base in force in the month shown.
 */
export function ceilingFormText(row: FormFields, baseReais: number | null, money: CentsFormatter): string {
  const limit = limitFromApi(row.monthlyLimit);
  if (row.limitForm === 'share' && typeof row.incomeSharePercent === 'number') {
    const pct = percentText(row.incomeSharePercent);
    if (baseReais === null || limit === null) return peopleTx('pplSpShareNoBase', { pct });
    return peopleTx('pplSpPreviewShare', { percent: pct, base: money(toCents(baseReais)), amount: money(toCents(limit)) });
  }
  return limit === null ? peopleTx('pplSpFixed') : peopleTx('pplSpFixedOf', { amount: money(toCents(limit)) });
}

export type CeilingTone = 'ok' | 'warn' | 'ahead' | 'forecast' | 'over';

export interface CeilingRow {
  key: string;
  budgetId: string;
  categoryName: string;
  name: string;
  /** `uncalculable`: a percentage of a base that is not defined; there is no ceiling to compare with. */
  kind: 'limited' | 'uncalculable';
  /** The ceiling in reais as text; null when it is not calculable. */
  limit: string | null;
  /** Bar width, 0 to 100. */
  percent: number;
  tone: CeilingTone;
  /** "Hoje R$ 300,00 de R$ 600,00"; null without a ceiling. */
  amounts: string | null;
  situation: string;
  /** P47 #01: the one line of the category ("resta R$ X", "passa R$ X"); the rest opens with a tap. */
  short: string;
  /** P47 #01: what opens with the tap: "Gasto R$ X de R$ Y", and the situation of the Início when it flags the category. */
  detail: string | null;
  form: LimitForm;
  formText: string;
  source: SummaryRow;
}

type HomeForRows = Pick<HomeSummaryData, 'elapsedPercent' | 'watch'>;

/**
 * The categories that have a ceiling this month, worst first: over, then the closest to the ceiling, and the ones
 * with no calculable ceiling at the end. The situation of a category the Início flags (over, forecast over, ahead of the
 * month) is the Início's own text.
 */
export function categoryRows(
  rows: readonly SummaryRow[] | undefined,
  home: HomeForRows | undefined,
  categoryLabel: (name: string) => string,
  money: CentsFormatter,
  baseReais: number | null,
  /** Text function of the Início's situations ("Vai passar ... com as previsões"): the screen passes the language in effect. */
  homeTexts: HomeTx = homeTextPt,
): CeilingRow[] {
  const flagged = new Map((home?.watch.categories ?? []).map((c) => [c.categoryName, c]));
  const built = (rows ?? [])
    .filter((r) => r.type === undefined || r.type === 'EXPENSE')
    .map((r) => {
      const limit = limitFromApi(r.monthlyLimit);
      const form: LimitForm = r.limitForm === 'share' ? 'share' : 'fixed';
      const base = {
        key: r.budgetId,
        budgetId: r.budgetId,
        categoryName: r.categoryName,
        name: categoryLabel(r.categoryName),
        form,
        formText: ceilingFormText(r, baseReais, money),
        source: r,
      };
      if (limit === null) {
        return { order: [2, 0], row: { ...base, kind: 'uncalculable' as const, limit: null, percent: 0, tone: 'ok' as const, amounts: null, situation: noCeilingText(), short: noCeilingText(), detail: null } };
      }
      const measured = limitFromApi(r.measured) ?? limitFromApi(r.spending) ?? 0;
      const pct = limitFromApi(r.percentage) ?? (limit > 0 ? (measured / limit) * 100 : 0);
      const over = r.isOverBudget === true || measured > limit;
      const hit = flagged.get(r.categoryName);
      let tone: CeilingTone = over ? 'over' : pct >= 80 ? 'warn' : 'ok';
      let situation = over ? peopleTx('pplSpOver', { amount: money(toCents(measured - limit)) }) : peopleTx('pplSpLeft', { amount: money(toCents(limit - measured)) });
      // The one line: what is left, or by how much it passes (already, or with the planned entries of the Início)
      const forecastPast = hit && hit.state === 'forecast' ? hit.forecastCents - hit.limitCents : 0;
      let short = over
        ? peopleTx('pplSpgShortOver', { amount: money(toCents(measured - limit)) })
        : peopleTx('pplSpgShortLeft', { amount: money(toCents(limit - measured)) });
      if (!over && forecastPast > 0) short = peopleTx('pplSpgShortOver', { amount: money(forecastPast) });
      if (hit && home) {
        const view = watchView({ elapsedPercent: home.elapsedPercent, watch: { items: [], categories: [hit] } }, categoryLabel, money, homeTexts).categories[0];
        tone = view.tone;
        situation = view.text;
      }
      const spent = peopleTx('pplSpgSpent', { spent: money(toCents(measured)), limit: money(toCents(limit)) });
      return {
        order: [over ? 0 : 1, -pct],
        row: {
          ...base,
          kind: 'limited' as const,
          limit: money(toCents(limit)),
          percent: Math.min(100, Math.max(0, Math.round(pct))),
          tone,
          amounts: peopleTx('pplSpToday', { spent: money(toCents(measured)), limit: money(toCents(limit)) }),
          situation,
          short,
          detail: hit ? `${spent} · ${situation}` : spent,
        },
      };
    });
  built.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1]);
  return built.map((b) => b.row);
}

/** The categories that have a budget in force, calculable or not: they are judged by it, never by the average. */
export function ceilingCategories(rows: readonly SummaryRow[] | undefined): Set<string> {
  return new Set((rows ?? []).filter((r) => r.type === undefined || r.type === 'EXPENSE').map((r) => r.categoryName));
}

/* ---------- dialog of the ceiling ---------- */

/** "13,7", "1.234,56", "625", "13.7" -> number, read in the language in effect (`money`: with the money rule of
 *  parseMoneyInput); anything else is null. */
export function parseDecimal(text: string, money = false): number | null {
  return money ? parseMoneyInput(text) : parseTypedNumber(text);
}

/** The ceiling in cents for `percent` of the base, to the cent, half up (the server's own rounding). */
export function shareCeilingCents(baseCents: number, percent: number): number {
  const parts = Math.round(percent * 10000);
  return Math.floor((baseCents * parts + 500000) / 1000000);
}

export type CeilingBody = { monthlyLimit: number } | { incomeSharePercent: number };
export type CeilingCheck = { ok: true; body: CeilingBody } | { ok: false; error: string };

const has = (v: number | null | undefined): v is number => v !== null && v !== undefined;

/** The same rule as the server: exactly one of the amount (above 0) and the percentage (above 0, at most 100). */
export function ceilingRequest(input: { monthlyLimit?: number | null; incomeSharePercent?: number | null }): CeilingCheck {
  const amount = input.monthlyLimit;
  const percent = input.incomeSharePercent;
  if (has(amount) && has(percent)) return { ok: false, error: peopleTx('pplSpErrBoth') };
  if (!has(amount) && !has(percent)) return { ok: false, error: peopleTx('pplSpErrNone') };
  if (has(amount)) {
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: peopleTx('pplSpErrAmountPositive') };
    return { ok: true, body: { monthlyLimit: amount } };
  }
  if (!Number.isFinite(percent as number) || (percent as number) <= 0) return { ok: false, error: peopleTx('pplSpErrPercentPositive') };
  if ((percent as number) > 100) return { ok: false, error: peopleTx('pplSpErrPercentMax') };
  return { ok: true, body: { incomeSharePercent: percent as number } };
}

export interface CeilingForm {
  form: LimitForm;
  text: string;
}

/** What the dialog sends: the chosen form decides which field travels; the other one never does. */
export function ceilingFromForm(input: CeilingForm): CeilingCheck {
  const n = parseDecimal(input.text, input.form !== 'share');
  if (n === null) {
    return { ok: false, error: input.form === 'share' ? peopleTx('pplSpErrTypePercent') : peopleTx('pplSpErrTypeAmount') };
  }
  return input.form === 'share' ? ceilingRequest({ incomeSharePercent: n }) : ceilingRequest({ monthlyLimit: n });
}

/** The line under the field while typing: the account of a percentage, or the fixed amount, always in reais. */
export function ceilingPreview(input: CeilingForm, baseReais: number | null, money: CentsFormatter): string {
  const check = ceilingFromForm(input);
  if (!check.ok) return '';
  if ('monthlyLimit' in check.body) return peopleTx('pplSpPreviewMonthly', { amount: money(toCents(check.body.monthlyLimit)) });
  if (baseReais === null) return peopleTx('pplSpPreviewNoBase');
  const pct = check.body.incomeSharePercent;
  return peopleTx('pplSpPreviewShare', { percent: percentText(pct), base: money(toCents(baseReais)), amount: money(shareCeilingCents(toCents(baseReais), pct)) });
}

/** The ceiling in reais of what is typed; null when it is not valid or a percentage has no base to apply to. */
export function ceilingReais(input: CeilingForm, baseReais: number | null): number | null {
  const check = ceilingFromForm(input);
  if (!check.ok) return null;
  if ('monthlyLimit' in check.body) return check.body.monthlyLimit;
  return baseReais === null ? null : shareCeilingCents(toCents(baseReais), check.body.incomeSharePercent) / 100;
}

/** The text to start the other form with when the user switches: the same ceiling written the other way. */
export function equivalentText(to: LimitForm, reais: number | null, baseReais: number | null): string {
  if (reais === null || !Number.isFinite(reais) || reais <= 0) return '';
  if (to === 'fixed') return moneyFieldText(Math.round(reais * 100));
  if (baseReais === null || baseReais <= 0) return '';
  return percentText(Math.round((reais / baseReais) * 10000) / 100);
}

/** Which form is in force today, for the top of the dialog. */
export function ceilingNow(row: FormFields | null, baseReais: number | null, money: CentsFormatter): string {
  if (!row) return peopleTx('pplSpNowNone');
  return peopleTx('pplSpNow', { text: lowerFirst(ceilingFormText(row, baseReais, money)) });
}

export type SavePlan = { kind: 'update'; budgetId: string } | { kind: 'create'; month: string };

/**
 * A budget repeats from its month on. One that starts in the month shown is edited; one from an earlier month is left
 * alone (the past keeps its ceiling) and a new one starts in the month shown.
 */
export function ceilingSavePlan(row: Pick<SummaryRow, 'budgetId' | 'month'> | null, viewMonth: string): SavePlan {
  if (row && row.month === viewMonth) return { kind: 'update', budgetId: row.budgetId };
  return { kind: 'create', month: `${viewMonth}-01` };
}

/** A past month is for looking at: a new ceiling would rewrite history the user already lived. */
export function canEditCeilings(viewMonth: string, currentMonth: string): boolean {
  return viewMonth >= currentMonth;
}

/** P39 L1: the month after `key` ('2026-12' -> '2027-01'): where a ceiling that would start already over begins instead. */
export function nextMonthKey(key: string): string {
  return shiftMonthKey(key, 1);
}

export interface CategoryChoice {
  value: string;
  label: string;
}

/**
 * P39 L1: the categories "Novo teto" offers: the general ceiling and every expense category, minus the ones that already
 * have a ceiling in the month (those are edited from their own row). `merged` is the list of expense categories the app
 * already builds for the budget form (system and custom, with their display name).
 */
export function ceilingChoices(merged: ReadonlyArray<{ value: string; display: string }>, withCeiling: ReadonlySet<string>, generalLabel: string): CategoryChoice[] {
  const all: CategoryChoice[] = [{ value: 'GENERAL', label: generalLabel }, ...merged.map((c) => ({ value: c.value, label: c.display }))];
  return all.filter((c) => !withCeiling.has(c.value));
}

/**
 * P39 L1: what the category already spent in the month shown, in reais. A category with a ceiling brings its own measured
 * number (the one the ceiling is compared with); without one, the month's expense of the overview. null when unknown;
 * an income category is never spending.
 */
export function spentInMonth(
  categoryName: string,
  rows: ReadonlyArray<Pick<SummaryRow, 'categoryName'> & Partial<Pick<SummaryRow, 'measured' | 'spending'>>> | undefined,
  breakdown: ReadonlyArray<{ name: string; expense: number; ownExpense?: number }> | undefined,
  /** How the ceiling about to be created is measured: a ceiling by own share is compared with the own share of the month. */
  measure: 'WHOLE' | 'OWN_SHARE' = 'WHOLE',
): number | null {
  const row = (rows ?? []).find((r) => r.categoryName === categoryName);
  if (row) return limitFromApi(row.measured) ?? limitFromApi(row.spending);
  const item = (breakdown ?? []).find((b) => b.name === categoryName);
  if (!item) return null;
  const spent = measure === 'OWN_SHARE' && typeof item.ownExpense === 'number' ? item.ownExpense : item.expense;
  return spent > 0 ? spent : null;
}

/**
 * P39 L1: how a ceiling saved from the dialog is measured. One that already exists keeps its own measure (editing an
 * inherited one writes a new budget from this month on, and must not change how it is measured); a new one takes the
 * `usual` measure the server sends (the one the other budgets of the month have), WHOLE when it says nothing.
 */
export function newCeilingMeasure(row: Pick<SummaryRow, 'measure'> | null, usual: 'WHOLE' | 'OWN_SHARE' | undefined): 'WHOLE' | 'OWN_SHARE' {
  return row?.measure ?? usual ?? 'WHOLE';
}

/** P32 L5: how many months the "last month" list offers, counted from the month the ceiling starts. */
const END_MONTHS_OFFERED = 24;

/**
 * P32 L5: the months the "last month in force" field offers: the month the ceiling starts and the next ones. An end that is
 * already saved stays choosable even beyond the list; one before the start is dropped (it would be refused).
 */
export function ceilingEndOptions(startMonth: string, existingEnd?: string | null, count: number = END_MONTHS_OFFERED): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) out.push(shiftMonthKey(startMonth, i));
  if (existingEnd && existingEnd >= startMonth && !out.includes(existingEnd)) out.push(existingEnd);
  return out;
}

/**
 * P32 L5: what to send about the end of a ceiling: nothing when it did not change, `null` to take a saved end away, the
 * first day of the month otherwise (the server reads any day of the month).
 */
export function ceilingEndBody(chosen: string, previous: string | null | undefined): { endMonth?: string | null } {
  const before = previous ?? '';
  if (chosen === before) return {};
  return chosen === '' ? { endMonth: null } : { endMonth: `${chosen}-01` };
}

/** P32 L5: a last month before the month the ceiling starts is refused by the server; refuse it before sending. */
export function endBeforeStart(endKey: string, startKey: string): boolean {
  return endKey !== '' && endKey < startKey;
}

/** P39 L1: the ceiling about to be saved is below what the month already spent: it would be born over. */
export function ceilingBelowSpent(ceilingReais: number | null, spentReais: number | null): boolean {
  return ceilingReais !== null && spentReais !== null && spentReais > 0 && ceilingReais < spentReais;
}

/* ---------- income base ---------- */

/**
 * GET /budgets/income-base (reais). The server answers one of two formats: the new one (monthly automatic base:
 * `effective`, `source`, `automatic`, `manual`) and the old one (only `current`, `suggestion`, `history`, no DELETE).
 * The screen reads both; `differs` is no longer used.
 */
export interface IncomeBaseView {
  month: string;
  effective?: number | null;
  source?: 'manual' | 'automatic' | null;
  automatic?: { amount: number; salary: number; benefits: Array<{ name: string; amount: number; source: 'received' | 'forecast' }> } | null;
  manual?: { amount: number } | null;
  current: { amount: number; since: string } | null;
  suggestion: { amount: number } | null;
  differs?: boolean;
  history: Array<{ month: string; amount: number }>;
}

/** Only the new format of the server has `effective`; the old one (and its lack of DELETE) does not. */
const isMonthlyFormat = (view: IncomeBaseView): boolean => 'effective' in view && view.effective !== undefined;

/** The base in force in the month, in reais: `effective` (new format) or `current` (old format). */
export function incomeBaseAmount(view: IncomeBaseView | null | undefined): number | null {
  if (!view) return null;
  if (isMonthlyFormat(view)) return view.effective ?? null;
  return view.current?.amount ?? null;
}

/**
 * How long a typed value holds, in the words of the dialog: only that month on the new server; from that month on on
 * the old one (still live until the monthly base ships), which saves the value for the month and the ones after it.
 * Without an answer yet, the safer (wider) wording.
 */
export function incomeBaseScope(view: IncomeBaseView | null | undefined, month: string): string {
  return view && isMonthlyFormat(view) ? peopleTx('pplSpScopeOnly', { month: monthLabel(month) }) : peopleTx('pplSpScopeFrom', { month: monthLabel(month) });
}

export function incomeBaseLine(view: IncomeBaseView | null | undefined, month: string, money: CentsFormatter): string {
  const amount = incomeBaseAmount(view);
  return amount === null ? peopleTx('pplSpNoBase') : peopleTx('pplSpBaseOf', { month: monthLabel(month), amount: money(toCents(amount)) });
}

/** Where the base in force comes from; the old format only knows it was set before. */
export function incomeBaseOrigin(view: IncomeBaseView | null | undefined): string | null {
  if (!view || incomeBaseAmount(view) === null) return null;
  if (!isMonthlyFormat(view)) return peopleTx('pplSpOriginBefore');
  return view.source === 'manual' ? peopleTx('pplSpOriginManual') : view.source === 'automatic' ? peopleTx('pplSpOriginAuto') : null;
}

/** The automatic base as an account: salary + each benefit (received or forecast by business days) = total. */
export function incomeBaseAccount(view: IncomeBaseView | null | undefined, money: CentsFormatter): { lines: string[]; total: string } | null {
  if (!view || !isMonthlyFormat(view) || !view.automatic) return null;
  const a = view.automatic;
  return {
    lines: [
      peopleTx('pplSpSalary', { amount: money(toCents(a.salary)) }),
      ...a.benefits.map((b) => peopleTx(b.source === 'received' ? 'pplSpBenefitReceived' : 'pplSpBenefitForecast', { name: b.name, amount: money(toCents(b.amount)) })),
    ],
    total: money(toCents(a.amount)),
  };
}

/** What the dialog offers to type in: the automatic base (new format) or the habitual net of the Renda (old format). */
export function incomeBaseAutomaticAmount(view: IncomeBaseView | null | undefined): number | null {
  if (!view) return null;
  if (isMonthlyFormat(view)) return view.automatic?.amount ?? null;
  return view.suggestion?.amount ?? null;
}

/** "Voltar ao automático" needs a hand-typed value for the month and a server that has DELETE (the new format). */
export function canRevertIncomeBase(view: IncomeBaseView | null | undefined): boolean {
  return !!view && isMonthlyFormat(view) && view.manual != null;
}

/** Body of PUT /budgets/income-base: the value holds for `month` only. */
export function incomeBaseUpdate(amount: number, month: string, householdId: string | null | undefined): { householdId?: string; amount: number; month: string } {
  return { ...(householdId ? { householdId } : {}), amount, month };
}

/** Path of DELETE /budgets/income-base: removes the value typed for the month. */
export function incomeBaseRevertPath(month: string, householdId: string | null | undefined): string {
  const q = new URLSearchParams({ month, ...(householdId ? { householdId } : {}) });
  return `/budgets/income-base?${q.toString()}`;
}

export const INCOME_BASE_MAX = 10_000_000;

export function validateIncomeBase(text: string): { ok: true; amount: number } | { ok: false; error: string } {
  const n = parseDecimal(text, true);
  if (n === null || n <= 0) return { ok: false, error: peopleTx('pplSpErrBasePositive') };
  if (n > INCOME_BASE_MAX) return { ok: false, error: peopleTx('pplSpErrBaseHigh') };
  return { ok: true, amount: n };
}

/* ---------- para olhar, onde cortar ---------- */

/** Why an entry of "Para olhar" is there (the same words as the Início), in the language in effect; '' for another kind. */
export function watchWhy(kind: string): string {
  return kind === 'DUPLICATE' ? peopleTx('pplSpWatchDuplicate') : kind === 'NEW' ? peopleTx('pplSpWatchNew') : '';
}

const WATCH_KINDS: readonly string[] = ['DUPLICATE', 'NEW'];
const CUT_KINDS: readonly string[] = ['FIXED', 'ANT'];

const inOrder = (list: readonly ReviewSuggestion[], kinds: readonly string[]): ReviewSuggestion[] =>
  KIND_ORDER.filter((k) => kinds.includes(k)).flatMap((k) => list.filter((s) => s.kind === k));

/**
 * The review split in the three places of the screen: categories above their normal that have no ceiling (block 1,
 * "Definir teto"), possible double charges and new places (para olhar) and fixed charges, subscriptions and ant
 * spending (onde cortar; the fixed charges of an essential category go to "renegociar" instead). A category with a ceiling is judged by it, so its "above the normal" is left out.
 */
export function spendingSections(suggestions: readonly ReviewSuggestion[] | undefined, withCeiling: ReadonlySet<string>): {
  noCeiling: ReviewSuggestion[];
  watch: ReviewSuggestion[];
  cut: ReviewSuggestion[];
  /** Fixed charges of an essential category (P39 L2): not a cut, only worth renegotiating; no "Cancelei". */
  renegotiate: ReviewSuggestion[];
} {
  const list = suggestions ?? [];
  const cuttable = inOrder(list, CUT_KINDS);
  return {
    noCeiling: list.filter((s) => s.kind === 'INCREASE' && !!s.categoryName && !withCeiling.has(s.categoryName)),
    watch: inOrder(list, WATCH_KINDS),
    cut: cuttable.filter((s) => s.essential !== true),
    renegotiate: cuttable.filter((s) => s.essential === true),
  };
}

export function hasCut(input: { cut: readonly unknown[]; decisions: readonly unknown[]; renegotiate?: readonly unknown[] }): boolean {
  return input.cut.length > 0 || input.decisions.length > 0 || (input.renegotiate?.length ?? 0) > 0;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export interface NoCeilingRow {
  key: string;
  name: string;
  categoryName: string;
  line: string;
  /** P47 #01: what the month spent so far, the one value on the line of the category. */
  spent: string;
  suggestion: ReviewSuggestion;
}

/** The categories with no ceiling that are above their normal: the month so far against the average of P26. */
export function noCeilingRows(suggestions: readonly ReviewSuggestion[], categoryLabel: (name: string) => string, money: CentsFormatter): NoCeilingRow[] {
  return suggestions.map((s) => ({
    key: `${s.kind}:${s.key}`,
    name: categoryLabel(s.categoryName ?? s.label),
    categoryName: s.categoryName as string,
    line: peopleTx('pplSpNoCeilingLine', { current: money(num(s.detail?.currentCents)), baseline: money(num(s.detail?.baselineCents)) }),
    spent: money(num(s.detail?.currentCents)),
    suggestion: s,
  }));
}

/* ---------- comparativo ---------- */

/** The last months of GET /dashboard/overview (reais). */
export interface ComparisonItem {
  month: string;
  income: number;
  expense: number;
}

export function comparisonView(items: readonly ComparisonItem[] | undefined, money: CentsFormatter): {
  rows: Array<{ month: string; expense: string; percent: number }>;
  change: string | null;
} {
  const list = (items ?? []).filter((i) => Number.isFinite(i.expense));
  const max = Math.max(0, ...list.map((i) => i.expense));
  if (max <= 0) return { rows: [], change: null };
  const rows = list.map((i) => ({ month: i.month, expense: money(toCents(i.expense)), percent: Math.round((i.expense / max) * 100) }));
  const last = list[list.length - 1];
  const before = list[list.length - 2];
  let change: string | null = null;
  if (before && before.expense > 0) {
    const diff = Math.round(((last.expense - before.expense) / before.expense) * 100);
    change = diff === 0
      ? peopleTx('pplSpChangeSame', { last: last.month, before: before.month })
      : peopleTx(diff < 0 ? 'pplSpChangeLess' : 'pplSpChangeMore', { last: last.month, pct: Math.abs(diff), before: before.month });
  }
  return { rows, change };
}
