import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getLiveUpdate } from '../native/liveUpdate';
import { useToastContext } from '../context/ToastContext';
import { onApiAnswer } from '../utils/apiAnswer';
import { createReadyGate } from '../utils/liveUpdate';
import { SCREEN_UPDATED_NOTICE } from '../utils/liveUpdateTexts';

/**
 * Over-the-air update, inside the Android app only (P42): applies a package left pending, checks the site on opening and
 * when the app comes back from the background, shows "Tela atualizada" once after a switch, and tells the plugin the new
 * screen is healthy (notifyAppReady) once the shell has mounted and the first API query has settled. In the browser
 * getLiveUpdate() is null and this does nothing.
 */
export function useLiveUpdate(): void {
  const queryClient = useQueryClient();
  const { info } = useToastContext();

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
    void liveUpdate.start().then(() => {
      if (active && liveUpdate.takeAnnouncement()) info(SCREEN_UPDATED_NOTICE);
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') void liveUpdate.check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      stopCache();
      stopApi();
      document.removeEventListener('visibilitychange', onVisible);
    };
    // The toast function is stable for the lifetime of the app; the effect must run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient]);
}
