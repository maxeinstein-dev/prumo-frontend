import SavingsDismissDialog from '../captures/SavingsDismissDialog';
import { savingsMoveOf } from '../../utils/captureSavings';
import { useRef, useState } from 'react';
import CaptureConfirmModal from '../captures/CaptureConfirmModal';
import InvestmentCaptureDialog from '../captures/InvestmentCaptureDialog';
import BankAdjustDialog from '../captures/BankAdjustDialog';
import { adjustAction, applyAdjustBody, captureAdjustOf } from '../../utils/captureAdjust';
import { useAppTx } from '../../utils/appTexts';
import { investmentOf, investmentTitle } from '../../utils/captureInvestment';
import CaptureTransferBlock from '../captures/CaptureTransferBlock';
import { hiddenPairSides, transferPairOf, type TransferBody } from '../../utils/captureTransfer';
import { useI18n } from '../../context/I18nContext';
import { useToastContext } from '../../context/ToastContext';
import { useAvailableAccounts } from '../../hooks/api/useAccounts';
import { fetchPossibleMatches, useApplyCaptureAdjust, useConfirmSavingsMove, useCaptures, useCapturesCount, useConfirmCapture, useConfirmTransferPair, useDismissCapture } from '../../hooks/api/useCaptures';
import { hasPossibleMatch, matchQueryOfBody } from '../../utils/captureMatches';
import { appLabel, formatCaptureDateTime, localDayKey, type CaptureItem } from '../../utils/captureInbox';
import { oneTapConfirmBody, readingOf, warningText } from '../../utils/captureReading';
import { refundNeedsForm } from '../../utils/captureRefund';
import { needsBillCheck } from '../../utils/captureBillPayment';
import { captureText } from '../../utils/captureTexts';
import { captureAmountSign, captureLineMeta, captureVisibleCount } from '../../utils/extratoMobile';
import { formatCurrency } from '../../utils/format';
import { accountLabels, type LabelAccount } from '../../utils/accountLabels';
import { installmentsAllowed } from '../../utils/captureInstallments';
import { statementText, type StatementTextKey } from '../../utils/statementTexts';
import { captureFailureText } from '../../utils/captureFailure';

const TOUCH = 'min-h-[44px]';

interface MobileCaptureBoxProps {
  householdId?: string;
  /** The household's accounts, to name the suggested one as /app/captures does. */
  accounts: Array<{ id?: string; name: string; type?: string }>;
  /** Same rule as the captures page: only people who may write see the actions enabled. */
  canEdit: boolean;
}

/**
 * The capture box on top of the mobile Extrato. It uses the same hooks and the same confirm rule as /app/captures: a
 * complete suggestion posts in one tap, an incomplete one opens CaptureConfirmModal. Hidden when nothing waits.
 */
