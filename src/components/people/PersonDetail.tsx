import { useId, useMemo, useRef, useState } from 'react';
import { Pencil, Trash2, HandCoins, UserCheck } from 'lucide-react';
import { useDeletePerson, useDeleteSettlement, usePersonLedger, usePersonSettlements, useUpdatePerson } from '../../hooks/api/usePeople';
import type { LedgerEntry, Person, PersonBalance } from '../../hooks/api/usePeople';
import { useToastContext } from '../../context/ToastContext';
import { useCurrency } from '../../context/CurrencyContext';
import { formatCurrency } from '../../utils/format';
import { describeInstallment } from '../../utils/installmentScreens';
import SettlementUndoPanel from './SettlementUndoPanel';
import { usePeopleTx } from '../../utils/peopleTexts';
import { payerLedgerLink } from '../../utils/payerExpense';
import { monthLabel } from '../../utils/mobileShell';
import { balanceFigures, balanceSentence, balanceSentenceUntil, balanceStatus, ledgerKindLabel, moneyText, personMeFailureMessage, reaisToCents, signedMoneyText } from '../../utils/people';
import { BOX_CLS, BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, BTN_SECONDARY_SM, Chip, ERROR_CLS, H4_CLS, LINK_CLS, MUTED_CLS, fmtDate, getErrorMessage } from './ui';

interface PersonDetailProps {
  householdId: string | undefined;
  person: Person;
  /** Null for a person the balances endpoint leaves out (inactive with a zero balance). */
  balance: PersonBalance | null;
  /** False while the balances did not load: then nothing is said about hers. */
  balanceKnown?: boolean;
  canEdit: boolean;
  onEdit: (person: Person) => void;
  onSettle: (person: Person) => void;
  /** The person is gone (204): the page stops showing her. */
  onDeleted: () => void;
}

const BALANCE_TONE = { 'owes-me': 'text-green-600 dark:text-green-400', 'i-owe': 'text-red-600 dark:text-red-400', settled: 'text-gray-600 dark:text-gray-400' } as const;

