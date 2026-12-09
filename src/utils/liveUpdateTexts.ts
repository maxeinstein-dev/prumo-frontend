import { appTx } from './appTexts';
import type { CheckResult } from '../native/liveUpdateFlow';

/** Texts of the over-the-air update (Ajustes > Avançado > Sobre o app, and the notice after a switch). */

export const screenUpdatedNotice = (): string => appTx('appLuUpdated');
/** How long the notice stays up: longer than the 3 s default, for someone who just opened the app. */
export const SCREEN_UPDATED_NOTICE_MS = 4500;
export const needsApkText = (): string => appTx('appLuNeedsApk');

export const resetTitle = (): string => appTx('appLuResetTitle');
export const resetMessage = (): string => appTx('appLuResetMessage');

/** What the user reads after "Procurar atualização"; null where the notice of its own says it (needs-apk). */
export function checkResultText(result: CheckResult): string | null {
  switch (result.kind) {
    case 'up-to-date':
      return appTx('appLuUpToDate');
    case 'downloaded':
      return appTx('appLuDownloaded');
    case 'disabled':
      return appTx('appLuDisabled');
    case 'reset':
      return appTx('appLuReset');
    case 'offline':
      return appTx('appLuOffline');
    case 'needs-apk':
      return null;
    case 'throttled':
      return appTx('appLuThrottled');
    default:
      return appTx('appLuError');
  }
}
