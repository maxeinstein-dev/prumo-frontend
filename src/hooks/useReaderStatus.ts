import { useEffect, useState } from 'react';
import { CaptureReader, isNativeApp } from '../native/captureReader';
import { evaluateHealth, overallStatus, readDiagnostics, type HealthStatus } from '../utils/captureDevice';

/**
 * Health of the notification reader, read once when the screen opens (Ajustes uses it for the dot of "Conexões").
 * Null in the browser (there is no reader) and while the phone has not answered.
 */
export function useReaderStatus(): HealthStatus | null {
  const [status, setStatus] = useState<HealthStatus | null>(null);
  useEffect(() => {
    if (!isNativeApp()) return undefined;
    let alive = true;
    void readDiagnostics(CaptureReader)
      .then((snapshot) => {
        if (alive) setStatus(overallStatus(evaluateHealth(snapshot)));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return status;
}
