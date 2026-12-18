/**
 * The text of a failed action on a recurrence (P49 ticket 11): "Já paguei", "Lançar agora", skip and its undo, link an
 * entry, the "Pagar agora" of the cash flow and the "Já paguei" of the Início. A refusal with its own code shows the
 * app's text for it ("Esta recorrência já terminou…"). A generic code (CONFLICT, BAD_REQUEST) can still come from a step
 * of another area the action calls (the edit of the entry, until its ticket), and then the screen keeps its own sentence,
 * as before: the generic text says less than the screen. The "Pagar agora" passes the sentence it picks by status
 * (payNextErrorKey), so a generic 409/400 keeps saying "já paga"/"inativa".
 */
import { getErrorMessage } from './apiError';

const GENERIC_CODES: ReadonlySet<string> = new Set(['BAD_REQUEST', 'CONFLICT']);

export function recurringFailureText(error: unknown, fallback: string): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && GENERIC_CODES.has(code)) return fallback;
  return getErrorMessage(error, fallback);
}
