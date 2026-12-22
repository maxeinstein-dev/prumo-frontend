import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Pencil, Trash2, HandCoins, UserCheck } from 'lucide-react';
import { useDeletePerson, useDeleteSettlement, usePersonMonths, usePersonSettlements, useUpdatePerson, useUpdateSettlementMonth } from '../../hooks/api/usePeople';
import type { LedgerEntry, Person, PersonBalance } from '../../hooks/api/usePeople';
import { useToastContext } from '../../context/ToastContext';
import { useCurrency } from '../../context/CurrencyContext';
import { formatCurrency } from '../../utils/format';
import { describeInstallment } from '../../utils/installmentScreens';
import SettlementUndoPanel from './SettlementUndoPanel';
import { usePeopleTx } from '../../utils/peopleTexts';
import { payerLedgerLink } from '../../utils/payerExpense';
import { monthLabel } from '../../utils/mobileShell';
import { balanceFigures, balanceSentence, balanceSentenceIn, balanceStatus, ledgerKindLabel, moneyText, monthStatus, personMeFailureMessage, reaisToCents, settlementMonths, signedMoneyText } from '../../utils/people';
import { BOX_CLS, BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, BTN_SECONDARY_SM, Chip, ERROR_CLS, H4_CLS, INPUT_CLS, LINK_CLS, MUTED_CLS, fmtDate, getErrorMessage } from './ui';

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

