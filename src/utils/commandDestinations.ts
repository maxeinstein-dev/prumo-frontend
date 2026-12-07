/**
 * The destinations of the Ctrl+K menu (P32 L1): the same five tabs and four Mais items as the phone and the desktop
 * menu, in their order, so the command menu never lists a screen the shell does not have. No React: tested by
 * tests/t88_enxugamento_l1.mts.
 */
import { MORE_ITEMS, SHELL_TABS } from './mobileShell';

export interface CommandDestination {
  label: string;
  path: string;
}

export function commandDestinations(): CommandDestination[] {
  return [
    ...SHELL_TABS.map((tab) => ({ label: tab.label, path: tab.path })),
    ...MORE_ITEMS.map((item) => ({ label: item.label ?? '', path: item.path })),
  ];
}
