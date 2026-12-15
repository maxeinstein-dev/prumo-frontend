import { useI18n } from '../../context/I18nContext';
import { captureText } from '../../utils/captureTexts';
import { captureLocationLine } from '../../utils/captureLocation';

/**
 * P46: where the phone was when the bank notice arrived. "Perto de: rua, bairro" when the phone resolved the address,
 * "Ver no mapa" without it; both open the map at the point. "±N m" next to it when the accuracy is worse than 100 m. The
 * same line in the detail of the capture and in the detail of the entry it became; nothing is drawn without a location.
 */
export default function CaptureMapLink({ location }: { location: unknown }) {
  const { t } = useI18n();
  const line = captureLocationLine(location);
  if (!line) return null;
  const label = line.address ? captureText(t, 'captureFormNear').replace('{address}', line.address) : captureText(t, 'captureFormMap');
  return (
    <p className="text-sm font-light">
      <a href={line.url} target="_blank" rel="noopener noreferrer" className="text-primary-600 dark:text-primary-400 underline underline-offset-2">
        {label}
      </a>
      {line.accuracyMeters !== null && (
        <span className="ml-2 text-gray-500 dark:text-gray-400">
          {captureText(t, 'captureFormAccuracy').replace('{meters}', String(line.accuracyMeters))}
        </span>
      )}
    </p>
  );
}
