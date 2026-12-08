/**
 * What a screen with no saved copy shows while its read has not answered. Pure: tests/t104_offline_economias.mts.
 *
 * With react-query's default network mode a read started offline is PAUSED (neither data nor error), so a screen that
 * only tests `!data` shows "Carregando…" for as long as the phone is offline. This tells that apart.
 */

export type ScreenLoadState = 'data' | 'loading' | 'offline' | 'error';

export const OFFLINE_EMPTY_TITLE = 'Sem conexão';
export const OFFLINE_EMPTY_TEXT = 'Ainda não há dados guardados desta tela. Ela carrega sozinha quando a internet voltar.';

export function screenLoadState(input: { hasData: boolean; isError: boolean; fetchStatus: string; online: boolean }): ScreenLoadState {
  if (input.hasData) return 'data';
  if (input.fetchStatus === 'paused' || (input.isError && !input.online)) return 'offline';
  if (input.isError) return 'error';
  return 'loading';
}
