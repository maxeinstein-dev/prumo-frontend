/**
 * The text of a failed action on a capture (confirm, link, pay bills, dismiss, restore; P49 ticket 05). A refusal with
 * its own code shows the app's text for it ("Esta captura não está mais pendente: ela está confirmada."). The captures'
 * own refusals all have codes now (tickets 05 and 06, the bill payment included), and so do the occurrence of a
 * recurrence it pays (ticket 11); a generic code (CONFLICT, BAD_REQUEST) can still come from a step of another area that
 * a capture calls (a card invoice, until its ticket), and then the screen keeps its own sentence, as before,
 * because the generic text says less than the screen. The decisions by status (409 closes the dialog and refreshes the
 * list) stay with the screens.
 */
import { getErrorMessage } from './apiError';

const GENERIC_CODES: ReadonlySet<string> = new Set(['BAD_REQUEST', 'CONFLICT']);

export function captureFailureText(error: unknown, fallback: string): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && GENERIC_CODES.has(code)) return fallback;
  return getErrorMessage(error, fallback);
}
