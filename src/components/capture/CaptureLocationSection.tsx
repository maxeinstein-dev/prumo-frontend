import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { useToastContext } from '../../context/ToastContext';
import { CaptureReader } from '../../native/captureReader';
import type { CaptureTextKey } from '../../utils/captureTexts';
import {
  LOCATION_STATE_TEXT,
  requestLocationPermission,
  setLocationEnabled,
  showSettingsHintAfterAsking,
  type CaptureLocationState,
} from '../../utils/captureLocationPermission';
import { BTN_SECONDARY_SM, MUTED_CLS } from '../people/ui';

const ROW_CLS = 'flex items-start justify-between gap-3 py-2 text-sm';
const LABEL_CLS = 'font-light text-gray-500 dark:text-gray-400';
const VALUE_CLS = 'font-light text-gray-900 dark:text-white text-right';

/**
 * P46 #05: the location of the captures in Ajustes › Leitor de notificações: the state, the switch (on by default, kept
 * on this phone) and, without the permission, a button that asks for it. The app never opens a system screen by itself:
 * when the Android does not ask (refused before), a hint and a button to the app info appear.
 */
const CaptureLocationSection = ({ location, tx, onChange }: { location: CaptureLocationState; tx: (key: CaptureTextKey) => string; onChange: () => Promise<void> }) => {
  const { error: showError } = useToastContext();
  const [settingsHint, setSettingsHint] = useState(false);

  const handleSwitch = async (enabled: boolean) => {
    if (!(await setLocationEnabled(CaptureReader, enabled))) showError(tx('captureLocationSwitchFailed'));
    await onChange();
  };

  const handleAllow = async () => {
    setSettingsHint(showSettingsHintAfterAsking(await requestLocationPermission(CaptureReader)));
    await onChange();
  };

  const openAppInfo = () => {
    void CaptureReader.openAppDetailsSettings().catch(() => showError(tx('captureOpenFailed')));
  };

  return (
    <div className="py-3">
      <div className={ROW_CLS}>
        <span className={`${LABEL_CLS} inline-flex items-center`}>
          <MapPin className="h-4 w-4 mr-1" aria-hidden="true" />
          {tx('captureLocationTitle')}
        </span>
        <span className={VALUE_CLS}>{tx(LOCATION_STATE_TEXT[location.state])}</span>
      </div>
      <p className={`text-xs font-light mb-2 ${MUTED_CLS}`}>{tx('captureLocationHint')}</p>
      <label className="flex items-center gap-2 text-sm font-light text-gray-900 dark:text-white mb-2">
        <input type="checkbox" role="switch" className="h-4 w-4" checked={location.enabled} onChange={(event) => void handleSwitch(event.target.checked)} />
        {tx('captureLocationSwitch')}
      </label>
      {location.state === 'no-permission' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN_SECONDARY_SM} onClick={() => void handleAllow()}>
            {tx('captureLocationAllow')}
          </button>
          {settingsHint && (
            <button type="button" className={BTN_SECONDARY_SM} onClick={openAppInfo}>
              {tx('captureAppInfoOpen')}
            </button>
          )}
        </div>
      )}
      {location.state === 'no-permission' && settingsHint && <p className={`text-xs font-light mt-2 ${MUTED_CLS}`}>{tx('captureLocationSettingsHint')}</p>}
    </div>
  );
};

export default CaptureLocationSection;
