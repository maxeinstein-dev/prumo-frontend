import { appLocale } from './locale';
import { SHELL_MONTHS_PT, SHELL_TEXTS_PT, shellTextPt, type ShellTextKey, type ShellTx } from './shellTexts';
/**
 * Pure logic of the mobile shell (below 768 px): which tab and which "Mais" item a route belongs to, the screen
 * id of the header title, and the month arithmetic of the header's month selector. No React and no imports, so
 * tools/fe-tests/t33_mobile_shell.mts runs it under tsx (MOBILE_SHELL_MODULE points it at a mutated copy).
 */

/** Every screen the shell can show. The React side turns an id into a label. */
export type ScreenId =
  | 'home'
  | 'transactions'
  | 'captures'
  | 'accounts'
  | 'cashFlow'
  | 'income'
  | 'creditCards'
  | 'people'
  | 'recurring'
  | 'goals'
  | 'settings'
  | 'monthClose'
  | 'savings'
  | 'netWorth'
  | 'investments'
  | 'spending';

export type TabId = 'home' | 'cashFlow' | 'creditCards' | 'transactions' | 'savings';

export interface ShellTab {
  id: TabId;
  path: string;
  label: string;
  /** Key of the label in utils/shellTexts.ts (the screens translate through it). */
  labelKey: ShellTextKey;
}

/**
 * The five tabs, in order (P27 L4, specs/redesign-enxuto.md section 4). "Economias" opens the goals page until its own
 * screen exists (P27 L5); "Casa" left the tabs and Pessoas lives in the Mais.
 */
export const SHELL_TABS: readonly ShellTab[] = [
  { id: 'home', path: '/app', label: SHELL_TEXTS_PT.shellTabHome, labelKey: 'shellTabHome' },
  { id: 'cashFlow', path: '/app/cash-flow', label: SHELL_TEXTS_PT.shellTabCashFlow, labelKey: 'shellTabCashFlow' },
  { id: 'creditCards', path: '/app/credit-cards', label: SHELL_TEXTS_PT.shellTabCreditCards, labelKey: 'shellTabCreditCards' },
  { id: 'transactions', path: '/app/transactions', label: SHELL_TEXTS_PT.shellTabTransactions, labelKey: 'shellTabTransactions' },
  { id: 'savings', path: '/app/savings', label: SHELL_TEXTS_PT.shellTabSavings, labelKey: 'shellTabSavings' },
];

export interface MoreItem {
  /** The screen the item opens. */
  screen: ScreenId;
  path: string;
  /** The item's own name in the Mais, when it is not the screen's (Gastos opens the review until its own screen). */
  label?: string;
  /** Key of the label in utils/shellTexts.ts. */
  labelKey?: ShellTextKey;
}

/** The "Mais" sheet (P27 L4): at most four items; Gastos has its own screen since P27 L6. */
export const MORE_ITEMS: readonly MoreItem[] = [
  { screen: 'spending', path: '/app/spending', label: SHELL_TEXTS_PT.shellMoreSpending, labelKey: 'shellMoreSpending' },
  { screen: 'monthClose', path: '/app/month-close', label: SHELL_TEXTS_PT.shellMoreMonthClose, labelKey: 'shellMoreMonthClose' },
  { screen: 'people', path: '/app/people', label: SHELL_TEXTS_PT.shellMorePeople, labelKey: 'shellMorePeople' },
  { screen: 'settings', path: '/app/settings', label: SHELL_TEXTS_PT.shellMoreSettings, labelKey: 'shellMoreSettings' },
];

/**
 * The screens the redesign has not absorbed yet, in a second, smaller group of the Mais. Empty since P27 L7: accounts,
 * recurring and captures live in Ajustes (SETTINGS_SCREENS), income left in L5 (Economias tab), budgets and reports in
 * L6 (Gastos). The group is drawn only when it has items, so a screen that waits here again shows it again.
 */
export const MORE_OTHER_ITEMS: readonly MoreItem[] = [];

/** Routes and the screen they show. Prefixes are matched longest first, so /app/income/... is the income screen. */
const ROUTE_SCREENS: readonly { prefix: string; screen: ScreenId }[] = [
  { prefix: '/app/transactions', screen: 'transactions' },
  { prefix: '/app/captures', screen: 'captures' },
  { prefix: '/app/recurring', screen: 'recurring' },
  { prefix: '/app/accounts', screen: 'accounts' },
  { prefix: '/app/cash-flow', screen: 'cashFlow' },
  { prefix: '/app/income', screen: 'income' },
  { prefix: '/app/credit-cards', screen: 'creditCards' },
  { prefix: '/app/people', screen: 'people' },
  { prefix: '/app/goals', screen: 'goals' },
  { prefix: '/app/settings', screen: 'settings' },
  { prefix: '/app/month-close', screen: 'monthClose' },
  { prefix: '/app/savings', screen: 'savings' },
  { prefix: '/app/net-worth', screen: 'netWorth' },
  { prefix: '/app/investments', screen: 'investments' },
  { prefix: '/app/spending', screen: 'spending' },
];

function startsWithPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + '/');
}

