import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getLiveUpdate } from '../native/liveUpdate';
import { useToastContext } from '../context/ToastContext';
import { onApiAnswer } from '../utils/apiAnswer';
import { announceWhenVisible, createReadyGate } from '../utils/liveUpdate';
import { SCREEN_UPDATED_NOTICE, SCREEN_UPDATED_NOTICE_MS } from '../utils/liveUpdateTexts';

/**
 * Over-the-air update, inside the Android app only (P42): applies a package left pending, checks the site on opening and
 * when the app comes back from the background, shows "Tela atualizada" once after a switch (only with the screen visible), and tells the plugin the new
 * screen is healthy (notifyAppReady) once the shell has mounted and the first API query has settled. In the browser
 * getLiveUpdate() is null and this does nothing.
 */
export function useLiveUpdate(): void {
  const queryClient = useQueryClient();
  const { showToast } = useToastContext();

  useEffect(() => {
    const liveUpdate = getLiveUpdate();
    if (!liveUpdate) return;
    let active = true;
    const gate = createReadyGate({ onReady: () => void liveUpdate.markReady() });
    // This effect runs after the shell rendered: the shell is mounted.
    gate.shellMounted();
    const stopCache = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && (event.action.type === 'success' || event.action.type === 'error')) gate.querySettled();
    });
    const stopApi = onApiAnswer(() => gate.querySettled());
    let stopAnnounce: (() => void) | null = null;
    void liveUpdate.start().then(() => {
      if (!active) return;
      stopAnnounce = announceWhenVisible({
        isVisible: () => document.visibilityState === 'visible',
        onVisibilityChange: (fn) => {
          document.addEventListener('visibilitychange', fn);
          return () => document.removeEventListener('visibilitychange', fn);
        },
        take: () => liveUpdate.takeAnnouncement(),
        show: () => showToast(SCREEN_UPDATED_NOTICE, 'info', SCREEN_UPDATED_NOTICE_MS),
      });
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') void liveUpdate.check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      stopAnnounce?.();
      stopCache();
      stopApi();
      document.removeEventListener('visibilitychange', onVisible);
    };
    // The toast function is stable for the lifetime of the app; the effect must run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient]);
}
