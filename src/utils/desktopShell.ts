/**
 * Pure logic of the desktop shell (768 px and up, P27 L9, specs/redesign-enxuto.md sections 2 to 5). The desktop menu has
 * the same structure as the phone's: it reads the one list of tabs and "Mais" items and the one set of rules for the
 * open item (utils/mobileShell.ts). Nothing here lists a route; no React, so tests/t85_desktop_shell.mts runs it under tsx
 * (DESKTOP_SHELL_MODULE points it at a mutated copy).
 */
import {
  MORE_ITEMS,
  MONTH_SELECTOR_SCREENS,
  SHELL_TABS,
  extratoBadgeText,
  moreItemForPath,
  tabForPath,
  type MoreItem,
  type ScreenId,
  type ShellTab,
} from './mobileShell';
import { SHELL_TEXTS_PT, type ShellTextKey } from './shellTexts';

export interface DesktopTab extends ShellTab {
  active: boolean;
  /** Short text on the item (the captures waiting for a decision); empty: no badge. */
  badge: string;
  /** The accessible name of the badge: singular for 1 (P50 13). */
  badgeAriaKey: Extract<ShellTextKey, 'shellBadgeAria' | 'shellBadgeAriaOne'>;
}

export interface DesktopMoreItem extends MoreItem {
  active: boolean;
}

export interface DesktopNav {
  tabs: DesktopTab[];
  more: DesktopMoreItem[];
}

/** The menu for a route: the five destinations and the Mais, with the open one marked (children mark their parent). */
export function desktopNav(pathname: string, pendingCaptures: number): DesktopNav {
  const activeTab = tabForPath(pathname);
  const activeMore = moreItemForPath(pathname);
  return {
    tabs: SHELL_TABS.map((tab) => ({
      ...tab,
      active: activeTab === tab.id,
      badge: tab.id === 'transactions' ? extratoBadgeText(pendingCaptures) : '',
      badgeAriaKey: Math.floor(pendingCaptures) === 1 ? 'shellBadgeAriaOne' : 'shellBadgeAria',
    })),
    more: MORE_ITEMS.map((item) => ({ ...item, active: activeMore?.screen === item.screen })),
  };
}

/**
 * The screens of the phone's month rule that read the selected month on desktop too. Extrato and Cartões are in the rule
 * but their desktop screens keep their own period controls, so a selector in the header would be a control that does
 * nothing there: they join this set when their desktop screens read the selected month.
 */
export const DESKTOP_MONTH_SELECTOR_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>(
  // P47 #22: Cartões is one screen at every width and reads the month of the header on the computer too
  [...MONTH_SELECTOR_SCREENS].filter((screen) => screen === 'home' || screen === 'spending' || screen === 'creditCards' || screen === 'transactions' || screen === 'people'),
);

export function desktopUsesMonthSelector(screen: ScreenId | null): boolean {
  return screen !== null && DESKTOP_MONTH_SELECTOR_SCREENS.has(screen);
}

/** The way to the import on the desktop Cartões: the same words as the phone's "Opções do cartão". */
export const DESKTOP_CARD_IMPORT_LABEL = SHELL_TEXTS_PT.shellCardImport;

/** Where the avatar leads: the Ajustes item of the Mais, where the invites are (the phone's avatar opens the Mais). */
export const AVATAR_PATH: string = MORE_ITEMS.find((item) => item.screen === 'settings')?.path ?? SHELL_TABS[0].path;