/** The person's detail: balance, actions and the ledger (cursor pages, running balance). */
const PersonDetail = ({ householdId, person, balance, balanceKnown = true, canEdit, onEdit, onSettle, onDeleted }: PersonDetailProps) => {
  const tx = usePeopleTx();
  const { success, error: showError } = useToastContext();
  const { baseCurrency } = useCurrency();
  const money = (cents: number): string => formatCurrency(cents / 100, baseCurrency);

  const ledger = usePersonLedger(householdId, person.id);
  const deletePerson = useDeletePerson();
  const deleteSettlement = useDeleteSettlement();
  // Where the entry of each settlement came from (the ledger does not say): decides what the undo offers
  const settlements = usePersonSettlements(householdId, person.id);
  const updatePerson = useUpdatePerson();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [undoId, setUndoId] = useState<string | null>(null);
  // P47 #10: the four values of the balance with her, behind the balance line
  const [figuresOpen, setFiguresOpen] = useState(false);
  const figuresId = useId();
  const [futureOpen, setFutureOpen] = useState(false);
  const futureId = useId();
  // When the undo confirmation opened: the settlements list (and the origin it carries) must be read after that
  const [undoOpenedAt, setUndoOpenedAt] = useState(0);
  const openUndo = (id: string) => {
    setUndoOpenedAt(Date.now());
    setUndoId(id);
    void settlements.refetch();
  };
  const undoFreshness: 'loading' | 'ready' | 'failed' = settlements.isFetching ? 'loading'
    : settlements.isError ? 'failed'
      : settlements.dataUpdatedAt < undoOpenedAt ? 'loading' : 'ready';
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const entries = useMemo<LedgerEntry[]>(() => ledger.data?.pages.flatMap((page) => page.data) ?? [], [ledger.data]);
  const undoEntry = canEdit && undoId ? entries.find((entry) => entry.kind === 'settlement' && entry.id === undoId) : undefined;
  const total = ledger.data?.pages[ledger.data.pages.length - 1]?.pagination.total;
  // The number is what is owed up to the month; what comes after is one line, explained with a tap
  const figures = balance ? balanceFigures(balance) : null;
  const status = balanceStatus(figures?.balance ?? 0);
  const monthText = figures?.month ? monthLabel(figures.month) : null;
  const futureCents = reaisToCents(figures?.future ?? 0);

  // "Este sou eu": links this person to the logged user. She leaves the list (she is "you" now), so the page stops showing her.
  const handleThisIsMe = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await updatePerson.mutateAsync({ id: person.id, isMe: true });
      success(tx('pplDetThisIsMeDone'));
      onDeleted();
    } catch (err: unknown) {
      showError(personMeFailureMessage(err));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await deletePerson.mutateAsync(person.id);
      setConfirmingDelete(false);
      if (result.deleted) {
        success(tx('pplDetDeleted'));
        onDeleted();
      } else {
        success(tx('pplDetDeactivated'));
      }
    } catch (err: unknown) {
      showError(getErrorMessage(err, tx('pplDetErrDelete')));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleUndo = async (id: string, deleteTransaction: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await deleteSettlement.mutateAsync({ settlementId: id, householdId, deleteTransaction });
      setUndoId(null);
      success(tx(deleteTransaction ? 'pplDetUndoneWithEntry' : 'pplDetUndone'));
    } catch (err: unknown) {
      showError(getErrorMessage(err, tx('pplDetErrUndo')));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <section aria-label={tx('pplDetStatementOf', { name: person.name })} className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-light tracking-tight text-gray-900 dark:text-white truncate">{person.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {!person.isActive && <Chip tone="gray">{tx('pplDetInactive')}</Chip>}
            {person.aliases.map((alias) => <Chip key={alias} tone="blue" title={tx('pplDetNickname')}>{alias}</Chip>)}
          </div>
          {/* P47 #10: the balance with her in one line; the four values behind it open with a tap */}
          {balance && figures ? (
            <button type="button" onClick={() => setFiguresOpen((v) => !v)} aria-expanded={figuresOpen} aria-controls={figuresOpen ? figuresId : undefined} data-testid="person-balance-toggle"
              className={`mt-2 min-h-[44px] text-left text-base ${BALANCE_TONE[status.kind]}`}>
              {balanceSentenceUntil(person.name, figures.balance, monthText)}
            </button>
          ) : balanceKnown ? (
            <p className={`mt-2 text-base ${BALANCE_TONE[status.kind]}`}>{balanceSentence(person.name, 0)}</p>
          ) : null}
          {balance && monthText !== null && futureCents !== 0 && (
            <>
              <button type="button" onClick={() => setFutureOpen((v) => !v)} aria-expanded={futureOpen} aria-controls={futureOpen ? futureId : undefined} data-testid="person-future-toggle"
                className={`block min-h-[44px] text-left text-sm ${MUTED_CLS}`}>
                {tx('pplDetFuture', { amount: futureCents < 0 ? signedMoneyText(futureCents) : moneyText(futureCents) })}
              </button>
              {futureOpen && (
                <p id={futureId} className={`max-w-prose text-sm ${MUTED_CLS}`}>
                  {tx('pplDetFutureHint', { month: monthText, sentence: balanceSentence(person.name, balance.balance) })}
                </p>
              )}
            </>
          )}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onSettle(person)} disabled={busy} className={BTN_PRIMARY}>
              <HandCoins className="h-4 w-4 mr-2" aria-hidden="true" />
              {tx('pplDetRegisterSettlement')}
            </button>
            <button type="button" onClick={() => onEdit(person)} disabled={busy} className={BTN_SECONDARY}>
              <Pencil className="h-4 w-4 mr-2" aria-hidden="true" />
              {tx('pplDetEdit')}
            </button>
            <button type="button" onClick={() => void handleThisIsMe()} disabled={busy} className={BTN_SECONDARY}>
              <UserCheck className="h-4 w-4 mr-2" aria-hidden="true" />
              {tx('pplDetThisIsMe')}
            </button>
            <button type="button" onClick={() => setConfirmingDelete(true)} disabled={busy} className={BTN_SECONDARY}>
              <Trash2 className="h-4 w-4 mr-2" aria-hidden="true" />
              {tx('pplDetDelete')}
            </button>
          </div>
        )}
      </div>

      {confirmingDelete && (
        <div role="alertdialog" aria-label={tx('pplDetConfirmDelete')} className={BOX_CLS}>
          <p className="text-sm text-gray-900 dark:text-white">{tx('pplDetDeleteQuestion', { name: person.name })}</p>
          <p className={`text-xs ${MUTED_CLS}`}>{tx('pplDetDeleteHint')}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void handleDelete()} disabled={busy} className={BTN_DANGER}>{busy ? tx('pplDetDeleting') : tx('pplDetDelete')}</button>
            <button type="button" onClick={() => setConfirmingDelete(false)} disabled={busy} className={BTN_SECONDARY}>{tx('pplDetCancel')}</button>
          </div>
        </div>
      )}

      {figures && figuresOpen && (
        <dl id={figuresId} className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          {([
            [tx('pplDetTheirShares'), figures.owedToMe],
            [tx('pplDetYourShares'), figures.iOwe],
            [tx('pplDetTheyPaidYou'), figures.received],
            [tx('pplDetYouPaid'), figures.paid],
          ] as const).map(([label, value]) => (
            <div key={label}>
              <dt className={`text-xs ${MUTED_CLS}`}>{label}</dt>
              <dd className="font-medium text-gray-900 dark:text-white">{money(reaisToCents(value))}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="space-y-2">
        <h3 className={H4_CLS}>{tx('pplDetStatement')}</h3>
        {ledger.isLoading && <p className={`text-sm ${MUTED_CLS}`} role="status">{tx('pplDetLoading')}</p>}
        {ledger.isError && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className={ERROR_CLS}>{getErrorMessage(ledger.error, tx('pplDetErrLedger'))}</p>
            <button type="button" onClick={() => void ledger.refetch()} className={BTN_SECONDARY_SM}>{tx('pplDetRetry')}</button>
          </div>
        )}
        {!ledger.isLoading && !ledger.isError && entries.length === 0 && (
          <p className={`text-sm ${MUTED_CLS}`}>{tx('pplDetEmpty')}</p>
        )}
        {undoEntry && (
          <SettlementUndoPanel
            key={undoEntry.id}
            householdId={householdId}
            transactionId={undoEntry.transactionId}
            origin={settlements.data?.find((settlement) => settlement.id === undoEntry.id)?.transactionOrigin}
            amountText={money(Math.abs(reaisToCents(undoEntry.transactionAmount ?? undoEntry.amount)))}
            freshness={undoFreshness}
            busy={busy}
            label={tx('pplDetUndoSettlementOf', { date: fmtDate(undoEntry.date) })}
            onConfirm={(deleteTransaction) => void handleUndo(undoEntry.id, deleteTransaction)}
            onCancel={() => setUndoId(null)}
          />
        )}
        {entries.length > 0 && (
          // P47 #10: one line per entry at every width: the name, then the date and the kind; the amount and, small,
          // the balance after it
          <ul className="divide-y divide-gray-100 rounded-md border border-gray-100 dark:divide-gray-800 dark:border-gray-800">
            {entries.map((entry) => {
              const signedCents = reaisToCents(entry.signed);
              const after = balanceStatus(entry.balanceAfter);
              const description = describeInstallment(entry.description, entry.installmentNumber, entry.totalInstallments);
              return (
                <li key={`${entry.kind}-${entry.id}`} data-entry={entry.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate text-gray-900 dark:text-white" title={description}>{description}</p>
                    <p className={`text-xs ${MUTED_CLS}`}>
                      {fmtDate(entry.date)} · {ledgerKindLabel(entry)}
                      {entry.source === 'import' && <span className="ml-1"><Chip tone="gray" title={tx('pplDetImportedTitle')}>{tx('pplDetImported')}</Chip></span>}
                    </p>
                    {entry.note && <p className={`truncate text-xs ${MUTED_CLS}`} title={entry.note}>{entry.note}</p>}
                    {payerLedgerLink(entry) && <a href={payerLedgerLink(entry) ?? undefined} className={`text-xs ${LINK_CLS}`}>{tx('pplPayLedgerOpen')}</a>}
                    {entry.kind === 'settlement' && canEdit && undoId !== entry.id && (
                      <button type="button" onClick={() => openUndo(entry.id)} disabled={busy} className={`inline-flex min-h-[44px] items-center text-xs ${LINK_CLS}`}
                        aria-label={tx('pplDetUndoSettlementOf', { date: fmtDate(entry.date) })}>{tx('pplDetUndoSettlement')}</button>
                    )}
                  </div>
                  <div className="flex-none text-right">
                    <p className={`whitespace-nowrap ${signedCents >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                      <span className="sr-only">{tx('pplDetColAmount')}: </span>{signedMoneyText(signedCents)}
                    </p>
                    <p className={`whitespace-nowrap text-xs ${BALANCE_TONE[after.kind]}`} title={balanceSentence(person.name, entry.balanceAfter)}>
                      <span className="sr-only">{tx('pplDetColBalance')}: </span><span data-balance>{signedMoneyText(reaisToCents(entry.balanceAfter))}</span>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {entries.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            {ledger.hasNextPage && (
              <button type="button" onClick={() => void ledger.fetchNextPage()} disabled={ledger.isFetchingNextPage} className={BTN_SECONDARY_SM}>
                {ledger.isFetchingNextPage ? tx('pplDetLoading') : tx('pplDetLoadMore')}
              </button>
            )}
            <span className={`text-xs ${MUTED_CLS}`}>
              {total !== undefined ? tx('pplDetShowing', { shown: entries.length, total }) : tx('pplDetLoaded', { shown: entries.length })}
            </span>
            {ledger.isFetchNextPageError && <span role="alert" className={ERROR_CLS}>{tx('pplDetErrMore')}</span>}
          </div>
        )}
      </div>
    </section>
  );
};

export default PersonDetail;
