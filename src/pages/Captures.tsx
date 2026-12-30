import SavingsDismissDialog from '../components/captures/SavingsDismissDialog';
import { savingsMoveOf } from '../utils/captureSavings';
import { useAppTx } from '../utils/appTexts';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Inbox } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import CaptureCard, { type CaptureBusy } from '../components/captures/CaptureCard';
import CaptureConfirmModal from '../components/captures/CaptureConfirmModal';
import CaptureTransferBlock from '../components/captures/CaptureTransferBlock';
import InvestmentCaptureDialog from '../components/captures/InvestmentCaptureDialog';
import BankAdjustDialog from '../components/captures/BankAdjustDialog';
import { applyAdjustBody } from '../utils/captureAdjust';
import StudyCaptureList from '../components/captures/StudyCaptureList';
import { hiddenPairSides, transferPairOf, type TransferBody } from '../utils/captureTransfer';
import { useI18n } from '../context/I18nContext';
import { useToastContext } from '../context/ToastContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useAvailableAccounts } from '../hooks/api/useAccounts';
import { useCategories } from '../hooks/api/useCategories';
import {
  fetchPossibleMatches,
  useCaptures,
  useCapturesCount,
  useConfirmCapture,
  useConfirmTransferPair,
  useDismissCapture,
  useRestoreCapture,
  useApplyCaptureAdjust, useConfirmSavingsMove,
} from '../hooks/api/useCaptures';
import { getCategoryDisplayName } from '../lib/enums';
import { canWritePeople } from '../utils/people';
import { oneTapConfirmBody } from '../utils/captureReading';
import { refundNeedsForm } from '../utils/captureRefund';
import { hasPossibleMatch, matchQueryOfBody } from '../utils/captureMatches';
import {
  captureBadgeText,
  localDayKey,
  type CaptureItem,
  type CaptureStatus,
} from '../utils/captureInbox';
import { captureText, type CaptureTextKey } from '../utils/captureTexts';
import { needsBillCheck } from '../utils/captureBillPayment';
import { BTN_SECONDARY } from '../components/people/ui';
import { accountLabels, type LabelAccount } from '../utils/accountLabels';
import { captureFailureText } from '../utils/captureFailure';

const TAB_CLS = 'min-h-[44px] flex-1 px-3 py-2 text-sm font-light rounded-md transition-colors';

/** The caller asked for an item that changed or is gone (409), or the request failed for another reason. */
const isConflict = (error: unknown): boolean => (error as { status?: number } | null)?.status === 409;

/**
 * The capture inbox: the notifications the phone read, waiting for a decision. A tap confirms a complete suggestion;
 * anything else opens the transaction form with what the suggestion has. Dismissed ones can be restored.
 */
