// Pure logic of the Investimentos page (P21 L5): positions of an investment account, their marks ("estimado", "sem
// cotação"), grouping by goal, the bodies of the forms and the Portuguese text of the API errors. The numbers come from
// GET /investments/accounts/:id/positions already calculated (value, result, cash balance, totals): nothing here
// recomputes a position value. The only sum done here is the subtotal of a group ("Sem meta"), in whole cents.
// Contract: specs/planos/P21-contrato-api.md.
import { investTx } from './investTexts';
import { isValidIsoDate, reaisToCents } from './adjustBalance';
import { appLocale, decimalText, parseTypedNumber } from './locale';

export type PositionKind = 'STOCK_EXCHANGE' | 'FIXED_INCOME' | 'CRYPTO';

/** P43 L2: a position valued by a quote (the exchange and crypto) as opposed to the estimate of a fixed income. */
export const hasQuote = (kind: PositionKind): boolean => kind !== 'FIXED_INCOME';
/** Crypto: the coin code in `ticker`, the quantity with up to 8 decimals, the quote in reais. */
export const isCrypto = (kind: PositionKind): boolean => kind === 'CRYPTO';
/** Decimals of the quantity a position takes: 8 for a coin (0,00012345 BTC), 6 for the exchange. */
export const quantityDecimals = (kind: PositionKind): number => (kind === 'CRYPTO' ? 8 : 6);
export type Indexer = 'CDI' | 'IPCA' | 'SELIC' | 'PREFIXED';
export type MovementType = 'OPENING' | 'BUY' | 'SELL' | 'INCOME';
export type ValueMark = 'MARKET' | 'NO_QUOTE' | 'ANCHOR' | 'ESTIMATED' | 'CLOSED';

export const INDEXERS: readonly Indexer[] = ['CDI', 'IPCA', 'SELIC', 'PREFIXED'];

export interface Position {
  /** P29: the class stored (null on positions created before it) and the one the portfolio groups by. */
  assetClass?: string | null;
  effectiveAssetClass?: string;
  id: string;
  accountId: string;
  savingsGoalId: string | null;
  kind: PositionKind;
  ticker: string | null;
  name: string;
  indexer: Indexer | null;
  rate: number | null;
  maturityDate: string | null;
  anchor: { amount: number; date: string } | null;
  closedAt: string | null;
  /** Carteira L17: the sector the user chose; absent before the server has it. */
  sector?: string | null;
  /** Carteira L17b: while there is no sector, the one public data suggests (absent before the server has it). */
  sectorSuggestion?: SectorSuggestion | null;
  quantity: number | null;
  avgPrice: number | null;
  costAmount: number;
  incomeLast12Months: number;
  createdAt?: string;
  // L2: market value
  currentValue: number;
  result: number;
  valueDate: string | null;
  valueMark: ValueMark;
  estimated: boolean;
  noQuote: boolean;
  ratesCarried: boolean;
  ratesMissing: boolean;
  lastQuote: { price: number; date: string } | null;
}

export interface Movement {
  id: string;
  positionId: string;
  type: MovementType;
  date: string;
  quantity: number | null;
  unitPrice: number | null;
  amount: number;
  notes: string | null;
  sourceRef: string | null;
  createdAt: string;
}

export interface PositionDetail extends Position {
  movements: Movement[];
}

export interface PositionsSummary {
  accountId: string;
  accountName: string;
  accountBalance: number;
  cashBalance: number;
  positionsCost: number;
  totalAtCost: number;
  valuedAt: string;
  positionsValue: number;
  positionsResult: number;
  totalValue: number;
  hasEstimates: boolean;
  hasNoQuote: boolean;
}

export interface AccountPositions {
  summary: PositionsSummary;
  positions: Position[];
}

/** The part of a goal (GET /savings-goals) the page needs. */
export interface GoalRef {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  remaining?: number;
  /** The value already comes from linked positions (the stored amount is hidden). */
  fromPositions?: boolean;
}

const POSITIONS_BASE = '/app/investments';

/** '/app/investments', '/app/investments/:accountId' or '/app/investments/:accountId/:positionId'. */
export function investmentsPath(accountId?: string, positionId?: string): string {
  if (!accountId) return POSITIONS_BASE;
  return positionId ? `${POSITIONS_BASE}/${accountId}/${positionId}` : `${POSITIONS_BASE}/${accountId}`;
}

