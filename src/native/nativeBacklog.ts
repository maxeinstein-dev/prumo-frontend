import { useEffect } from 'react';
import { useCaptureBacklog } from '../hooks/api/useCaptures';
import { syncBacklogToPhone } from '../utils/nativeBacklog';
import { CaptureReader, isNativeApp } from './captureReader';

/**
 * P50 10: inside the Android app, every fresh read of the backlog (on open, on focus, every minute) goes to the phone,
 * which warns at most once a day and takes the warning away below the limit. In the browser the query does not even run
 * from here (the screens that show the line read it on their own).
 */
export function useNativeBacklogSync(householdId: string | undefined): void {
  const native = isNativeApp();
  const { data: backlog, dataUpdatedAt } = useCaptureBacklog(native ? householdId : undefined);
  useEffect(() => {
    if (!native || !backlog) return;
    void syncBacklogToPhone(CaptureReader, backlog);
  }, [native, backlog, dataUpdatedAt]);
}
