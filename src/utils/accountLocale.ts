/**
 * The language and the account (specs/estudo-ingles.md, phase 5): with a login, the choice made in the selector is
 * also kept in the account's `locale`, where the API reads it to write notifications and warnings; on sign-in the
 * account's language applies when this device has not chosen yet. The demo never reads nor writes the account: its
 * invented account is in Portuguese and must not undo the browser's language. Pure (tests/t130_idioma_conta.mts).
 */
import { isAppLocale, type AppLocale } from './locale';

/** On sign-in: the account's language when the device has no choice of its own, else null (nothing to change). */
export function accountLocaleToApply(input: { saved: string | null; account: unknown; demo: boolean }): AppLocale | null {
  if (input.demo || isAppLocale(input.saved)) return null;
  return isAppLocale(input.account) ? input.account : null;
}

/**
 * After a choice in the selector: keep it in the account (signed in, outside the demo, when it differs), then fetch
 * the data again. The save comes first, so the texts the API writes already come in the new language; a failed save
 * (offline) does not stop the change on this device.
 */
export async function persistLocaleChoice(input: {
  next: AppLocale;
  signedIn: boolean;
  demo: boolean;
  account: unknown;
  save: (locale: AppLocale) => Promise<unknown>;
  refresh: () => Promise<unknown>;
}): Promise<void> {
  if (input.signedIn && !input.demo && input.account !== input.next) {
    try {
      await input.save(input.next);
    } catch {
      // Offline or the API refused: the device keeps the choice and the next choice tries again.
    }
  }
  await input.refresh();
}