/* ---------- display ---------- */

/** A quantity with up to 8 decimals, no trailing zeros: 11, 0,333333, 0,00012345, 1.234,5. A dash when there is none. */
export function formatQuantity(quantity: number | null | undefined): string {
  if (quantity === null || quantity === undefined || !Number.isFinite(quantity)) return '—';
  return new Intl.NumberFormat(appLocale(), { maximumFractionDigits: 8 }).format(Number(quantity.toFixed(8)));
}

const rateNumber = (rate: number): string => decimalText(Math.round(rate * 10000) / 10000);

/** '100% do CDI', '100% da Selic', 'IPCA + 6,5% a.a.', 'Prefixado 12% a.a.'; empty without an indexer. */
export function indexerText(indexer: Indexer | null | undefined, rate: number | null | undefined): string {
  if (!indexer || rate === null || rate === undefined) return '';
  const r = rateNumber(rate);
  switch (indexer) {
    case 'CDI':
      return investTx('invIdxCdi', { rate: r });
    case 'SELIC':
      return investTx('invIdxSelic', { rate: r });
    case 'IPCA':
      return investTx('invIdxIpca', { rate: r });
    case 'PREFIXED':
      return investTx('invIdxPrefixed', { rate: r });
    default:
      return '';
  }
}

export type PositionMark = 'estimated' | 'noQuote' | 'staleQuote' | 'ratesCarried' | 'ratesMissing';

const isClosed = (p: Pick<Position, 'closedAt' | 'valueMark'>): boolean => !!p.closedAt || p.valueMark === 'CLOSED';

/**
 * Days after which the last close of a bolsa position is old on the screen. A typed quote (carteira L8) for a ticker
 * brapi does not know is never refreshed: without this the position would keep that price for weeks with no warning.
 * Looser than the daily routine's alarm (4 days, backend investments.staleness.ts), so a long holiday is not flagged.
 */
export const STALE_QUOTE_DAYS = 7;

const minusDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** True for an open bolsa position whose last close is more than STALE_QUOTE_DAYS before [today] (YYYY-MM-DD). */
export function quoteIsStale(p: Pick<Position, 'kind' | 'closedAt' | 'valueMark' | 'lastQuote'>, today: string): boolean {
  if (!hasQuote(p.kind) || isClosed(p) || !p.lastQuote) return false;
  return p.lastQuote.date < minusDays(today, STALE_QUOTE_DAYS);
}

/** The marks the screen shows next to a value: "sem cotação" (bolsa), "estimado" (renda fixa) and the rate warnings. */
export function positionMarks(
  p: Pick<Position, 'kind' | 'closedAt' | 'valueMark' | 'estimated' | 'noQuote' | 'ratesCarried' | 'ratesMissing' | 'lastQuote'>,
  today?: string,
): PositionMark[] {
  if (isClosed(p)) return [];
  const marks: PositionMark[] = [];
  if (p.noQuote) marks.push('noQuote');
  if (today && quoteIsStale(p, today)) marks.push('staleQuote');
  if (p.estimated) marks.push('estimated');
  if (p.ratesCarried) marks.push('ratesCarried');
  if (p.ratesMissing) marks.push('ratesMissing');
  return marks;
}

export interface ValueDateInfo {
  kind: 'quote' | 'estimate' | 'anchor';
  date: string;
}

/** Which date the value refers to and what it is: the quote day (bolsa), the estimate day or the informed value. */
export function valueDateInfo(p: Pick<Position, 'kind' | 'closedAt' | 'valueMark' | 'valueDate' | 'lastQuote'>): ValueDateInfo | null {
  if (isClosed(p)) return null;
  if (hasQuote(p.kind)) return p.lastQuote ? { kind: 'quote', date: p.lastQuote.date } : null;
  if (!p.valueDate) return null;
  return { kind: p.valueMark === 'ANCHOR' ? 'anchor' : 'estimate', date: p.valueDate };
}