const MobileCaptureBox = ({ householdId, accounts, canEdit }: MobileCaptureBoxProps) => {
  const { t } = useI18n();
  const tx = (key: Parameters<typeof captureText>[1]) => captureText(t, key);
  const st = (key: StatementTextKey, vars?: Record<string, string | number>) => statementText(t, key, vars);
  const { success, error: showError } = useToastContext();
  const list = useCaptures({ householdId, status: 'PENDING' });
  const count = useCapturesCount(householdId, 'PENDING');
  // The labels need the creation date and the active flag, which the accounts of the Extrato do not carry: the same
  // list as the confirm form and the captures page, so "Banco X (cartão 2)" is the same account everywhere.
  const { data: available } = useAvailableAccounts(householdId ?? '', false);
  const confirm = useConfirmCapture();
  const dismiss = useDismissCapture();
  const confirmTransfer = useConfirmTransferPair();
  const applyAdjust = useApplyCaptureAdjust();
  const confirmSavings = useConfirmSavingsMove();
  const ax = useAppTx();
  // P50 06: the item "O banco mostra diferente" whose fix is open
  const [adjusting, setAdjusting] = useState<CaptureItem | null>(null);
  // Money moved to or from a savings of a goal, about to be dismissed
  const [dismissingSavings, setDismissingSavings] = useState<CaptureItem | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CaptureItem | null>(null);
  const [investing, setInvesting] = useState<CaptureItem | null>(null);
  // Captures with a request running. A second tap before the re-render (isPending arrives after it) is ignored, so a
  // double tap never confirms or dismisses the same capture twice; other captures stay free.
  const inFlight = useRef(new Set<string>());
  const guarded = async (ids: string[], run: () => Promise<void>) => {
    if (ids.some((id) => inFlight.current.has(id))) return;
    ids.forEach((id) => inFlight.current.add(id));
    try {
      await run();
    } finally {
      ids.forEach((id) => inFlight.current.delete(id));
    }
  };

  const total = count.data ?? 0;
  if (!householdId || total <= 0) {
    return (
      <>
        {editing && householdId && (
          <CaptureConfirmModal item={editing} householdId={householdId} onDone={() => setEditing(null)} onClose={() => setEditing(null)} />
        )}
        <InvestmentCaptureDialog item={investing} householdId={householdId} onClose={() => setInvesting(null)} />
        <BankAdjustDialog item={adjusting} householdId={householdId} onClose={() => setAdjusting(null)} />
        <SavingsDismissDialog item={dismissingSavings} householdId={householdId} onClose={() => setDismissingSavings(null)} />
      </>
    );
  }

  const items: CaptureItem[] = [];
  const seen = new Set<string>();
  for (const page of list.data?.pages ?? []) {
    for (const item of page.data) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
    }
  }
  // A Pix between own accounts shows once, on its outflow (P16); a Pix never leaves a credit card.
  const hidden = hiddenPairSides(items);
  // Accounts of the same name carry their type ("Banco X (cartão)"): P22.
  const labels = accountLabels(((available?.accounts ?? accounts) as LabelAccount[]).filter((a) => a.type !== 'INVESTMENT'));
  const cashAccounts = accounts
    .filter((a): a is { id: string; name: string; type?: string } => !!a.id && a.type !== 'CREDIT');
  const cashLabels = accountLabels(
    ((available?.accounts as LabelAccount[] | undefined) ?? (cashAccounts as LabelAccount[]))
      .filter((a) => a.type !== 'CREDIT'),
  );
  const transferAccountsList = cashAccounts.map((a) => ({ id: a.id, name: a.name, label: cashLabels.get(a.id) }));
  const { visible, rest } = captureVisibleCount(total, open);
  const shown = items.filter((item) => !hidden.has(item.id)).slice(0, visible);
  const hiddenCount = Math.max(0, total - shown.length);

  const footerButton = `${TOUCH} flex w-full items-center text-left text-sm font-semibold text-rc-accentInk`;
  // At most one of these applies: more to show, less to hide, or the next page of the list.
  const footer =
    rest > 0 ? (
      <button type="button" onClick={() => setOpen(true)} className={footerButton}>
        {st('statementCaptureSeeMore', { count: rest })}
      </button>
    ) : open && hiddenCount === 0 && total > 1 ? (
      <button type="button" onClick={() => setOpen(false)} className={footerButton}>
        {st('statementCaptureSeeLess')}
      </button>
    ) : open && hiddenCount > 0 && list.hasNextPage ? (
      <button
        type="button"
        onClick={() => void list.fetchNextPage()}
        disabled={list.isFetchingNextPage}
        className={`${footerButton} disabled:opacity-50`}
      >
        {st('statementCaptureLoadMore')}
      </button>
    ) : null;

  const reportFailure = (error: unknown) => {
    const conflict = (error as { status?: number } | null)?.status === 409;
    showError(conflict ? captureFailureText(error, tx('captureChangedElsewhere')) : captureFailureText(error, tx('captureActionFailed')));
  };

  const handleConfirm = async (item: CaptureItem) => {
    if (!householdId) return;
    // P21 L7: an XP draft becomes an investment movement, never a transaction.
    if (investmentOf(item)) {
      setInvesting(item);
      return;
    }
    const result = oneTapConfirmBody(item.suggestion, localDayKey(new Date().toISOString()) ?? '');
    // An outflow that may be the payment of bills opens the form (one tap would count it twice); P50 07: so does a refund
    // with a purchase to show ("Estorno de")
    if (!result.ok || needsBillCheck(item) || refundNeedsForm(item)) {
      setEditing(item);
      return;
    }
    await guarded([item.id], async () => {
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
    });
  };

  const handleDismiss = async (item: CaptureItem) => {
    if (!householdId) return;
    if (savingsMoveOf(item.parsed)) {
      setDismissingSavings(item);
      return;
    }
    await guarded([item.id], async () => {
      try {
        await dismiss.mutateAsync({ id: item.id, householdId });
        success(tx('captureDismissedToast'));
      } catch (error) {
        reportFailure(error);
      }
    });
  };

  const handleConfirmSavings = async (item: CaptureItem) => {
    if (!householdId) return;
    await guarded([item.id], async () => {
      try {
        await confirmSavings.mutateAsync({ id: item.id, householdId });
        success(ax('appSavConfirmed'));
      } catch (error) {
        reportFailure(error);
      }
    });
  };

  // P50 06: "Deixar como está" keeps the purchase and closes the item for good
  const handleKeep = async (item: CaptureItem) => {
    if (!householdId) return;
    await guarded([item.id], async () => {
      try {
        await applyAdjust.mutateAsync({ id: item.id, householdId, body: applyAdjustBody('keep') });
        success(ax('appBadKept'));
      } catch (error) {
        reportFailure(error);
      }
    });
  };

  const handleConfirmTransfer = async (item: CaptureItem, body: TransferBody) => {
    if (!householdId) return;
    const pair = transferPairOf(item);
    await guarded(pair ? [item.id, pair.captureId] : [item.id], async () => {
      try {
        await confirmTransfer.mutateAsync({ householdId, body });
        success(st('statementCaptureTransferPosted'));
      } catch (error) {
        reportFailure(error);
      }
    });
  };

  const handleDismissBoth = async (item: CaptureItem) => {
    if (!householdId) return;
    const pair = transferPairOf(item);
    await guarded(pair ? [item.id, pair.captureId] : [item.id], async () => {
      try {
        await dismiss.mutateAsync({ id: item.id, householdId });
        if (pair) await dismiss.mutateAsync({ id: pair.captureId, householdId });
        success(tx('captureDismissedToast'));
      } catch (error) {
        reportFailure(error);
      }
    });
  };

  return (
    <section aria-labelledby="mobile-capture-title" className="mt-3 rounded-[22px] border-[1.5px] border-rc-accentInk bg-rc-card p-4">
      <div className="flex items-center gap-2">
        <h2 id="mobile-capture-title" className="flex-1 text-base font-semibold">{st('statementCaptureTitle')}</h2>
        <span
          className="inline-grid h-6 min-w-[24px] place-items-center rounded-full bg-rc-accentSoft px-2 text-xs font-bold tabular-nums text-rc-accentInk"
          aria-label={`${total} ${total === 1 ? st('statementCapturePendingOne') : st('statementCapturePendingOther')}`}
        >
          {total}
        </span>
      </div>
      <p className="mt-0.5 text-[13px] text-rc-ink2">{st('statementCaptureHint')}</p>

      <ul className="mt-1">
        {shown.map((item) => {
          const reading = readingOf(item);
          const investment = investmentOf(item);
          const desc = investment ? investmentTitle(investment) : reading.title || item.title || appLabel(item.package);
          // Reais as the server sent them; the screen only formats.
          const amount = investment ? investment.amount : reading.amount;
          const warning = warningText(reading.warning);
          const oneTap = oneTapConfirmBody(item.suggestion, '0000-01-01').ok && !needsBillCheck(item) && !refundNeedsForm(item);
          const sign = captureAmountSign(item.suggestion.type);
          const adjust = captureAdjustOf(item.parsed);
          const fix = adjust ? adjustAction(adjust) : null;
          const savings = savingsMoveOf(item.parsed);
          const typeLabel = savings
            ? ax(savings.labelKey)
            : adjust
            ? ax('appBadLabel')
            : investment
            ? st('statementCaptureInvestment')
            : item.suggestion.type === 'INCOME'
            ? tx('captureFormIncome')
            : item.suggestion.type === 'EXPENSE'
              ? tx('captureFormExpense')
              : '';
          const suggested = item.suggestion.accountId;
          const accountBase = (suggested ? labels.get(suggested) : null) ?? accounts.find((a) => a.id === suggested)?.name ?? null;
          const accountName = reading.cardLast4 ? st('statementCaptureCardEnding', { account: accountBase ?? st('statementCaptureNoAccount'), last4: reading.cardLast4 }) : accountBase;
          // P22: the one tap posts the purchase as paid in full; a card purchase can open the form to split it instead.
          const canSplit = oneTap && installmentsAllowed(item.suggestion.type, accounts.find((a) => a.id === suggested)?.type);
          const busy = (confirm.isPending && confirm.variables?.id === item.id) || (dismiss.isPending && dismiss.variables?.id === item.id) || (confirmSavings.isPending && confirmSavings.variables?.id === item.id) || (applyAdjust.isPending && applyAdjust.variables?.id === item.id);
          return (
            <li key={item.id} className="border-t border-rc-line py-2.5 first:border-t-0 last:pb-0">
              <div className="flex min-w-0 items-baseline gap-2">
                <p className="min-w-0 flex-1 truncate font-medium">{desc}</p>
                <p className={`whitespace-nowrap font-semibold tabular-nums ${sign === '+' && amount !== null ? 'text-rc-green' : ''}`}>
                  {amount === null ? '—' : `${sign}${formatCurrency(amount)}`}
                </p>
              </div>
              <p className="truncate text-[12.5px] text-rc-ink3">
                {captureLineMeta(typeLabel, accountName, formatCaptureDateTime(item.postedAt))}
              </p>
              {warning && !transferPairOf(item) && <p className="mt-1 text-[12.5px] font-medium text-rc-amber">{warning}</p>}
              {needsBillCheck(item) && <p className="mt-1 text-[12.5px] font-medium text-rc-amber">{st('statementCaptureBillWarning')}</p>}
              {adjust ? (
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => void handleKeep(item)}
                  className={`${TOUCH} flex-1 rounded-xl border border-rc-line px-3 text-sm font-medium text-rc-ink2 disabled:opacity-50`}
                >
                  {ax('appBadKeep')}
                </button>
                {fix && (
                  <button
                    type="button"
                    disabled={!canEdit || busy}
                    onClick={() => setAdjusting(item)}
                    className={`${TOUCH} flex-1 rounded-xl bg-rc-accent px-3 text-sm font-semibold text-rc-onAccent disabled:opacity-50`}
                  >
                    {ax(fix.key, fix.vars)}
                  </button>
                )}
              </div>
              ) : savings ? (
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => void handleDismiss(item)}
                  aria-label={st('statementCaptureDismissAria', { desc })}
                  className={`${TOUCH} flex-1 rounded-xl border border-rc-line px-3 text-sm font-medium text-rc-ink2 disabled:opacity-50`}
                >
                  {st('statementCaptureDismiss')}
                </button>
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => void handleConfirmSavings(item)}
                  aria-label={st('statementCaptureActionAria', { action: ax('appSavConfirm'), desc })}
                  className={`${TOUCH} flex-1 rounded-xl bg-rc-accent px-3 text-sm font-semibold text-rc-onAccent disabled:opacity-50`}
                >
                  {ax('appSavConfirm')}
                </button>
              </div>
              ) : transferPairOf(item) ? (
                <div className="mt-2">
                  <CaptureTransferBlock
                    item={item}
                    accounts={transferAccountsList}
                    canEdit={canEdit}
                    busy={busy || confirmTransfer.isPending}
                    onConfirm={(body) => void handleConfirmTransfer(item, body)}
                    onDismissBoth={() => void handleDismissBoth(item)}
                    onDismissOne={() => void handleDismiss(item)}
                  />
                </div>
              ) : (
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => void handleDismiss(item)}
                  aria-label={st('statementCaptureDismissAria', { desc })}
                  className={`${TOUCH} flex-1 rounded-xl border border-rc-line px-3 text-sm font-medium text-rc-ink2 disabled:opacity-50`}
                >
                  {st('statementCaptureDismiss')}
                </button>
                {canSplit && (
                  <button
                    type="button"
                    disabled={!canEdit || busy}
                    onClick={() => setEditing(item)}
                    aria-label={st('statementCaptureSplitAria', { desc })}
                    className={`${TOUCH} flex-1 rounded-xl border border-rc-line px-3 text-sm font-medium text-rc-ink disabled:opacity-50`}
                  >
                    {st('statementCaptureSplit')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => void handleConfirm(item)}
                  aria-label={st('statementCaptureActionAria', { action: investment ? st('statementCapturePostInvestment') : oneTap ? st('statementCapturePost') : st('statementCaptureComplete'), desc })}
                  className={`${TOUCH} flex-1 rounded-xl bg-rc-accent px-3 text-sm font-semibold text-rc-onAccent disabled:opacity-50`}
                >
                  {investment || oneTap ? st('statementCapturePost') : st('statementCaptureComplete')}
                </button>
              </div>
              )}
            </li>
          );
        })}
      </ul>

      {footer && (
        // The text sits centred in its 44 px target; the -mb-3 takes the target's empty half-line off the bottom,
        // so the space under the text equals the box's side padding (16 px), as it does without this line.
        <div className="-mb-3.5 mt-1">{footer}</div>
      )}

      <InvestmentCaptureDialog item={investing} householdId={householdId} onClose={() => setInvesting(null)} />
      <BankAdjustDialog item={adjusting} householdId={householdId} onClose={() => setAdjusting(null)} />
      <SavingsDismissDialog item={dismissingSavings} householdId={householdId} onClose={() => setDismissingSavings(null)} />

      {editing && householdId && (
        <CaptureConfirmModal item={editing} householdId={householdId} onDone={() => setEditing(null)} onClose={() => setEditing(null)} />
      )}
    </section>
  );
};

export default MobileCaptureBox;
