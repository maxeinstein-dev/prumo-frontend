import { useAppTx } from '../../utils/appTexts';
import { useCallback, useEffect, useState } from 'react';
import ConfirmModal from '../ConfirmModal';
import { BTN_SECONDARY, WARN_BOX_CLS } from '../people/ui';
import type { CheckResult, LiveUpdateState } from '../../native/liveUpdateFlow';
import { needsApkText, resetMessage, resetTitle, checkResultText } from '../../utils/liveUpdateTexts';

/** The part of the live-update flow this screen uses (native/liveUpdateFlow.ts createLiveUpdate). */
export interface LiveUpdateController {
  getState(): Promise<LiveUpdateState>;
  check(options?: { force?: boolean }): Promise<CheckResult>;
  resetToBuiltin(): Promise<void>;
}

const ROW = 'flex justify-between items-center gap-3';
const LABEL = 'text-sm font-light text-gray-500 dark:text-gray-400';
const VALUE = 'text-sm font-light text-gray-900 dark:text-white text-right';

/**
 * "Sobre o app" in Ajustes > Avançado, inside the Android app (P42): the APK version, the version and date of the screen in
 * use, "Procurar atualização", the notice of an update that needs a new APK, and "Voltar para a tela original".
 */
const LiveUpdateAbout = ({ controller }: { controller: LiveUpdateController }) => {
  const tx = useAppTx();
  const [state, setState] = useState<LiveUpdateState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [needsApk, setNeedsApk] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    let active = true;
    controller.getState().then(
      (s) => {
        if (active) {
          setState(s);
          setNeedsApk(s.needsApk);
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [controller]);

  const search = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await controller.check({ force: true });
      setNeedsApk(result.kind === 'needs-apk');
      setMessage(checkResultText(result));
    } catch {
      setMessage(checkResultText({ kind: 'error' }));
    } finally {
      setBusy(false);
    }
  }, [controller]);

  if (!state) return null;

  return (
    <div className="mt-4 space-y-2 border-t border-gray-100 dark:border-gray-800 pt-4" data-testid="live-update-about">
      {/* The release number is what the user checks against what was published; the build stamp stays out of sight. */}
      <p className="text-lg font-medium text-gray-900 dark:text-white" data-testid="app-release-version">
        {state.builtin || !state.screenRelease ? tx('appLuBuiltin') : tx('appLuVersionTitle', { version: state.screenRelease })}
      </p>
      <div className={ROW}>
        <span className={LABEL}>{tx('appLuApkVersion')}</span>
        <span className={VALUE}>{state.apkVersion}</span>
      </div>
      {state.screenDate && (
        <div className={ROW}>
          <span className={LABEL}>{tx('appLuUpdatedOn')}</span>
          <span className={VALUE}>{state.screenDate}</span>
        </div>
      )}

      {needsApk && <p className={WARN_BOX_CLS}>{needsApkText()}</p>}
      {message && (
        <p role="status" className="text-sm font-light text-gray-600 dark:text-gray-400">
          {message}
        </p>
      )}

      <div className="flex flex-wrap gap-2 pt-2">
        <button type="button" onClick={search} disabled={busy} className={`${BTN_SECONDARY} min-h-[44px]`}>
          {busy ? tx('appLuSearching') : tx('appLuSearch')}
        </button>
        {!state.builtin && (
          <button type="button" onClick={() => setConfirmReset(true)} className={`${BTN_SECONDARY} min-h-[44px]`}>
            {tx('appLuBack')}
          </button>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => controller.resetToBuiltin()}
        title={resetTitle()}
        message={resetMessage()}
        confirmText={tx('appLuConfirm')}
        cancelText={tx('appLuCancel')}
        variant="warning"
      />
    </div>
  );
};

export default LiveUpdateAbout;