const Captures = () => {
  const { t } = useI18n();
  const ax = useAppTx();
  const tx = (key: CaptureTextKey) => captureText(t, key);
  const { householdId, household } = useDefaultHousehold();
  const canEdit = canWritePeople(household);
  const { success, error: showError } = useToastContext();

  // ?status=DISMISSED opens the dismissed tab (the link of Settings > Leitura das notificações); ?status=STUDY the
  // notifications kept "em estudo" (P21 L7), which have their own list.
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('status');
  const view: CaptureStatus | 'STUDY' = requested === 'DISMISSED' ? 'DISMISSED' : requested === 'STUDY' ? 'STUDY' : 'PENDING';
  const status: CaptureStatus = view === 'DISMISSED' ? 'DISMISSED' : 'PENDING';
  const setStatus = (next: CaptureStatus | 'STUDY') =>
    setSearchParams((params) => {
      const copy = new URLSearchParams(params);
      if (next === 'PENDING') copy.delete('status');
      else copy.set('status', next);
      return copy;
    }, { replace: true });
  const [editing, setEditing] = useState<CaptureItem | null>(null);
  const [investing, setInvesting] = useState<CaptureItem | null>(null);
  // P50 06: the item "O banco mostra diferente" whose fix is open
  const [adjusting, setAdjusting] = useState<CaptureItem | null>(null);
  // Money moved to or from a savings of a goal, about to be dismissed
  const [dismissingSavings, setDismissingSavings] = useState<CaptureItem | null>(null);

  const list = useCaptures({ householdId, status });
  const pendingCount = useCapturesCount(householdId, 'PENDING');
  const confirm = useConfirmCapture();
  const dismiss = useDismissCapture();
  const restore = useRestoreCapture();
  const confirmTransfer = useConfirmTransferPair();
  const applyAdjust = useApplyCaptureAdjust();
  const confirmSavings = useConfirmSavingsMove();
  const { data: availableAccounts } = useAvailableAccounts(householdId ?? '', false);
  const { data: categories } = useCategories({ householdId });

  const items = useMemo(() => {
    const seen = new Map<string, CaptureItem>();
    for (const page of list.data?.pages ?? []) {
      for (const item of page.data) seen.set(item.id, item);
    }
    const all = [...seen.values()];
    // A Pix between own accounts shows once, on its outflow (P16).
    const hidden = hiddenPairSides(all);
    return all.filter((item) => !hidden.has(item.id));
  }, [list.data]);

  // Accounts of the same name carry their type ("Banco X (cartão)"): P22.
  const labels = useMemo(
    () => accountLabels(((availableAccounts?.accounts ?? []) as LabelAccount[]).filter((account) => account.type !== 'INVESTMENT')),
    [availableAccounts],
  );

  // A Pix leaves from or arrives at a cash account, never a credit card (the suffix is decided among those).
  const transferAccountsList = useMemo(() => {
    const cash = (availableAccounts?.accounts ?? [])
      .filter((account) => account.id && (account as { type?: string }).type !== 'CREDIT') as LabelAccount[];
    const cashLabels = accountLabels(cash);
    return cash.map((account) => ({ id: account.id as string, name: account.name, label: cashLabels.get(account.id as string) }));
  }, [availableAccounts]);

  const accountName = useCallback(
    (id: string) => labels.get(id) ?? availableAccounts?.accounts.find((account) => account.id === id)?.name ?? null,
    [availableAccounts, labels],
  );

  const categoryLabel = useCallback(
    (value: string): string => {
      if (value.startsWith('CUSTOM:')) {
        const id = value.slice('CUSTOM:'.length);
        return categories?.find((category) => category.id === id)?.name ?? '';
      }
      return getCategoryDisplayName(value, t as unknown as Record<string, string>);
    },
    [categories, t],
  );

  const busyFor = (id: string): CaptureBusy => {
    if (confirm.isPending && confirm.variables?.id === id) return 'confirm';
    if (confirmSavings.isPending && confirmSavings.variables?.id === id) return 'confirm';
    if (dismiss.isPending && dismiss.variables?.id === id) return 'dismiss';
    if (restore.isPending && restore.variables?.id === id) return 'restore';
    if (applyAdjust.isPending && applyAdjust.variables?.id === id) return 'dismiss';
    return null;
  };

  const reportFailure = (error: unknown) => {
    showError(isConflict(error) ? captureFailureText(error, tx('captureChangedElsewhere')) : captureFailureText(error, tx('captureActionFailed')));
  };

  const handleConfirm = async (item: CaptureItem) => {
    if (!householdId) return;
    const result = oneTapConfirmBody(item.suggestion, localDayKey(new Date().toISOString()) ?? '');
    if (!result.ok || needsBillCheck(item) || refundNeedsForm(item)) {
      // P50 07: a refund with a purchase to show opens the form too ("Estorno de").
      // Not enough to post in one tap, or it may be the payment of bills: open the form with what there is.
      setEditing(item);
      return;
    }
    try {
      // P38 L1: a transaction that looks like this one is already in the books: the form shows it ("É o mesmo (ligar)")
      if (await hasPossibleMatch((query) => fetchPossibleMatches(householdId, query), matchQueryOfBody(result.body))) {
        setEditing(item);
        return;
      }
      await confirm.mutateAsync({ id: item.id, householdId, body: result.body });
      success(tx('captureConfirmedToast'));
    } catch (error) {
      reportFailure(error);
    }
  };

  const handleDismiss = async (item: CaptureItem) => {
    if (!householdId) return;
    if (savingsMoveOf(item.parsed)) {
      setDismissingSavings(item);
      return;
    }
    try {
      await dismiss.mutateAsync({ id: item.id, householdId });
      success(tx('captureDismissedToast'));
    } catch (error) {
      reportFailure(error);
    }
  };

  const handleConfirmSavings = async (item: CaptureItem) => {
    if (!householdId) return;
    try {
      await confirmSavings.mutateAsync({ id: item.id, householdId });
      success(ax('appSavConfirmed'));
    } catch (error) {
      reportFailure(error);
    }
  };

  // P50 06: "Deixar como está" keeps the purchase and closes the item for good
  const handleKeep = async (item: CaptureItem) => {
    if (!householdId) return;
    try {
      await applyAdjust.mutateAsync({ id: item.id, householdId, body: applyAdjustBody('keep') });
      success(ax('appBadKept'));
    } catch (error) {
      reportFailure(error);
    }
  };

  const handleConfirmTransfer = async (body: TransferBody) => {
    if (!householdId) return;
    try {
      await confirmTransfer.mutateAsync({ householdId, body });
      success(ax('appCapTransferDone'));
    } catch (error) {
      reportFailure(error);
    }
  };

  const handleDismissBoth = async (item: CaptureItem) => {
    if (!householdId) return;
    const pair = transferPairOf(item);
    try {
      await dismiss.mutateAsync({ id: item.id, householdId });
      if (pair) await dismiss.mutateAsync({ id: pair.captureId, householdId });
      success(tx('captureDismissedToast'));
    } catch (error) {
      reportFailure(error);
    }
  };

  const handleRestore = async (item: CaptureItem) => {
    if (!householdId) return;
    try {
      await restore.mutateAsync({ id: item.id, householdId });
      success(tx('captureRestoredToast'));
    } catch (error) {
      reportFailure(error);
    }
  };

  const pendingBadge = captureBadgeText(pendingCount.data ?? 0);
  const tabs: Array<{ key: CaptureStatus | 'STUDY'; label: string; count?: string }> = [
    { key: 'PENDING', label: tx('captureTabPending'), count: pendingBadge || undefined },
    { key: 'DISMISSED', label: tx('captureTabDismissed') },
    { key: 'STUDY', label: 'Em estudo' },
  ];

  let body: ReactNode;
  if (view === 'STUDY') {
    body = <StudyCaptureList householdId={householdId} />;
  } else if (!householdId || list.isPending) {
    body = <p className="text-sm font-light text-gray-500 dark:text-gray-400" role="status">{tx('captureLoading')}</p>;
  } else if (list.isError) {
    body = (
      <div className="space-y-3">
        <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400">{tx('captureLoadError')}</p>
        <button type="button" onClick={() => void list.refetch()} className={`${BTN_SECONDARY} min-h-[44px]`}>
          {tx('captureRetry')}
        </button>
      </div>
    );
  } else if (items.length === 0) {
    body = status === 'PENDING' ? (
      <EmptyState icon={Inbox} title={tx('captureEmptyPending')} description={tx('captureEmptyPendingHint')} />
    ) : (
      <EmptyState icon={Inbox} title={tx('captureEmptyDismissed')} />
    );
  } else {
    body = (
      <>
        <ul className="space-y-3">
          {items.map((item) => (
            <CaptureCard
              key={item.id}
              item={item}
              accountName={accountName}
              categoryLabel={categoryLabel}
              canEdit={canEdit}
              busy={busyFor(item.id)}
              onConfirm={() => void handleConfirm(item)}
              onEdit={() => setEditing(item)}
              onDismiss={() => void handleDismiss(item)}
              onRestore={() => void handleRestore(item)}
              onInvest={() => setInvesting(item)}
              onAdjust={() => setAdjusting(item)}
              onKeep={() => void handleKeep(item)}
              onConfirmSavings={() => void handleConfirmSavings(item)}
              transfer={transferPairOf(item) ? (
                <CaptureTransferBlock
                  item={item}
                  accounts={transferAccountsList}
                  canEdit={canEdit}
                  busy={confirmTransfer.isPending || busyFor(item.id) !== null}
                  onConfirm={(body) => void handleConfirmTransfer(body)}
                  onDismissBoth={() => void handleDismissBoth(item)}
                  onDismissOne={() => void handleDismiss(item)}
                />
              ) : undefined}
            />
          ))}
        </ul>
        {list.hasNextPage && (
          <div className="pt-4">
            <button
              type="button"
              onClick={() => void list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
              className={`${BTN_SECONDARY} min-h-[44px] w-full sm:w-auto`}
            >
              {list.isFetchingNextPage ? tx('captureLoadingMore') : tx('captureLoadMore')}
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div>
      <PageHeader title={tx('captureInboxTitle')} description={tx('captureInboxLine')} info={tx('captureInboxDescription')} />

      <div role="tablist" className="mb-4 flex gap-1 rounded-lg bg-gray-100 dark:bg-gray-800 p-1 max-w-2xl">
        {tabs.map((tab) => {
          const active = view === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatus(tab.key)}
              className={`${TAB_CLS} ${
                active
                  ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                  : 'text-gray-600 dark:text-gray-400'
              }`}
            >
              {tab.label}
              {tab.count && <span className="ml-2 text-xs text-primary-600 dark:text-primary-400">{tab.count}</span>}
            </button>
          );
        })}
      </div>

      <div className="max-w-2xl">{body}</div>

      <InvestmentCaptureDialog item={investing} householdId={householdId} onClose={() => setInvesting(null)} />
      <BankAdjustDialog item={adjusting} householdId={householdId} onClose={() => setAdjusting(null)} />
      <SavingsDismissDialog item={dismissingSavings} householdId={householdId} onClose={() => setDismissingSavings(null)} />

      {editing && householdId && (
        <CaptureConfirmModal
          item={editing}
          householdId={householdId}
          onDone={() => setEditing(null)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
};

export default Captures;