/** The screen of a route, or null when the route is not one of the app's screens. `/app` itself is home. */
export function screenForPath(pathname: string): ScreenId | null {
  if (pathname === '/app' || pathname === '/app/') return 'home';
  const hit = ROUTE_SCREENS.find((r) => startsWithPath(pathname, r.prefix));
  return hit ? hit.screen : null;
}

/** The tab that is active for a route, or null when no tab is (the "Mais" routes). */
export function tabForPath(pathname: string): TabId | null {
  const screen = screenForPath(pathname);
  if (screen === 'home') return 'home';
  if (screen === 'cashFlow') return 'cashFlow';
  if (screen === 'creditCards') return 'creditCards';
  if (screen === 'transactions') return 'transactions';
  // P27 L5: the Economias tab holds its own screen and the ones its lines open.
  if (screen === 'savings' || screen === 'goals' || screen === 'netWorth' || screen === 'investments' || screen === 'income') return 'savings';
  return null;
}

/**
 * The screens that belong to the Gastos item of the Mais (P27 L6): only Gastos itself is left (the review, the reports
 * and the budgets screens became blocks and dialogs of it), and the shell shows it as the open item.
 */
const SPENDING_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>(['spending']);

/**
 * The screens that belong to the Ajustes item of the Mais (P27 L7): accounts, recurring and captures keep their routes
 * (nothing is deleted) and each Ajustes entry opens them; the shell shows Ajustes as the open item.
 */
const SETTINGS_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>(['settings', 'accounts', 'recurring', 'captures']);

/** The "Mais" item that is open for a route (either group), or null. */
export function moreItemForPath(pathname: string): MoreItem | null {
  const screen = screenForPath(pathname);
  const owner: ScreenId | null =
    screen !== null && SPENDING_SCREENS.has(screen) ? 'spending' : screen !== null && SETTINGS_SCREENS.has(screen) ? 'settings' : screen;
  return [...MORE_ITEMS, ...MORE_OTHER_ITEMS].find((item) => item.screen === owner) ?? null;
}

/**
 * Screens whose header shows the month selector. The Extrato declares it from lote R1, the Cartões from R3 and the Início from R5; the other lotes add theirs.
 * Pessoas reads it too: what each person owes up to the month.
 */
export const MONTH_SELECTOR_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>(['home', 'transactions', 'creditCards', 'spending', 'people']);

export function usesMonthSelector(screen: ScreenId | null): boolean {
  return screen !== null && MONTH_SELECTOR_SCREENS.has(screen);
}

/**
 * The header title of a tab route: the tab's own label, so the header and the tab always say the same word. Null off
 * the tabs, and null on a screen that lives under a tab without being it (Patrimônio, Metas, Investimentos and Renda
 * under Economias): the header then takes the screen's own title.
 */
export function headerTitleFor(pathname: string, tx: ShellTx = shellTextPt): string | null {
  const tab = tabForPath(pathname);
  if (tab !== null && screenForPath(pathname) !== tab) return null;
  const found = tab === null ? undefined : SHELL_TABS.find((t) => t.id === tab);
  return found ? tx(found.labelKey) : null;
}

/** The accessible name of the Extrato tab: says how many captures wait for a decision. */
export function extratoTabName(pendingCaptures: number, tx: ShellTx = shellTextPt): string {
  if (!Number.isFinite(pendingCaptures) || pendingCaptures <= 0) return tx('shellTabTransactions');
  const n = Math.floor(pendingCaptures);
  return tx(n === 1 ? 'shellExtratoWaitingOne' : 'shellExtratoWaitingOther', { count: n });
}

/** Text of the badge on the Extrato tab: "99+" above 99, nothing at zero. */
export function extratoBadgeText(pendingCaptures: number): string {
  if (!Number.isFinite(pendingCaptures) || pendingCaptures <= 0) return '';
  return pendingCaptures > 99 ? '99+' : String(Math.floor(pendingCaptures));
}

/* ---------- month arithmetic (YYYY-MM keys) ---------- */

export const MONTH_NAMES_PT: readonly string[] = SHELL_MONTHS_PT;

/** The name of a month (1 to 12) in the language in effect: 'dezembro', 'December'. */
export function monthNameOf(month: number): string {
  if (appLocale() === 'pt-BR') return MONTH_NAMES_PT[month - 1];
  return new Intl.DateTimeFormat(appLocale(), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, month - 1, 1)));
}

/** The month key ('YYYY-MM') of a date in local time. */
export function monthKeyOf(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/** Moves a month key by `delta` months (negative goes back), across year boundaries. */
export function shiftMonthKey(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

/**
 * The label of a month key in the language in effect (English phase 2): 'December 2026', 'dezembro de 2026'. For the
 * month header and accessible names; sentences that mention a month still use monthLabelPt until they are translated.
 */
export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  if (appLocale() === 'pt-BR') return monthLabelPt(key);
  return new Intl.DateTimeFormat(appLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** The label of a month key in Portuguese: 'novembro de 2026'. */
export function monthLabelPt(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_NAMES_PT[m - 1]} de ${y}`; // pt-data: variante explicita em portugues; monthLabel segue o idioma
}
