import type { CheckResult } from '../native/liveUpdateFlow';

/** Texts of the over-the-air update (Ajustes > Avançado > Sobre o app, and the notice after a switch). */

export const SCREEN_UPDATED_NOTICE = 'Tela atualizada';
/** How long the notice stays up: longer than the 3 s default, for someone who just opened the app. */
export const SCREEN_UPDATED_NOTICE_MS = 4500;
export const NEEDS_APK_TEXT = 'Há uma atualização que precisa de um APK novo.';

export const RESET_TITLE = 'Voltar para a tela original?';
export const RESET_MESSAGE =
  'O app volta para a tela que veio no APK e esquece a que foi baixada. Seus dados não mudam. Uma tela nova pode ser baixada de novo mais tarde.';

/** What the user reads after "Procurar atualização"; null where the notice of its own says it (needs-apk). */
export function checkResultText(result: CheckResult): string | null {
  switch (result.kind) {
    case 'up-to-date':
      return 'Você já está com a tela mais recente.';
    case 'downloaded':
      return 'Atualização baixada. Ela vale quando você sair do app e abrir o app de novo.';
    case 'disabled':
      return 'As atualizações estão pausadas no momento.';
    case 'reset':
      return 'Voltando para a tela original.';
    case 'offline':
      return 'Sem conexão. Tente de novo quando houver internet.';
    case 'needs-apk':
      return null;
    case 'throttled':
      return 'Já procurei há pouco. Tente de novo em alguns minutos.';
    default:
      return 'Não deu para procurar agora. Tente de novo mais tarde.';
  }
}
