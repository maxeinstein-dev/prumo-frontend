import type { CaptureBacklog } from './homeMobile';

/** The part of the native CaptureReader this bridge uses; an older APK does not have it. */
export interface BacklogPlugin {
  syncBacklog?: (options: { pending: number; overLimit: boolean }) => Promise<void>;
}

/**
 * P50 10: hands the backlog of the Caixa (GET /captures/count) to the phone, which warns when it piled up (at most once a
 * day) and takes the warning away below the limit (CaptureBacklog.kt). Nothing without the plugin (browser) or without a
 * backlog (older server); an older APK that does not know the method is not an error on the screen. Covered by
 * tests/t225_aviso_caixa_no_celular.mts.
 */
export async function syncBacklogToPhone(plugin: BacklogPlugin | null | undefined, backlog: CaptureBacklog | null | undefined): Promise<void> {
  if (!plugin || !backlog || typeof plugin.syncBacklog !== 'function') return;
  try {
    await plugin.syncBacklog({ pending: backlog.pending, overLimit: backlog.overLimit });
  } catch {
    /* older APK or a refusal: the line on the screen still warns */
  }
}