/** The person's detail: what is owed of the month, actions and the months (value and state; a tap shows the entries). */
const PersonDetail = ({ householdId, person, balance, balanceKnown = true, canEdit, onEdit, onSettle, onDeleted }: PersonDetailProps) => {
  const tx = usePeopleTx();
  const { success, error: showError } = useToastContext();
  const { baseCurrency } = useCurrency();
  const money = (cents: number): string => formatCurrency(cents / 100, baseCurrency);

  const months = usePersonMonths(householdId, person.id);
  const updateMonth = useUpdateSettlementMonth();
  const deletePerson = useDeletePerson();
  const deleteSettlement = useDeleteSettlement();
  // Where the entry of each settlement came from (the months do not say): decides what the undo offers
  const settlements = usePersonSettlements(householdId, person.id);
  const updatePerson = useUpdatePerson();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [undoId, setUndoId] = useState<string | null>(null);
  // P47 #10: the four values of the balance with her, behind the balance line
  const [figuresOpen, setFiguresOpen] = useState(false);
  const figuresId = useId();
  const [futureOpen, setFutureOpen] = useState(false);
  const futureId = useId();
  const [previousOpen, setPreviousOpen] = useState(false);
  const previousId = useId();
  const listId = useId();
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

  const entries = useMemo<LedgerEntry[]>(() => months.data?.flatMap((m) => m.entries) ?? [], [months.data]);
  const undoEntry = canEdit && undoId ? entries.find((entry) => entry.kind === 'settlement' && entry.id === undoId) : undefined;
  // The number is what is owed of the month; what was left before and what comes after are one line each, explained with a tap
  const figures = balance ? balanceFigures(balance) : null;
  const status = balanceStatus(figures?.balance ?? 0);
  const monthText = figures?.month ? monthLabel(figures.month) : null;
  const futureCents = reaisToCents(figures?.future ?? 0);
  const previousCents = reaisToCents(figures?.previous ?? 0);

  // One month open at a time: the one of the header (or the newest) until the user taps. undefined = no tap yet, null = closed.
  const headerMonth = figures?.month ?? null;
  const [tapped, setTapped] = useState<string | null | undefined>(undefined);
  const [laterShown, setLaterShown] = useState(false);
  const [movingId, setMovingId] = useState<string | null>(null);
  useEffect(() => {
    setTapped(undefined);
    setLaterShown(false);
    setMovingId(null);
  }, [headerMonth]);
  const all = months.data ?? [];
  const later = headerMonth ? all.filter((m) => m.month > headerMonth).length : 0;
  const listed = headerMonth && !laterShown ? all.filter((m) => m.month <= headerMonth) : all;
  const openMonth = tapped === undefined ? headerMonth ?? listed[0]?.month ?? null : tapped;

  const handleMove = async (id: string, competenceMonth: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await updateMonth.mutateAsync({ settlementId: id, competenceMonth });
      setMovingId(null);
      setTapped(competenceMonth);
      success(tx('pplDetSettleMonthDone'));
    } catch (err: unknown) {
      showError(getErrorMessage(err, tx('pplDetSettleMonthErr')));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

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

  const renderEntry = (entry: LedgerEntry, month: string) => {
    const signedCents = reaisToCents(entry.signed);
    const description = describeInstallment(entry.description, entry.installmentNumber, entry.totalInstallments);
    const date = fmtDate(entry.date);
    const moveId = `settle-month-${entry.id}`;
    return (
      <li key={`${entry.kind}-${entry.id}`} data-entry={entry.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
        <div className="min-w-0">
          <p className="truncate text-gray-900 dark:text-white" title={description}>{description}</p>
          <p className={`text-xs ${MUTED_CLS}`}>
            {date} · {ledgerKindLabel(entry)}
            {entry.source === 'import' && <span className="ml-1"><Chip tone="gray" title={tx('pplDetImportedTitle')}>{tx('pplDetImported')}</Chip></span>}
          </p>
          {entry.note && <p className={`truncate text-xs ${MUTED_CLS}`} title={entry.note}>{entry.note}</p>}
          {payerLedgerLink(entry) && <a href={payerLedgerLink(entry) ?? undefined} className={`text-xs ${LINK_CLS}`}>{tx('pplPayLedgerOpen')}</a>}
          {entry.kind === 'settlement' && canEdit && undoId !== entry.id && (
            <div className="flex flex-wrap gap-x-4">
              <button type="button" onClick={() => setMovingId(movingId === entry.id ? null : entry.id)} disabled={busy} aria-expanded={movingId === entry.id}
                className={`inline-flex min-h-[44px] items-center text-xs ${LINK_CLS}`} aria-label={tx('pplDetSettleMonthOf', { date })}>{tx('pplDetSettleMonth')}</button>
              <button type="button" onClick={() => openUndo(entry.id)} disabled={busy} className={`inline-flex min-h-[44px] items-center text-xs ${LINK_CLS}`}
                aria-label={tx('pplDetUndoSettlementOf', { date })}>{tx('pplDetUndoSettlement')}</button>
            </div>
          )}
          {canEdit && movingId === entry.id && (
            <div className="pb-1">
              <label htmlFor={moveId} className={`text-xs ${MUTED_CLS}`}>{tx('pplSetMonth')}</label>
              <select id={moveId} value={month} disabled={busy} className={INPUT_CLS} onChange={(e) => void handleMove(entry.id, e.target.value)}>
                {settlementMonths(all.map((m) => m.month), [entry.date.slice(0, 7), ...(headerMonth ? [headerMonth] : [])]).map((key) => <option key={key} value={key}>{monthLabel(key)}</option>)}
              </select>
            </div>
          )}
        </div>
        <p className={`flex-none whitespace-nowrap text-right ${signedCents >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
          <span className="sr-only">{tx('pplDetColAmount')}: </span>{signedMoneyText(signedCents)}
        </p>
      </li>
    );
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
              {balanceSentenceIn(person.name, figures.balance, monthText)}
            </button>
          ) : balanceKnown ? (
            <p className={`mt-2 text-base ${BALANCE_TONE[status.kind]}`}>{balanceSentence(person.name, 0)}</p>
          ) : null}
          {monthText !== null && previousCents !== 0 && (
            <>
              <button type="button" onClick={() => setPreviousOpen((v) => !v)} aria-expanded={previousOpen} aria-controls={previousOpen ? previousId : undefined} data-testid="person-previous-toggle"
                className={`block min-h-[44px] text-left text-sm ${MUTED_CLS}`}>
                {tx('pplDetPrevious', { amount: previousCents < 0 ? signedMoneyText(previousCents) : moneyText(previousCents) })}
              </button>
              {previousOpen && <p id={previousId} className={`max-w-prose text-sm ${MUTED_CLS}`}>{tx('pplDetPreviousHint', { month: monthText, sentence: balanceSentence(person.name, previousCents / 100) })}</p>}
            </>
          )}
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
        <h3 className={H4_CLS}>{tx('pplDetByMonth')}</h3>
        {months.isLoading && <p className={`text-sm ${MUTED_CLS}`} role="status">{tx('pplDetLoading')}</p>}
        {months.isError && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className={ERROR_CLS}>{getErrorMessage(months.error, tx('pplDetErrLedger'))}</p>
            <button type="button" onClick={() => void months.refetch()} className={BTN_SECONDARY_SM}>{tx('pplDetRetry')}</button>
          </div>
        )}
        {!months.isLoading && !months.isError && all.length === 0 && (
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
        {!laterShown && later > 0 && (
          <button type="button" onClick={() => setLaterShown(true)} className={`inline-flex min-h-[44px] items-center text-sm ${LINK_CLS}`}>{tx('pplDetLaterMonths', { count: later })}</button>
        )}
        {listed.length > 0 && (
          <ul className="divide-y divide-gray-100 rounded-md border border-gray-100 dark:divide-gray-800 dark:border-gray-800">
            {listed.map((m) => {
              const open = openMonth === m.month;
              const monthBalance = balanceStatus(m.balance);
              const panelId = `${listId}-${m.month}`;
              return (
                <li key={m.month}>
                  <button type="button" data-month={m.month} onClick={() => setTapped(open ? null : m.month)} aria-expanded={open} aria-controls={open ? panelId : undefined}
                    className="flex min-h-[44px] w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm">
                    <span className="min-w-0">
                      <span className="block text-gray-900 dark:text-white">{monthLabel(m.month)}</span>
                      <span className={`block text-xs ${MUTED_CLS}`}>{monthStatus(m.balance)}</span>
                    </span>
                    <span className="flex flex-none items-center gap-2">
                      <span className={`whitespace-nowrap ${BALANCE_TONE[monthBalance.kind]}`}>{moneyText(monthBalance.cents)}</span>
                      <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </span>
                  </button>
                  {open && (
                    // P47 #10: one line per entry at every width: the name, then the date and the kind; the amount
                    <ul id={panelId} className="divide-y divide-gray-100 border-t border-gray-100 bg-gray-50/60 pl-3 dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-800/30">
                      {m.entries.map((entry) => renderEntry(entry, m.month))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};

export default PersonDetail;
