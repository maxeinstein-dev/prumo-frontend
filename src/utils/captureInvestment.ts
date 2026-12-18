/**
 * P21 L7: a draft read from an XP notification (a dividend or a dividend reinvestment) becomes an investment movement
 * through POST /captures/:id/confirm-investment, never a transaction. Pure logic; the contract is in
 * specs/planos/P21-contrato-api.md (section L6). Covered by tests/t70_capture_investment.mts.
 */
import { investTx } from './investTexts';
import { appLocale, parseTypedNumber, parseMoneyInput } from './locale';
import { moneyFieldText } from './moneyField';
import { reaisToCents } from './people';

export type InvestmentMovementType = 'INCOME' | 'BUY';

/** `suggestion.investment` of GET /captures (only on XP drafts). */
export interface CaptureInvestment {
  movementType: InvestmentMovementType;
  ticker: string;
  amount: number;
  /** YYYY-MM-DD, the day of the notification in Brasília time. */
  date: string;
  /** BUY only: the server's suggestion (amount ÷ last quote, rounded, at least 1); null without a quote. */
  quantity: number | null;
  quote: { price: number; date: string } | null;
  /** Open stock positions of this ticker in the household (empty: offer to create one). */
  positions: Array<{ id: string; accountId: string; name: string }>;
  pairedNotice: { captureId: string; amount: number; announcedDate: string } | null;
}

/** What the dialog edits. `target` is `position:<id>`, `new:<accountId>` or '' (not chosen yet). */
export interface InvestmentDraft {
  target: string;
  amountText: string;
  date: string;
  quantityText: string;
}

export type InvestmentField = 'target' | 'amount' | 'date' | 'quantity';

export interface ConfirmInvestmentBody {
  positionId?: string;
  newPosition?: { accountId: string };
  date: string;
  amount: number;
  quantity?: number;
}

interface WithSuggestion {
  suggestion?: { investment?: CaptureInvestment | null } | null;
}

export function investmentOf(item: WithSuggestion): CaptureInvestment | null {
  return item.suggestion?.investment ?? null;
}

export function isInvestmentDraft(item: WithSuggestion): boolean {
  return investmentOf(item) !== null;
}

export function investmentTitle(investment: CaptureInvestment): string {
  return investment.movementType === 'INCOME' ? investTx('invIncomeOf', { ticker: investment.ticker }) : investTx('invReinvestIn', { ticker: investment.ticker });
}

/** 7.77 -> the money mask text of the language ("7,77" / "7.77"). */
function amountToText(amount: number): string {
  return moneyFieldText(reaisToCents(amount));
}

/** The amount typed ("1.234,50" in Portuguese, "1,234.50" in English) -> reais; null when it is not a positive amount. */
export function parseMoneyAmount(text: string): number | null {
  const value = parseMoneyInput(text);
  return value !== null && value > 0 ? value : null;
}

/** A quantity or rate in the language in effect, at most `maxDecimals` places; null when it is not positive. */
export function parseDecimal(text: string, maxDecimals: number): number | null {
  const value = parseTypedNumber(text, { maxDecimals });
  return value !== null && value > 0 ? value : null;
}

export interface InvestmentAccountOption {
  id: string;
  name: string;
}

/** The only position, or a new one in the only investment account; otherwise the user chooses. */
export function defaultInvestmentDraft(investment: CaptureInvestment, accounts: InvestmentAccountOption[]): InvestmentDraft {
  let target = '';
  if (investment.positions.length === 1) target = `position:${investment.positions[0]!.id}`;
  else if (investment.positions.length === 0 && accounts.length === 1) target = `new:${accounts[0]!.id}`;
  const quantityText =
    investment.movementType === 'BUY' && investment.quantity !== null ? String(investment.quantity).replace('.', ',') : '';
  return { target, amountText: amountToText(investment.amount), date: investment.date, quantityText };
}

export function targetOptions(
  investment: CaptureInvestment,
  accounts: InvestmentAccountOption[],
): Array<{ value: string; label: string }> {
  return [
    ...investment.positions.map((position) => ({ value: `position:${position.id}`, label: investTx('invExistingPosition', { name: position.name }) })),
    ...accounts.map((account) => ({ value: `new:${account.id}`, label: investTx('invNewPositionIn', { ticker: investment.ticker, name: account.name }) })),
  ];
}

export function validateInvestmentDraft(
  draft: InvestmentDraft,
  investment: CaptureInvestment,
  today: string,
): { ok: boolean; errors: Partial<Record<InvestmentField, string>> } {
  const errors: Partial<Record<InvestmentField, string>> = {};
  if (!/^(position|new):.+/.test(draft.target)) errors.target = investTx('invChoosePosition');
  if (parseMoneyAmount(draft.amountText) === null) errors.amount = investTx('invEnterAmountTwo');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) errors.date = investTx('invEnterDate');
  else if (draft.date > today) errors.date = investTx('invDateFuture');
  if (investment.movementType === 'BUY' && parseDecimal(draft.quantityText, 6) === null) {
    errors.quantity = investTx('invEnterQuantity');
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

/** The strict body of POST /captures/:id/confirm-investment, or null while the draft is invalid. */
export function buildConfirmInvestmentBody(
  draft: InvestmentDraft,
  investment: CaptureInvestment,
  today: string,
): ConfirmInvestmentBody | null {
  if (!validateInvestmentDraft(draft, investment, today).ok) return null;
  const [kind, id] = [draft.target.slice(0, draft.target.indexOf(':')), draft.target.slice(draft.target.indexOf(':') + 1)];
  const body: ConfirmInvestmentBody =
    kind === 'position'
      ? { positionId: id, date: draft.date, amount: parseMoneyAmount(draft.amountText)! }
      : { newPosition: { accountId: id }, date: draft.date, amount: parseMoneyAmount(draft.amountText)! };
  if (investment.movementType === 'BUY') body.quantity = parseDecimal(draft.quantityText, 6)!;
  return body;
}

/** Codes that say only the kind of refusal: the screen's sentence by status says more (P49 ticket 06). */
const GENERIC_CODES: ReadonlySet<string> = new Set(['BAD_REQUEST', 'CONFLICT', 'NOT_FOUND']);

/**
 * A failed confirm, in the app's language. A refusal with its own code (CAPTURE_XP_TICKER_MISMATCH, …; P49 ticket 06)
 * shows the app's text for it; a generic one or a failure without code is decided by the status, as before. `target`
 * says whether the draft asked to create a position.
 */
export function confirmInvestmentError(error: unknown, target: 'position' | 'other'): string {
  const { status, code, specific, message } = (error ?? {}) as { status?: unknown; code?: unknown; specific?: unknown; message?: unknown };
  if (specific === true && typeof code === 'string' && !GENERIC_CODES.has(code) && typeof message === 'string' && message) return message;
  if (status === 409 && target === 'position') {
    return investTx('invOpenPositionExists');
  }
  if (status === 409) return investTx('invCaptureDone');
  if (status === 400 || status === 404) return investTx('invConfirmRefused');
  return investTx('invConfirmFailed');
}

/** "Apagada em 25/01/2027", in Brasília time; '' for a date that cannot be read. */
export function studyExpiresText(expiresAt: string): string {
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString(appLocale(), { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
  return investTx('invDeletedOn', { day: day });
}
