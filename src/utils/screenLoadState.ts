/**
 * What a screen with no saved copy shows while its read has not answered. Pure: tests/t104_offline_economias.mts.
 *
 * With react-query's default network mode a read started offline is PAUSED (neither data nor error), so a screen that
 * only tests `!data` shows "Carregando…" for as long as the phone is offline. This tells that apart.
 */

export type ScreenLoadState = 'data' | 'loading' | 'offline' | 'error';

export const OFFLINE_EMPTY_TITLE = 'Sem conexão';
export const OFFLINE_EMPTY_TEXT = 'Ainda não há dados guardados desta tela. Ela carrega sozinha quando a internet voltar.';

/**
 * `unreachable`: the read has failed for lack of any answer (utils/api.ts NetworkError) and is retrying. A page opened
 * offline starts with react-query believing it is online, so the read is not paused: it fails, retries (for up to 90 s
 * while the saved copy is on screen, utils/offlineCache.ts) and would sit on "Carregando…" all that time.
 */
export function screenLoadState(input: { hasData: boolean; isError: boolean; fetchStatus: string; online: boolean; unreachable?: boolean }): ScreenLoadState {
  if (input.hasData) return 'data';
  if (input.unreachable || input.fetchStatus === 'paused' || (input.isError && !input.online)) return 'offline';
  if (input.isError) return 'error';
  return 'loading';
}
