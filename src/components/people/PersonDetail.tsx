import { useMemo, useRef, useState } from 'react';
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
import { balanceSentence, balanceStatus, ledgerKindLabel, personMeFailureMessage, reaisToCents, signedMoneyText } from '../../utils/people';
import {
  BOX_CLS, BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, BTN_SECONDARY_SM, Chip, ERROR_CLS, H4_CLS, LINK_CLS, MUTED_CLS, TABLE_WRAP_CLS, TBODY_CLS, TD_CLS, TH_CLS,
  THEAD_ROW_CLS, fmtDate, getErrorMessage,
} from './ui';

interface PersonDetailProps {
  householdId: string | undefined;
  person: Person;
  /** Null for a person the balances endpoint leaves out (inactive with a zero balance). */
  balance: PersonBalance | null;
  canEdit: boolean;
  onEdit: (person: Person) => void;
  onSettle: (person: Person) => void;
  /** The person is gone (204): the page stops showing her. */
  onDeleted: () => void;
}

const BALANCE_TONE = { 'owes-me': 'text-green-600 dark:text-green-400', 'i-owe': 'text-red-600 dark:text-red-400', settled: 'text-gray-600 dark:text-gray-400' } as const;

/** The person's detail: balance, actions and the ledger (cursor pages, running balance). */
const PersonDetail = ({ householdId, person, balance, canEdit, onEdit, onSettle, onDeleted }: PersonDetailProps) => {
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
  const balanceValue = balance?.balance ?? 0;
  const status = balanceStatus(balanceValue);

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
          <p className={`mt-2 text-base ${BALANCE_TONE[status.kind]}`}>{balanceSentence(person.name, balanceValue)}</p>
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

      {balance && (
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          {([
            [tx('pplDetTheirShares'), balance.owedToMe],
            [tx('pplDetYourShares'), balance.iOwe],
            [tx('pplDetTheyPaidYou'), balance.received],
            [tx('pplDetYouPaid'), balance.paid],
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
          <div className={TABLE_WRAP_CLS}>
            <table className="stack-table w-full text-sm">
              <thead>
                <tr className={THEAD_ROW_CLS}>
                  <th className={TH_CLS}>{tx('pplDetColDate')}</th>
                  <th className={TH_CLS}>{tx('pplDetColDescription')}</th>
                  <th className={TH_CLS}>{tx('pplDetColType')}</th>
                  <th className={`${TH_CLS} text-right`}>{tx('pplDetColAmount')}</th>
                  <th className={`${TH_CLS} text-right`}>{tx('pplDetColBalance')}</th>
                  <th className={TH_CLS} aria-label={tx('pplDetColActions')} />
                </tr>
              </thead>
              <tbody className={TBODY_CLS}>
                {entries.map((entry) => {
                  const signedCents = reaisToCents(entry.signed);
                  const after = balanceStatus(entry.balanceAfter);
                  return (
                    <tr key={`${entry.kind}-${entry.id}`} data-entry={entry.id}>
                      <td data-label={tx('pplDetColDate')} className={`${TD_CLS} whitespace-nowrap ${MUTED_CLS}`}>{fmtDate(entry.date)}</td>
                      <td data-label={tx('pplDetColDescription')} className={`${TD_CLS} max-w-[280px]`}>
                        <p className="truncate" title={describeInstallment(entry.description, entry.installmentNumber, entry.totalInstallments)}>{describeInstallment(entry.description, entry.installmentNumber, entry.totalInstallments)}</p>
                        {entry.kind === 'share' && entry.transactionAmount !== null && (
                          <p className={`text-xs ${MUTED_CLS}`}>{tx('pplDetOfAmount', { amount: money(reaisToCents(entry.transactionAmount)) })}</p>
                        )}
                        {entry.note && <p className={`text-xs ${MUTED_CLS} truncate`} title={entry.note}>{entry.note}</p>}
                        {payerLedgerLink(entry) && <a href={payerLedgerLink(entry) ?? undefined} className={`text-xs ${LINK_CLS}`}>{tx('pplPayLedgerOpen')}</a>}
                      </td>
                      <td data-label={tx('pplDetColType')} className={`${TD_CLS} whitespace-nowrap`}>
                        {ledgerKindLabel(entry)}
                        {entry.source === 'import' && <span className="ml-1"><Chip tone="gray" title={tx('pplDetImportedTitle')}>{tx('pplDetImported')}</Chip></span>}
                      </td>
                      <td data-label={tx('pplDetColAmount')} className={`${TD_CLS} whitespace-nowrap text-right ${signedCents >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                        {signedMoneyText(signedCents)}
                      </td>
                      <td data-label={tx('pplDetColBalance')} className={`${TD_CLS} whitespace-nowrap text-right`} title={balanceSentence(person.name, entry.balanceAfter)}>
                        <span className={BALANCE_TONE[after.kind]}>{signedMoneyText(reaisToCents(entry.balanceAfter))}</span>
                      </td>
                      <td data-stack-skip className={`${TD_CLS} whitespace-nowrap text-right`}>
                        {entry.kind === 'settlement' && canEdit && undoId !== entry.id && (
                          <button type="button" onClick={() => openUndo(entry.id)} disabled={busy} className={LINK_CLS}
                            aria-label={tx('pplDetUndoSettlementOf', { date: fmtDate(entry.date) })}>{tx('pplDetUndoSettlement')}</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
