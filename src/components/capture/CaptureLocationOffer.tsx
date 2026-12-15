import { useCallback, useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { CaptureReader, isNativeApp } from '../../native/captureReader';
import { captureText, type CaptureTextKey } from '../../utils/captureTexts';
import { markOfferAnswered, offerAnswered, offerSettledBy, readLocationState, requestLocationPermission, shouldOfferLocation } from '../../utils/captureLocationPermission';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, MUTED_CLS } from '../people/ui';

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/**
 * P46 #05: once, on a phone with the notification reader on and without the location permission, explains why Prumo
 * wants the location and leads to the request of the Android (in two steps). "Agora não" never comes back; Ajustes ›
 * Leitor de notificações keeps the switch and a button to allow later. Renders nothing outside the app or in an older APK.
 */
const CaptureLocationOffer = () => {
  if (!isNativeApp()) return null;
  return <CaptureLocationOfferDialog />;
};

const CaptureLocationOfferDialog = () => {
  const { t } = useI18n();
  const tx = useCallback((key: CaptureTextKey) => captureText(t, key), [t]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (offerAnswered(storage())) return;
      const [state, access] = await Promise.all([
        readLocationState(CaptureReader),
        CaptureReader.getNotificationAccessState().then((a) => a.enabled === true, () => null),
      ]);
      // Already on: the notice is never needed on this phone, not even after the permission is taken away later
      if (offerSettledBy(state)) markOfferAnswered(storage());
      if (alive && shouldOfferLocation({ state, accessEnabled: access, answered: offerAnswered(storage()) })) setOpen(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const close = () => {
    markOfferAnswered(storage());
    setOpen(false);
  };

  const allow = async () => {
    setBusy(true);
    markOfferAnswered(storage());
    // A refusal at any step leaves "Sem permissão" in Ajustes; nothing asks again by itself.
    await requestLocationPermission(CaptureReader);
    setBusy(false);
    setOpen(false);
  };

  return (
    <DialogShell open={open} onClose={close} canClose={!busy} titleId="capture-location-offer-title" title={tx('captureLocationOfferTitle')} icon={<MapPin className="h-5 w-5" aria-hidden="true" />} widthClass="max-w-md">
      <p className={`text-sm font-light mb-4 ${MUTED_CLS}`}>{tx('captureLocationOfferBody')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={BTN_SECONDARY} onClick={close} disabled={busy}>
          {tx('captureLocationOfferLater')}
        </button>
        <button type="button" className={BTN_PRIMARY} onClick={() => void allow()} disabled={busy}>
          {tx('captureLocationOfferAllow')}
        </button>
      </div>
    </DialogShell>
  );
};

export default CaptureLocationOffer;