/** YYYY-MM-DD to DD/MM without any timezone shift. */
export function shortDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[3]}/${m[2]}` : value;
}

export function resultTone(result: number | null | undefined): 'up' | 'down' | 'flat' {
  if (typeof result !== 'number' || !Number.isFinite(result) || result === 0) return 'flat';
  return result > 0 ? 'up' : 'down';
}

export function splitPositions<T extends { closedAt: string | null }>(positions: readonly T[]): { open: T[]; closed: T[] } {
  return { open: positions.filter((p) => !p.closedAt), closed: positions.filter((p) => !!p.closedAt) };
}

/* ---------- grouping by goal ---------- */

export interface PositionGroup {
  /** The goal id, or 'none' for the positions without a goal. */
  key: string;
  goalId: string | null;
  goalName: string | null;
  /** The position points to a goal the goals list did not bring (deleted, or the list failed). */
  goalMissing: boolean;
  target: number | null;
  current: number | null;
  remaining: number | null;
  positions: Position[];
  /** Sum of the current value of the positions of the group. */
  valueTotal: number;
}

const byText = (a: string, b: string): number => a.localeCompare(b, 'pt-BR');
const labelOf = (p: Position): string => p.ticker ?? p.name;

function sortPositions(list: Position[]): Position[] {
  return [...list].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'FIXED_INCOME' ? 1 : b.kind === 'FIXED_INCOME' ? -1 : a.kind === 'STOCK_EXCHANGE' ? -1 : 1;
    return byText(labelOf(a), labelOf(b));
  });
}

/** The positions grouped by goal: goals by name, goals the list lacks next, "Sem meta" last. Empty groups are not listed. */
export function groupByGoal(positions: readonly Position[], goals: readonly GoalRef[]): PositionGroup[] {
  const byGoal = new Map<string, Position[]>();
  const none: Position[] = [];
  for (const p of positions) {
    if (!p.savingsGoalId) none.push(p);
    else byGoal.set(p.savingsGoalId, [...(byGoal.get(p.savingsGoalId) ?? []), p]);
  }
  const total = (list: Position[]): number => list.reduce((sum, p) => sum + reaisToCents(p.currentValue ?? 0), 0) / 100;

  const known: PositionGroup[] = [];
  const missing: PositionGroup[] = [];
  for (const [goalId, list] of byGoal) {
    const goal = goals.find((g) => g.id === goalId);
    if (goal) {
      const remaining = typeof goal.remaining === 'number' && Number.isFinite(goal.remaining)
        ? goal.remaining
        : Math.max(0, reaisToCents(goal.targetAmount) - reaisToCents(goal.currentAmount)) / 100;
      known.push({
        key: goalId, goalId, goalName: goal.name, goalMissing: false, target: goal.targetAmount, current: goal.currentAmount, remaining,
        positions: sortPositions(list), valueTotal: total(list),
      });
    } else {
      missing.push({
        key: goalId, goalId, goalName: null, goalMissing: true, target: null, current: null, remaining: null,
        positions: sortPositions(list), valueTotal: total(list),
      });
    }
  }
  known.sort((a, b) => byText(a.goalName ?? '', b.goalName ?? ''));
  missing.sort((a, b) => byText(a.key, b.key));
  const groups = [...known, ...missing];
  if (none.length > 0) {
    groups.push({
      key: 'none', goalId: null, goalName: null, goalMissing: false, target: null, current: null, remaining: null,
      positions: sortPositions(none), valueTotal: total(none),
    });
  }
  return groups;
}

/* ---------- accounts ---------- */

/** The investment account the page shows (by id, or the first one) and the choices. `account` is null when there is none. */
export function pickInvestmentAccount<T extends { id: string; type: string; isActive: boolean }>(
  accounts: readonly T[],
  accountId: string | undefined,
): { account: T | null; options: T[] } {
  const options = accounts.filter((a) => a.type === 'INVESTMENT' && a.isActive);
  const account = accountId ? (options.find((a) => a.id === accountId) ?? null) : (options[0] ?? null);
  return { account, options };
}

/** True when the account already has positions (open or closed): its value comes from them, not from a typed value. */
export function hasPositions(list: { positions: readonly unknown[] } | null | undefined): boolean {
  return !!list && list.positions.length > 0;
}

/** The accounts that still take a typed market value (the ones without positions). */
export function valuationAccounts<T extends { id: string }>(accounts: readonly T[], withPositions: ReadonlySet<string>): T[] {
  return accounts.filter((a) => !withPositions.has(a.id));
}

/* ---------- forms ---------- */

/** A quantity, price or rate with up to [maxDecimals] decimals, read in the language in effect. */
export function parseDecimal(text: string, maxDecimals: number): number | null {
  return parseTypedNumber(text, { maxDecimals });
}

export type FormError =
  | 'ticker'
  | 'name'
  | 'indexer'
  | 'rate'
  | 'date'
  | 'future'
  | 'quantity'
  | 'price'
  | 'priceOrAmount'
  | 'amount'
  | 'notes';

export type FormErrors<K extends string> = Partial<Record<K, FormError>>;
export type FormResult<B, K extends string> = { ok: true; body: B } | { ok: false; errors: FormErrors<K> };

const MAX_NOTES = 255;
const TICKER_RE = /^[A-Z0-9]{1,12}$/;
const COIN_RE = /^[A-Z0-9]{2,10}$/;

export interface NewPositionForm {
  kind: PositionKind;
  /** P29: what the portfolio groups the position by; '' = not chosen (left out of the body). */
  assetClass?: string;
  ticker: string;
  name: string;
  /** '' = no goal. */
  savingsGoalId: string;
  indexer: string;
  rateText: string;
  maturityDate: string;
  openingDate: string;
  openingQuantityText: string;
  openingPriceText: string;
  /** Fixed income: the applied value typed in cents; null = no opening balance. */
  openingCents: number | null;
}

export type NewPositionField =
  | 'ticker'
  | 'name'
  | 'indexer'
  | 'rate'
  | 'maturityDate'
  | 'openingDate'
  | 'openingQuantity'
  | 'openingPrice'
  | 'openingAmount';

function dateError(date: string, today: string): FormError | null {
  if (!isValidIsoDate(date)) return 'date';
  return date > today ? 'future' : null;
}

/**
 * P29: the asset classes a position can take, by how it is valued (the server refuses the others). The first one is the
 * default of the form.
 */
export function assetClassOptions(kind: PositionKind): Array<{ value: string; label: string }> {
  if (kind === 'CRYPTO') return [{ value: 'CRYPTO', label: investTx('invClassCrypto') }];
  return kind === 'STOCK_EXCHANGE'
    ? [
        { value: 'REAL_ESTATE_FUND', label: investTx('invKindFii') },
        { value: 'STOCK', label: investTx('invStudyKindStock') },
        { value: 'ETF', label: investTx('invKindEtf') },
        { value: 'BDR', label: investTx('invKindBdr') },
        { value: 'OTHER', label: investTx('invKindOther') },
      ]
    : [
        { value: 'FIXED_INCOME', label: investTx('invKindFixedOr') },
        { value: 'TREASURY', label: investTx('invClassTreasury') },
        { value: 'OTHER', label: investTx('invKindOther') },
      ];
}

/** P43 L1: ETF, BDR and crypto have no notes ("Sua nota" only weighs FIIs and stocks); a position with no class stored keeps it. */
export function positionHasRating(p: { kind: PositionKind; effectiveAssetClass?: string | null }): boolean {
  return p.kind === 'STOCK_EXCHANGE' && !['ETF', 'BDR', 'CRYPTO'].includes(p.effectiveAssetClass ?? '');
}

/** The kinds the new-position form offers, in order (P43 L2: crypto is the third). */
export function positionKindOptions(label: (key: 'invKindStock' | 'invKindFixed' | 'invKindCrypto') => string): Array<{ value: PositionKind; label: string }> {
  return [
    { value: 'STOCK_EXCHANGE', label: label('invKindStock') },
    { value: 'FIXED_INCOME', label: label('invKindFixed') },
    { value: 'CRYPTO', label: label('invKindCrypto') },
  ];
}

/** The body of POST /investments/accounts/:id/positions from the form, or what is wrong with it. */
export function newPositionBody(form: NewPositionForm, today: string): FormResult<Record<string, unknown>, NewPositionField> {
  const errors: FormErrors<NewPositionField> = {};
  const body: Record<string, unknown> = { kind: form.kind };
  if (form.assetClass) body.assetClass = form.assetClass;
  if (form.savingsGoalId) body.savingsGoalId = form.savingsGoalId;

  if (hasQuote(form.kind)) {
    const ticker = form.ticker.trim().toUpperCase();
    if (!(isCrypto(form.kind) ? COIN_RE : TICKER_RE).test(ticker)) errors.ticker = 'ticker';
    body.ticker = ticker;
    body.name = form.name.trim() || ticker;
    const qtyText = form.openingQuantityText.trim();
    const priceText = form.openingPriceText.trim();
    if (qtyText || priceText) {
      const quantity = parseDecimal(qtyText, quantityDecimals(form.kind));
      const unitPrice = parseDecimal(priceText, 6);
      if (quantity === null || quantity <= 0) errors.openingQuantity = 'quantity';
      if (unitPrice === null || unitPrice <= 0) errors.openingPrice = 'price';
      const dErr = dateError(form.openingDate, today);
      if (dErr) errors.openingDate = dErr;
      if (!errors.openingQuantity && !errors.openingPrice && !errors.openingDate) {
        body.opening = { date: form.openingDate, quantity, unitPrice };
      }
    }
  } else {
    const name = form.name.trim();
    if (!name) errors.name = 'name';
    body.name = name;
    if (!(INDEXERS as readonly string[]).includes(form.indexer)) errors.indexer = 'indexer';
    body.indexer = form.indexer;
    const rate = parseDecimal(form.rateText, 4);
    if (rate === null || rate <= 0) errors.rate = 'rate';
    body.rate = rate;
    if (form.maturityDate.trim()) {
      if (!isValidIsoDate(form.maturityDate)) errors.maturityDate = 'date';
      else body.maturityDate = form.maturityDate;
    }
    if (form.openingCents !== null) {
      if (form.openingCents <= 0) errors.openingAmount = 'amount';
      const dErr = dateError(form.openingDate, today);
      if (dErr) errors.openingDate = dErr;
      if (!errors.openingAmount && !errors.openingDate) body.opening = { date: form.openingDate, amount: form.openingCents / 100 };
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, body };
}

export interface MovementForm {
  type: MovementType;
  date: string;
  quantityText: string;
  priceText: string;
  /** The total typed in cents; null = not typed. */
  amountCents: number | null;
  notes: string;
}

export type MovementField = 'date' | 'quantity' | 'price' | 'amount' | 'notes';

/**
 * The body of POST /investments/positions/:id/movements. Bolsa buy/sell: quantity and the total or the unit price (the
 * total wins, as in the server). Provento and fixed income: only the amount; quantity and price are never sent (the API
 * answers 400 for them in fixed income and ignores them in a provento).
 */
export function movementBody(kind: PositionKind, form: MovementForm, today: string): FormResult<Record<string, unknown>, MovementField> {
  const errors: FormErrors<MovementField> = {};
  const body: Record<string, unknown> = { type: form.type, date: form.date };
  const dErr = dateError(form.date, today);
  if (dErr) errors.date = dErr;

  const hasAmount = form.amountCents !== null && form.amountCents > 0;
  if (hasQuote(kind) && form.type !== 'INCOME') {
    const quantity = parseDecimal(form.quantityText, quantityDecimals(kind));
    if (quantity === null || quantity <= 0) errors.quantity = 'quantity';
    else body.quantity = quantity;
    const unitPrice = parseDecimal(form.priceText, 6);
    if (hasAmount) body.amount = (form.amountCents as number) / 100;
    else if (unitPrice !== null && unitPrice > 0) body.unitPrice = unitPrice;
    else errors.price = 'priceOrAmount';
  } else if (hasAmount) {
    body.amount = (form.amountCents as number) / 100;
  } else {
    errors.amount = 'amount';
  }

  const notes = form.notes.trim();
  if (notes.length > MAX_NOTES) errors.notes = 'notes';
  else if (notes) body.notes = notes;
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, body };
}

/** The body of PATCH .../positions/:id that informs the value seen in the broker on a day (the new anchor of the estimate). */
export function anchorBody(form: { date: string; cents: number | null }, today: string): FormResult<{ anchor: { amount: number; date: string } }, 'date' | 'amount'> {
  const errors: FormErrors<'date' | 'amount'> = {};
  const dErr = dateError(form.date, today);
  if (dErr) errors.date = dErr;
  if (form.cents === null || form.cents <= 0) errors.amount = 'amount';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, body: { anchor: { amount: (form.cents as number) / 100, date: form.date } } };
}

/**
 * The body of POST .../positions/:id/quote (carteira L8): the close the user types for a day, when the bolsa has no quote
 * for the ticker. Price with comma or dot, up to six decimals, greater than zero.
 */
export function manualQuoteBody(form: { date: string; priceText: string }, today: string): FormResult<{ date: string; close: number }, 'date' | 'price'> {
  const errors: FormErrors<'date' | 'price'> = {};
  const dErr = dateError(form.date, today);
  if (dErr) errors.date = dErr;
  const close = parseDecimal(form.priceText, 6);
  if (close === null || close <= 0) errors.price = 'price';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, body: { date: form.date, close: close as number } };
}

/**
 * Whether the detail offers "Informar cotação" (carteira L8): 'suggest' on an open bolsa position worth only what was paid
 * (no quote), 'stale' when its last close is old (quoteIsStale, needs [today]), 'offer' on any other open bolsa position,
 * null otherwise (fixed income, closed, no ticker).
 */
export function quoteAction(
  p: Pick<Position, 'kind' | 'ticker' | 'closedAt' | 'noQuote' | 'valueMark' | 'lastQuote'>,
  today?: string,
): 'suggest' | 'stale' | 'offer' | null {
  if (!hasQuote(p.kind) || !p.ticker || p.closedAt) return null;
  if (p.noQuote) return 'suggest';
  return today && quoteIsStale(p, today) ? 'stale' : 'offer';
}

export const clearAnchorBody = (): { anchor: null } => ({ anchor: null });
export const goalLinkBody = (goalId: string | null | undefined): { savingsGoalId: string | null } => ({ savingsGoalId: goalId ? goalId : null });
export const closeBody = (): { closed: true } => ({ closed: true });
export const reopenBody = (): { closed: false } => ({ closed: false });

/* ---------- movements ---------- */

export function movementTypeOptions(kind: PositionKind): Array<{ value: MovementType; label: string }> {
  // A coin pays no provento: buy and sell only.
  if (kind === 'CRYPTO') return [{ value: 'BUY', label: investTx('invBuy') }, { value: 'SELL', label: investTx('invSell') }];
  return kind === 'STOCK_EXCHANGE'
    ? [
        { value: 'BUY', label: investTx('invBuy') },
        { value: 'SELL', label: investTx('invSell') },
        { value: 'INCOME', label: investTx('invIncomeMove') },
      ]
    : [
        { value: 'BUY', label: investTx('invInvestmentMove') },
        { value: 'SELL', label: investTx('invRedemption') },
      ];
}

export function movementTypeLabel(kind: PositionKind, type: MovementType): string {
  if (type === 'OPENING') return investTx('invOpeningBalance');
  if (type === 'INCOME') return investTx('invIncomeMove');
  if (kind === 'FIXED_INCOME') return type === 'BUY' ? investTx('invInvestmentMove') : investTx('invRedemption');
  return type === 'BUY' ? investTx('invBuy') : investTx('invSell');
}

/** What the movement does to the cash balance of the broker: a purchase takes money out, a sale or provento puts it in. */
export function movementEffect(type: MovementType): 'in' | 'out' | 'none' {
  if (type === 'BUY') return 'out';
  if (type === 'SELL' || type === 'INCOME') return 'in';
  return 'none';
}

/* ---------- API errors ---------- */

export type ErrorContext = 'close' | 'deleteMovement' | 'movement' | 'createPosition' | 'link' | 'anchor' | 'quote' | 'generic';

export function closeRefusedText(): string {
  return investTx('invCloseRefused');
}
function deleteRefusedText(): string {
  return investTx('invDeleteRefused');
}

/**
 * The text of an API error in Portuguese, by status and by what the user was doing. Never the server's English text:
 * the regex read `serverMessage` (P49 bridge, until ticket 14 sends a code per refusal); `message` is the app's text.
 */
export function investmentErrorText(context: ErrorContext, err: { status?: number; message?: string; serverMessage?: string }): string {
  const message = err.message ?? '';
  const server = err.serverMessage ?? '';
  const status = err.status;
  if (status === undefined) return message || investTx('invRefusedGeneric');
  if (status === 403) return investTx('invOnlyEditorChange');
  if (status === 404) return investTx('invNotFoundInv');
  if (status === 409) {
    if (context === 'createPosition') return investTx('invPositionExists');
    if (context === 'movement') return investTx('invMovementExists');
    return investTx('invRecordExists');
  }
  if (status === 400) {
    if (context === 'close') return closeRefusedText();
    if (context === 'deleteMovement') return deleteRefusedText();
    if (context === 'quote' && /stock exchange|closed/i.test(server)) return investTx('invQuoteOnlyOpen');
    if (/sell more|more than|exceed|insufficient/i.test(server)) return investTx('invSellTooMuch');
    if (/closed/i.test(server)) return investTx('invPositionClosed');
    if (/inactive/i.test(server)) return investTx('invAccountInactive');
    if (/future/i.test(server)) return investTx('invDateFuture');
    return investTx('invServerRefusedData');
  }
  if (status >= 500) return investTx('invServerError');
  return message || investTx('invRefusedGeneric');
}

/** The status, message and server sentence of an error thrown by the API client (utils/api.ts); empty for anything else. */
export function apiErrorParts(err: unknown): { status?: number; message?: string; serverMessage?: string } {
  if (!(err instanceof Error)) return {};
  const { status, serverMessage } = err as Error & { status?: unknown; serverMessage?: unknown };
  return {
    status: typeof status === 'number' ? status : undefined,
    message: err.message,
    ...(typeof serverMessage === 'string' ? { serverMessage } : {}),
  };
}

/* ---------- setor do ativo (carteira L17) ---------- */

/** The FII sectors the user approved on 07/12/2026 (spec fase 2, section 8). */
const FII_SECTORS = ['Logística', 'Recebíveis', 'Shoppings', 'Lajes corporativas', 'Híbrido', 'Outros'] as const; // pt-data: setor gravado no banco (valor que a API guarda e devolve)
/** The economic sectors of the B3. */
const STOCK_SECTORS = [
  'Bens industriais', 'Comunicações', 'Consumo cíclico', 'Consumo não cíclico', 'Financeiro', 'Materiais básicos', // pt-data: setor gravado no banco (valor que a API guarda e devolve)
  'Petróleo, gás e biocombustíveis', 'Saúde', 'Tecnologia da informação', 'Utilidade pública', 'Outros', // pt-data: setor gravado no banco (valor que a API guarda e devolve)
] as const;
export const SECTOR_OTHER = '__other';
export const SECTOR_MAX = 40;

/** The known sectors for a class. Fixed income and treasury are one sector in the portfolio: nothing to choose. */
export function sectorOptions(assetClass: string | null | undefined): string[] {
  if (assetClass === 'REAL_ESTATE_FUND') return [...FII_SECTORS];
  if (assetClass === 'STOCK' || assetClass === 'OTHER') return [...STOCK_SECTORS];
  return []; // fixed income and treasury, and (P43 L1) ETF, BDR and crypto: no sector to choose
}

export interface SectorForm {
  /** A listed sector, SECTOR_OTHER (free text in `other`) or '' (none). */
  choice: string;
  other: string;
}

export function sectorForm(current: string | null | undefined, assetClass: string | null | undefined): SectorForm {
  if (!current) return { choice: '', other: '' };
  return sectorOptions(assetClass).includes(current) ? { choice: current, other: '' } : { choice: SECTOR_OTHER, other: current };
}

export function sectorBody(form: SectorForm): { ok: true; body: { sector: string | null } } | { ok: false; error: string } {
  if (form.choice === '') return { ok: true, body: { sector: null } };
  if (form.choice !== SECTOR_OTHER) return { ok: true, body: { sector: form.choice } };
  const typed = form.other.trim().replace(/\s+/g, ' ');
  if (!typed) return { ok: false, error: investTx('invSectorWrite') };
  if (typed.length > SECTOR_MAX) return { ok: false, error: investTx('invSectorMax', { max: SECTOR_MAX }) };
  return { ok: true, body: { sector: typed } };
}

/* ---------- setor sugerido (carteira L17b) ---------- */

export interface SectorSuggestion {
  sector: string;
  source: 'CVM' | 'B3';
}

const SUGGESTION_SOURCE: Record<SectorSuggestion['source'], string> = {
  get CVM() {
    return investTx('invSourceCvm');
  },
  get B3() {
    return investTx('invSourceB3');
  },
};

/** What the detail shows while the asset has no sector and public data suggests one; null otherwise. */
export function sectorSuggestionView(p: { sector?: string | null; sectorSuggestion?: SectorSuggestion | null }) {
  if (p.sector || !p.sectorSuggestion) return null;
  const { sector, source } = p.sectorSuggestion;
  return { text: investTx('invSuggestionText', { sector: sector }), source: SUGGESTION_SOURCE[source] ?? '', body: { sector } };
}
