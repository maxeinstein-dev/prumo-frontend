import { useI18n } from '../../context/I18nContext';
import { captureText } from '../../utils/captureTexts';
import { captureMapUrl } from '../../utils/captureLocation';

/**
 * P46: "Ver no mapa" for where the phone was when the bank notice arrived. The same line in the detail of the capture and
 * in the detail of the entry it became; nothing is drawn when there is no location.
 */
export default function CaptureMapLink({ location }: { location: unknown }) {
  const { t } = useI18n();
  const mapUrl = captureMapUrl(location);
  if (!mapUrl) return null;
  return (
    <p className="text-sm font-light">
      <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="text-primary-600 dark:text-primary-400 underline underline-offset-2">
        {captureText(t, 'captureFormMap')}
      </a>
    </p>
  );
}
