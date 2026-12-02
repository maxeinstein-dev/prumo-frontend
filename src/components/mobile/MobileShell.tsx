import { ReactNode, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { BarChart3, CreditCard, List, LogOut, LucideIcon, PiggyBank, Plus, RefreshCw, TrendingUp, User, X } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { cashFlowText } from '../../utils/cashFlowTexts';
import { incomeText } from '../../utils/incomeTexts';
import { captureText } from '../../utils/captureTexts';
import TransactionModal, { type TransactionModalPrefill } from '../TransactionModal';
import AddTransactionSheet from './AddTransactionSheet';
import MonthSelector from './MonthSelector';
import { useBackLayer } from '../../hooks/useBackLayer';
import { usePendingInvites } from '../../hooks/api/useHouseholds';
import { usePullToRefresh } from '../../hooks/usePullToRefresh';
import { pullLabel } from '../../utils/pullToRefresh';
import { shellNavigation } from '../../utils/backLayers';
import { reviewText } from '../../utils/reviewTexts';
import {
  MORE_ITEMS,
  MORE_OTHER_ITEMS,
  SHELL_TABS,
  avatarHasPending,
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


const TAB_ICONS: Record<TabId, LucideIcon> = {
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
  /** The invites (P27 L4: inside the "Mais" sheet; the avatar carries a dot while one waits). */
  invitesNotification: ReactNode;
  onLogout: () => void;
}

type Dict = Record<string, string | undefined>;

/** The label of a screen, in the same words the desktop menu uses. */
function screenLabel(t: unknown, screen: ScreenId): string {
  const dict = t as unknown as Dict;
  switch (screen) {
    case 'home':
      return 'Início';
    case 'transactions':
      return dict.transactions ?? 'Extrato';
    case 'captures':
      return captureText(t, 'captureNavLabel');
    case 'accounts':
      return dict.accounts ?? 'Contas';
    case 'cashFlow':
      return cashFlowText(t, 'cashFlowNavLabel');
    case 'income':
      return incomeText(t, 'incomeNavLabel');
    case 'creditCards':
      return dict.creditCards ?? 'Cartões';
    case 'people':
      return dict.peoplePage || 'Pessoas';
    case 'recurring':
      return dict.recurring ?? 'Recorrências';
    case 'goals':
      return dict.goals ?? 'Metas';
    case 'review':
      return reviewText(t, 'reviewNavLabel');
    case 'budgets':
      return dict.budgets ?? 'Orçamentos';
    case 'reports':
      return dict.reports ?? 'Relatórios';
    case 'settings':
      return dict.settings ?? 'Ajustes';
    case 'monthClose':
      return 'Fechamento';
    case 'savings':
      return 'Economias';
    case 'netWorth':
      return 'Patrimônio';
    case 'investments':
      return 'Investimentos';
    case 'spending':
      return 'Gastos';
  }
}

const MobileShell = ({
  children,
  pendingCaptures,
  householdSelector,
  invitesNotification,
  onLogout,
}: MobileShellProps) => {
  const { t } = useI18n();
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
  const pull = usePullToRefresh(mainRef, () => queryClient.refetchQueries({ type: 'active' }, { cancelRefetch: false }));
  const pullText = pullLabel(pull.phase);

  const screen = screenForPath(pathname);
  const activeTab = tabForPath(pathname);
  const activeMore = moreItemForPath(pathname);
  const showMonth = usesMonthSelector(screen);
  const title = headerTitleFor(pathname) ?? (screen ? screenLabel(t, screen) : 'Prumo');
  const dict = t as unknown as Dict;
  const invites = usePendingInvites();
  const avatarDot = avatarHasPending({ invites: invites.data?.length ?? 0 });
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
          aria-label={avatarDot ? 'Abrir menu Mais, há um convite esperando' : 'Abrir menu Mais'}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className="relative flex h-11 w-11 flex-none items-center justify-center rounded-full bg-rc-accent text-rc-onAccent"
        >
          <User className="h-5 w-5" aria-hidden="true" />
          {avatarDot && (
            <span aria-hidden="true" data-testid="avatar-dot" className="absolute right-0 top-0 h-3 w-3 rounded-full border-2 border-rc-card bg-rc-red" />
          )}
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
        aria-label="Navegação principal"
        className="grid flex-none grid-cols-5 border-t border-rc-line bg-rc-card"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {SHELL_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const active = activeTab === tab.id;
          const isExtrato = tab.id === 'transactions';
          const badge = isExtrato ? extratoBadgeText(pendingCaptures) : '';
          const name = isExtrato ? extratoTabName(pendingCaptures) : tab.label;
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
              <span aria-hidden="true" className="truncate">{tab.label}</span>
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
        aria-label="Adicionar lançamento"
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
              <h2 id="mobile-more-title" className="flex-1 text-lg font-semibold">Mais</h2>
              <button
                ref={moreCloseRef}
                type="button"
                onClick={closeMore}
                aria-label="Fechar menu"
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
                      {item.label ?? screenLabel(t, item.screen)}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <p className="mt-4 px-3 text-xs font-semibold uppercase tracking-wide text-rc-ink3">Outras telas</p>
            <ul className="mt-1 grid grid-cols-2 gap-1" data-testid="more-other">
              {MORE_OTHER_ITEMS.map((item) => (
                <li key={item.screen}>
                  <MoreLink item={item} current={activeMore?.screen === item.screen} pathname={pathname} onDone={closeMore} small>
                    {item.label ?? screenLabel(t, item.screen)}
                  </MoreLink>
                </li>
              ))}
            </ul>

            <div className="mt-3 flex items-center gap-2 border-t border-rc-line pt-3">
              <div className="min-w-0 flex-1">{householdSelector}</div>
              <div className="flex-none [&_button]:flex [&_button]:h-11 [&_button]:w-11 [&_button]:items-center [&_button]:justify-center [&_button]:p-0">{invitesNotification}</div>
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
              {dict.logout ?? 'Sair'}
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
