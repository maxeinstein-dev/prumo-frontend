import { useI18n } from '../context/I18nContext';
import { SUPPORTED_LOCALES, type AppLocale } from '../utils/locale';

const SHORT: Record<AppLocale, string> = { 'pt-BR': 'PT', 'en-US': 'EN' };

/** PT | EN. The choice is saved on the device (I18nContext) and wins over the browser language. */
export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  const names: Record<AppLocale, string> = { 'pt-BR': t.languagePortuguese, 'en-US': t.languageEnglish };
  return (
    <div role="group" aria-label={t.languageLabel} className={`inline-flex rounded-lg border border-rc-line p-0.5 text-xs ${className}`}>
      {SUPPORTED_LOCALES.map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            lang={code}
            aria-pressed={active}
            aria-label={names[code]}
            onClick={() => setLocale(code)}
            className={`min-h-[32px] min-w-[36px] rounded-md px-2 font-semibold ${active ? 'bg-rc-accent text-rc-onAccent' : 'text-rc-ink2 hover:bg-rc-card2'}`}
          >
            {SHORT[code]}
          </button>
        );
      })}
    </div>
  );
}
