import { useI18n } from '../context/I18nContext';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { isDemoActive } from './boot';
import { leaveDemo } from './demoMode';

/** The strip on top of every screen of the demo: invented data, nothing is saved, the language and the way out. */
export function DemoNotice() {
  const { t } = useI18n();
  if (!isDemoActive()) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-2 border-b border-rc-line bg-blue-50 px-4 py-1.5 text-xs text-blue-900 dark:bg-blue-950/40 dark:text-blue-200"
    >
      <span>{t.demoNoticeText}</span>
      <div className="flex shrink-0 items-center gap-1">
        <LanguageSwitcher />
        <button
          type="button"
          onClick={() => leaveDemo(window)}
          className="min-h-[32px] rounded-md px-2 font-medium underline underline-offset-2 hover:no-underline"
        >
          {t.demoNoticeLeave}
        </button>
      </div>
    </div>
  );
}
