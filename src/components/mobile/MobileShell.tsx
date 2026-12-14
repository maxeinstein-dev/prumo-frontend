import { ReactNode, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { BarChart3, CreditCard, List, LogOut, LucideIcon, PiggyBank, Plus, RefreshCw, TrendingUp, User, X } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { useAppTx } from '../../utils/appTexts';
import { cashFlowText } from '../../utils/cashFlowTexts';
import { incomeText } from '../../utils/incomeTexts';
import { shellText, shellTx } from '../../utils/shellTexts';
import { captureText } from '../../utils/captureTexts';
import TransactionModal, { type TransactionModalPrefill } from '../TransactionModal';
import AddTransactionSheet from './AddTransactionSheet';
import MonthSelector from './MonthSelector';
import { useBackLayer } from '../../hooks/useBackLayer';
import { usePullToRefresh } from '../../hooks/usePullToRefresh';
import { useMonthSwipe } from '../../hooks/useMonthSwipe';
import { useSelectedMonth } from '../../context/SelectedMonthContext';
import { boundedRefresh, pullLabel } from '../../utils/pullToRefresh';
import { shellNavigation } from '../../utils/backLayers';
import {
  MORE_ITEMS,
  MORE_OTHER_ITEMS,
  SHELL_TABS,
  type MoreItem,
  ScreenId,
  TabId,
  extratoBadgeText,
  extratoTabName,
  headerTitleFor,
  moreItemForPath,
  screenForPath,
  tabForPath,
  usesMonthSelector,
} from '../../utils/mobileShell';


export const TAB_ICONS: Record<TabId, LucideIcon> = {
  home: BarChart3,
  cashFlow: TrendingUp,
  creditCards: CreditCard,
  transactions: List,
  savings: PiggyBank,
};

interface MobileShellProps {
  children: ReactNode;
  /** Captures waiting for a decision: the Extrato tab's badge and accessible name. */
  pendingCaptures: number;
  /** The household selector, shown in the "Mais" sheet. */
  householdSelector: ReactNode;
  onLogout: () => void;
}

type Dict = Record<string, string | undefined>;

/** The label of a screen, in the same words the desktop menu uses. */
export function screenLabel(t: unknown, screen: ScreenId): string {
  const dict = t as unknown as Dict;
  switch (screen) {
    case 'home':
      return shellText(t, 'shellTabHome');
    case 'transactions':
      return dict.transactions ?? shellText(t, 'shellTabTransactions');
    case 'captures':
      return captureText(t, 'captureNavLabel');
    case 'accounts':
      return dict.accounts ?? shellText(t, 'shellScreenAccounts');
    case 'cashFlow':
      return cashFlowText(t, 'cashFlowNavLabel');
    case 'income':
      return incomeText(t, 'incomeNavLabel');
    case 'creditCards':
      return dict.creditCards ?? shellText(t, 'shellTabCreditCards');
    case 'people':
      return dict.peoplePage || shellText(t, 'shellMorePeople');
    case 'recurring':
      return dict.recurring ?? shellText(t, 'shellScreenRecurring');
    case 'goals':
      return dict.goals ?? shellText(t, 'shellScreenGoals');
    case 'settings':
      return shellText(t, 'shellMoreSettings');
    case 'monthClose':
      return shellText(t, 'shellMoreMonthClose');
    case 'savings':
      return shellText(t, 'shellTabSavings');
    case 'netWorth':
      return shellText(t, 'shellScreenNetWorth');
    case 'investments':
      return shellText(t, 'shellScreenInvestments');
    case 'spending':
      return shellText(t, 'shellMoreSpending');
  }
}

const MobileShell = ({
  children,
  pendingCaptures,
  householdSelector,
  onLogout,
}: MobileShellProps) => {
  const { t } = useI18n();
  const sx = shellTx(t);
  const ax = useAppTx();
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  // The full form opened from the add sheet, with the values typed there.
  const [fullForm, setFullForm] = useState<{ prefill: TransactionModalPrefill } | null>(null);
  const moreCloseRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const queryClient = useQueryClient();
  // Pull to refresh: refetch what the screen shows. A request already in flight is kept (cancelRefetch: false), and a
  // second pull while this one runs is ignored (usePullToRefresh), so the API never gets a pile of repeated requests.
  // Reads paused offline never finish: the wait is bounded, so the indicator does not spin forever.
  const pull = usePullToRefresh(mainRef, () => boundedRefresh(queryClient.refetchQueries({ type: 'active' }, { cancelRefetch: false })));
  const pullText = pullLabel(pull.phase, ax);

  const screen = screenForPath(pathname);
  const activeTab = tabForPath(pathname);
  const activeMore = moreItemForPath(pathname);
  const showMonth = usesMonthSelector(screen);
  const { previousMonth, nextMonth } = useSelectedMonth();
  // Deslizar na horizontal faz o mesmo que os botões do seletor de mês (só nas telas que o mostram).
  useMonthSwipe(mainRef, showMonth, { previousMonth, nextMonth });
  const title = headerTitleFor(pathname, sx) ?? (screen ? screenLabel(t, screen) : sx('shellAppName'));
  const dict = t as unknown as Dict;
  // The Android back button closes the "Mais" sheet before it leaves the screen (see utils/backLayers.ts).
  useBackLayer(moreOpen, () => setMoreOpen(false));

  // Esc closes the "Mais" sheet; its close button takes the focus when the sheet opens.
  useEffect(() => {
    if (!moreOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    moreCloseRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const closeMore = () => setMoreOpen(false);

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-rc-bg text-rc-ink">
      <header
        className="flex flex-none items-center gap-1 bg-rc-card px-2 pb-1"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)' }}
      >
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label={sx('shellOpenMore')}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className="relative flex h-11 w-11 flex-none items-center justify-center rounded-full bg-rc-accent text-rc-onAccent"
        >
          <User className="h-5 w-5" aria-hidden="true" />
        </button>
        {showMonth ? (
          <MonthSelector />
        ) : (
          <p className="min-w-0 flex-1 truncate text-center text-base font-semibold">{title}</p>
        )}
        {/* P27 L4: the bell left the header (the invites are in the Mais); the space keeps the title centered */}
        <div className="h-11 w-11 flex-none" aria-hidden="true" />
      </header>

      <main ref={mainRef} id="main-content" role="main" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div
          aria-hidden={pull.phase === 'idle'}
          data-testid="pull-to-refresh"
          className="flex items-end justify-center overflow-hidden text-xs font-medium text-rc-ink2"
          style={{ height: pull.phase === 'refreshing' ? 40 : pull.distance, transition: pull.phase === 'pulling' || pull.phase === 'ready' ? 'none' : 'height 150ms ease-out' }}
        >
          {pull.phase !== 'idle' && (
            <span className="flex items-center gap-1.5 pb-2">
              <RefreshCw
                aria-hidden="true"
                className={`h-4 w-4 ${pull.phase === 'refreshing' ? 'animate-spin' : ''}`}
                style={pull.phase === 'refreshing' ? undefined : { transform: `rotate(${pull.distance * 3}deg)` }}
              />
              {pullText}
            </span>
          )}
        </div>
        <p role="status" aria-live="polite" className="sr-only">{pull.phase === 'refreshing' ? pullText : ''}</p>
        <div className="px-4 pb-32 pt-4">{children}</div>
      </main>

      <nav
        aria-label={sx('shellMainNav')}
        className="grid flex-none grid-cols-5 border-t border-rc-line bg-rc-card"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {SHELL_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const active = activeTab === tab.id;
          const isExtrato = tab.id === 'transactions';
          const badge = isExtrato ? extratoBadgeText(pendingCaptures) : '';
          const name = isExtrato ? extratoTabName(pendingCaptures, sx) : sx(tab.labelKey);
          return (
            <Link
              key={tab.id}
              to={tab.path}
              aria-label={name}
              aria-current={active ? 'page' : undefined}
              replace={moreOpen}
              onClick={(e) => {
                // The tab you are on adds no entry; with the sheet open, the navigation replaces the sheet's entry.
                if (shellNavigation(pathname, tab.path, moreOpen) === 'stay') e.preventDefault();
                closeMore();
              }}
              className={`relative flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'font-semibold text-rc-accentInk' : 'text-rc-ink3'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span aria-hidden="true" className="truncate">{sx(tab.labelKey)}</span>
              {badge && (
                <span
                  aria-hidden="true"
                  className="absolute left-[calc(50%+6px)] top-1.5 inline-grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rc-red px-1 text-[11px] font-bold leading-none text-rc-onRed"
                >
                  {badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={() => setAddOpen(true)}
        aria-label={sx('shellAddTransaction')}
        className="fixed right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-rc-accent text-rc-onAccent shadow-lg"
        style={{ bottom: 'calc(58px + env(safe-area-inset-bottom, 0px) + 12px)' }}
      >
        <Plus className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />
      </button>

      {addOpen && (
        <AddTransactionSheet
          onClose={() => setAddOpen(false)}
          onOpenFullForm={(prefill) => {
            setAddOpen(false);
            setFullForm({ prefill });
          }}
        />
      )}

      {fullForm && (
        <TransactionModal
          transaction={null}
          onClose={() => setFullForm(null)}
          defaultAccountId={null}
          prefill={fullForm.prefill}
        />
      )}

      {moreOpen && (
        <div className="fixed inset-0 z-40 flex items-end">
          <div className="absolute inset-0 bg-black/50" onClick={closeMore} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-more-title"
            className="relative max-h-[92%] w-full overflow-y-auto overflow-x-hidden rounded-t-[26px] bg-rc-card px-4 pt-2"
            style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
          >
            <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-rc-line" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <h2 id="mobile-more-title" className="flex-1 text-lg font-semibold">{sx('shellMore')}</h2>
              <button
                ref={moreCloseRef}
                type="button"
                onClick={closeMore}
                aria-label={sx('shellCloseMenu')}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-rc-ink2"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <ul className="mt-2 space-y-1">
              {MORE_ITEMS.map((item) => {
                const current = activeMore?.screen === item.screen;
                return (
                  <li key={item.screen}>
                    <Link
                      to={item.path}
                      replace
                      onClick={(e) => {
                        if (shellNavigation(pathname, item.path, true) === 'stay') e.preventDefault();
                        closeMore();
                      }}
                      aria-current={current ? 'page' : undefined}
                      className={`flex min-h-[52px] items-center rounded-xl px-3 text-[15px] ${
                        current ? 'bg-rc-accentSoft font-semibold text-rc-accentInk' : 'text-rc-ink'
                      }`}
                    >
                      {item.labelKey ? sx(item.labelKey) : screenLabel(t, item.screen)}
                    </Link>
                  </li>
                );
              })}
            </ul>

            {MORE_OTHER_ITEMS.length > 0 && (
              <>
                <p className="mt-4 px-3 text-xs font-semibold uppercase tracking-wide text-rc-ink3">{sx('shellOtherScreens')}</p>
                <ul className="mt-1 grid grid-cols-2 gap-1" data-testid="more-other">
                  {MORE_OTHER_ITEMS.map((item) => (
                    <li key={item.screen}>
                      <MoreLink item={item} current={activeMore?.screen === item.screen} pathname={pathname} onDone={closeMore} small>
                        {item.labelKey ? sx(item.labelKey) : screenLabel(t, item.screen)}
                      </MoreLink>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="mt-3 border-t border-rc-line pt-3">
              <div className="min-w-0">{householdSelector}</div>
            </div>

            <button
              type="button"
              onClick={() => {
                closeMore();
                onLogout();
              }}
              className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-rc-accent text-[15px] font-semibold text-rc-onAccent"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {dict.logout ?? sx('shellLogout')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/** A link of the "Mais" sheet: replaces the sheet's history entry and closes it; the current screen adds no entry. */
function MoreLink({ item, current, pathname, onDone, small, children }: { item: MoreItem; current: boolean; pathname: string; onDone: () => void; small?: boolean; children: ReactNode }) {
  return (
    <Link
      to={item.path}
      replace
      onClick={(e) => {
        if (shellNavigation(pathname, item.path, true) === 'stay') e.preventDefault();
        onDone();
      }}
      aria-current={current ? 'page' : undefined}
      className={`flex items-center rounded-xl px-3 ${small ? 'min-h-[44px] text-sm' : 'min-h-[52px] text-[15px]'} ${
        current ? 'bg-rc-accentSoft font-semibold text-rc-accentInk' : small ? 'text-rc-ink2' : 'text-rc-ink'
      }`}
    >
      {children}
    </Link>
  );
}

export default MobileShell;
