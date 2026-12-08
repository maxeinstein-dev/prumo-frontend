/**
 * Messages the user sees (toast) when a request does not get an answer or the server answers with an error and no
 * message of its own. The hosted backend sleeps and can take up to a minute to wake, so the timeout text says so.
 * No React, so tests/t63_network_messages.mts runs it under tsx (NETWORK_MESSAGES_MODULE points it at a mutated copy).
 * The texts are in utils/shellTexts.ts; outside React the language comes from appLocale().
 */
import enUS from '../i18n/en-US.json';
import { appLocale } from './locale';
import { SHELL_TEXTS_PT, shellText, type ShellTextKey, type ShellTextVars } from './shellTexts';

export const NETWORK_TIMEOUT_MESSAGE: string = SHELL_TEXTS_PT.networkTimeout;
export const NETWORK_UNREACHABLE_MESSAGE: string = SHELL_TEXTS_PT.networkUnreachable;
export const NETWORK_NO_RESPONSE_MESSAGE: string = SHELL_TEXTS_PT.networkNoResponse;

/** A shell text in the language in effect now (no React here: English comes from the en-US file, else Portuguese). */
function networkText(key: ShellTextKey, vars?: ShellTextVars): string {
  return shellText(appLocale() === 'en-US' ? enUS : null, key, vars);
}

/** The text for a request that got no response, from the axios error code and message. */
export function networkErrorMessage(error: { code?: string; message?: string }): string {
  const isTimeout = error.code === 'ECONNABORTED' || !!error.message?.includes('timeout');
  if (isTimeout) return networkText('networkTimeout');
  const isConnectionError =
    error.code === 'ERR_NETWORK' || error.code === 'ECONNREFUSED' || !!error.message?.includes('Network Error');
  return networkText(isConnectionError ? 'networkUnreachable' : 'networkNoResponse');
}

/** The text for an error status the server answered without a message of its own. */
export function httpErrorMessage(status: number): string {
  return networkText(status >= 500 ? 'networkServerError' : 'networkActionError', { status });
}
