import { Link, useLocation } from 'react-router-dom';
import { ClipboardCheck, LucideIcon, Scissors, Settings, Users } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { TAB_ICONS, screenLabel } from './mobile/MobileShell';
import { desktopNav } from '../utils/desktopShell';
import type { ScreenId } from '../utils/mobileShell';
import { shellTx } from '../utils/shellTexts';

/** The icons of the Mais items of the side menu; the tabs share the phone's icons (TAB_ICONS). */
const MORE_ICONS: Partial<Record<ScreenId, LucideIcon>> = {
  spending: Scissors,
  monthClose: ClipboardCheck,
  people: Users,
  settings: Settings,
};

interface DesktopNavProps {
  /** Captures waiting for a decision: the Extrato badge. */
  pendingCaptures: number;
  collapsed: boolean;
  onNavigate: () => void;
}

/**
 * The side menu of the desktop layout (P27 L9): the five destinations and the "Mais" with its four items, drawn from the
 * same lists as the phone's tab bar and "Mais" sheet (utils/desktopShell reads utils/mobileShell). This component
 * lists no route of its own.
 */
export const DesktopNav = ({ pendingCaptures, collapsed, onNavigate }: DesktopNavProps) => {
  const { t } = useI18n();
  const sx = shellTx(t);
  const { pathname } = useLocation();
  const nav = desktopNav(pathname, pendingCaptures);

  const itemClass = (active: boolean) => `
    relative flex items-center text-sm font-light tracking-tight rounded-lg transition-opacity
    ${collapsed ? 'justify-center px-2 py-3' : 'px-4 py-3'}
    ${
      active
        ? 'text-primary-600 dark:text-primary-400 border-l border-primary-600 dark:border-primary-400'
        : 'text-gray-600 dark:text-gray-400 hover:opacity-70'
    }
  `;
  const iconClass = (active: boolean) => `h-5 w-5 ${collapsed ? '' : 'mr-3'} ${active ? 'text-primary-600' : 'text-gray-400'}`;

  return (
    <>
      <ul className="space-y-1" data-testid="desktop-tabs">
        {nav.tabs.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          return (
            <li key={tab.id}>
              <Link
                to={tab.path}
                onClick={onNavigate}
                aria-current={tab.active ? 'page' : undefined}
                className={itemClass(tab.active)}
                title={collapsed ? sx(tab.labelKey) : undefined}
              >
                <Icon className={iconClass(tab.active)} aria-hidden="true" />
                {!collapsed && sx(tab.labelKey)}
                {tab.badge && (
                  <span
                    aria-label={sx('shellBadgeAria', { count: tab.badge })}
                    className={
                      collapsed
                        ? 'absolute top-1 right-1 min-w-[1.25rem] h-5 px-1 rounded-full bg-primary-600 text-white text-[11px] leading-5 text-center'
                        : 'ml-auto min-w-[1.5rem] h-5 px-1.5 rounded-full bg-primary-600 text-white text-xs leading-5 text-center'
                    }
                  >
                    {tab.badge}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      <div className={`mt-4 border-t border-gray-100 dark:border-gray-800 pt-3 ${collapsed ? '' : 'px-1'}`} role="group" aria-label={sx('shellMore')} data-testid="desktop-more">
        {!collapsed && <p className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-gray-400 dark:text-gray-500">{sx('shellMore')}</p>}
        <ul className="space-y-1">
          {nav.more.map((item) => {
            const Icon = MORE_ICONS[item.screen] ?? Settings;
            const label = item.labelKey ? sx(item.labelKey) : screenLabel(t, item.screen);
            return (
              <li key={item.screen}>
                <Link
                  to={item.path}
                  onClick={onNavigate}
                  aria-current={item.active ? 'page' : undefined}
                  className={itemClass(item.active)}
                  title={collapsed ? label : undefined}
                >
                  <Icon className={iconClass(item.active)} aria-hidden="true" />
                  {!collapsed && label}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
};

export default DesktopNav;
