import { useEffect, useMemo, useRef, useState } from 'react';
import MoneyInput from '../MoneyInput';
import { moneyPlaceholder } from '../../utils/moneyField';
import { HandCoins } from 'lucide-react';
import { useAccounts } from '../../hooks/api/useAccounts';
import { useTransactions } from '../../hooks/api/useTransactions';
import { CategoryType } from '../../lib/enums';
import { loadSettlementAccount, saveSettlementAccount, useCreateSettlement, usePersonMonths } from '../../hooks/api/usePeople';
import type { Person, SettlementDirection } from '../../hooks/api/usePeople';
import { useToastContext } from '../../context/ToastContext';
import { useCurrency } from '../../context/CurrencyContext';
import { formatCurrency } from '../../utils/format';
import { monthLabel } from '../../utils/mobileShell';
import {
  SETTLEMENT_DIRECTION_LABEL, balanceAfterSettlement, balanceSentence, balanceSentenceIn, buildSettlementInput, defaultSettlementDescription, defaultSettlementDraft,
  formatCentsInput, reaisToCents, settlementAccounts, settlementMonths, suggestSettlement, validateSettlement,
} from '../../utils/people';
import type { SettlementDraft, SettlementMode } from '../../utils/people';
import { shareFailureMessage } from '../../utils/people';
import { usePeopleTx } from '../../utils/peopleTexts';
import {
  BTN_PRIMARY, BTN_SECONDARY, DialogShell, ERROR_CLS, INPUT_CLS, LABEL_CLS, LINK_CLS, MUTED_CLS, fmtDate, todayIso,
} from './ui';

type TxFn = ReturnType<typeof usePeopleTx>;
const modesOf = (tx: TxFn): Array<{ value: SettlementMode; label: (direction: SettlementDirection) => string }> => [
  { value: 'create', label: (d) => (d === 'RECEIVED' ? tx('pplSetModeCreateIncome') : tx('pplSetModeCreateExpense')) },
  { value: 'link', label: (d) => (d === 'RECEIVED' ? tx('pplSetModeLinkIncome') : tx('pplSetModeLinkExpense')) },
  { value: 'none', label: () => tx('pplSetModeNone') },
];

interface SettlementDialogProps {
  open: boolean;
  onClose: () => void;
  householdId: string | undefined;
  person: Person | null;
  /** The person's balance in `month`, in reais (> 0: she owes me); the suggested amount. */
  balance: number;
  /** The month on the screen (YYYY-MM), where the question "which month" starts; null when the balance is the whole one. */
  month?: string | null;
}

/** "Registrar acerto": which month it is about, with the balance of that month as the amount; creates the real transaction, links one, or just records it. */
const SettlementDialog = ({ open, onClose, householdId, person, balance: startBalance, month = null }: SettlementDialogProps) => {
  const tx = usePeopleTx();
  const { success, error: showError } = useToastContext();
  const { baseCurrency } = useCurrency();
  const money = (cents: number): string => formatCurrency(cents / 100, baseCurrency);

  const { data: accountsData } = useAccounts({ householdId: householdId ?? '' });
  const accounts = useMemo(() => settlementAccounts(accountsData?.accounts ?? []), [accountsData]);
  const createMutation = useCreateSettlement();
  const { data: months } = usePersonMonths(householdId, person?.id, open && month !== null);

  const [draft, setDraft] = useState<SettlementDraft | null>(null);
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);
  // The description follows the direction until the user types their own.
  const descriptionEditedRef = useRef(false);
  // The amount and the direction follow the month until the user touches either.
  const amountEditedRef = useRef(false);
  const accountPickedRef = useRef(false);
  const personRef = useRef(person);
  personRef.current = person;
  // What is owed of the month chosen: the list of months has it; until it arrives, the one of the month on the screen
  const balanceOf = (key: string | undefined): number => {
    if (!key || (!months && key === month)) return startBalance;
    return months?.find((m) => m.month === key)?.balance ?? 0;
  };
  const balance = balanceOf(draft?.month);
  const startRef = useRef({ balance: startBalance, month });
  startRef.current = { balance: startBalance, month };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Every opening starts over with the balance as the suggestion.
  useEffect(() => {
    const current = personRef.current;
    if (!open || !current) return;
    descriptionEditedRef.current = false;
    amountEditedRef.current = false;
    accountPickedRef.current = false;
    // Creating the real transaction is the default mode, but on NO account until the user picks one (or the one used
    // last time in this household comes back): money is never booked on a guess.
    const start = startRef.current;
    setDraft({ ...defaultSettlementDraft(current, start.balance, todayIso(), ''), mode: 'create', ...(start.month && { month: start.month }) });
    setSearchText(current.name);
    setDebouncedSearch(current.name);
    setFormError(null);
  }, [open, person?.id]);

  // The account: only the one used last time in this household, when it still exists. Looked up once per opening, so
  // choosing "Selecione a conta" afterwards is respected (the button then asks for an account).
  useEffect(() => {
    if (!open) accountPickedRef.current = false;
  }, [open]);
  useEffect(() => {
    if (!open || !draft || accountPickedRef.current || accounts.length === 0) return;
    accountPickedRef.current = true;
    const remembered = loadSettlementAccount(householdId);
    if (!accounts.some((a) => a.id === remembered)) return;
    setDraft((d) => (d && !d.accountId ? { ...d, accountId: remembered } : d));
  }, [open, draft, accounts, householdId]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchText), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const linking = open && draft?.mode === 'link';
  const { data: candidatesData, isFetching: loadingCandidates } = useTransactions({
    householdId: linking ? householdId : undefined,
    type: draft?.direction === 'PAID' ? CategoryType.EXPENSE : CategoryType.INCOME,
    search: debouncedSearch.trim() || undefined,
    limit: 25,
  });
  const candidates = useMemo(() => (linking ? (candidatesData?.data ?? []) : []), [linking, candidatesData]);

  // The transaction to link is whatever the user sees chosen: after a new search a candidate that is no longer offered
  // is not chosen any more (the select would show "Selecione" while a hidden id still went in the request).
  const chosen = draft && candidates.some((c) => c.id === draft.transactionId) ? draft.transactionId : '';
  const effective = useMemo(() => (draft ? { ...draft, transactionId: draft.mode === 'link' ? chosen : '' } : null), [draft, chosen]);
  const check = effective ? validateSettlement(effective) : null;
  const amountCents = check?.amountCents ?? null;
  const balanceCents = reaisToCents(balance);
  const selectedCandidate = chosen ? candidates.find((c) => c.id === chosen) : undefined;
  const candidateCents = selectedCandidate ? reaisToCents(Number(selectedCandidate.amount)) : null;

  const patch = (fields: Partial<SettlementDraft>) => setDraft((d) => (d ? { ...d, ...fields } : d));

  const handleMonth = (key: string) => {
    if (!person) return;
    if (amountEditedRef.current) {
      patch({ month: key });
      return;
    }
    const { direction, amountCents: suggested } = suggestSettlement(balanceOf(key));
    patch({
      month: key,
      direction,
      amountText: suggested > 0 ? formatCentsInput(suggested) : '',
      ...(direction !== draft?.direction ? { transactionId: '' } : {}),
      ...(descriptionEditedRef.current ? {} : { description: defaultSettlementDescription(person.name, direction) }),
    });
  };

  const handleDirection = (direction: SettlementDirection) => {
    if (!person) return;
    amountEditedRef.current = true;
    patch({
      direction,
      transactionId: '',
      ...(descriptionEditedRef.current ? {} : { description: defaultSettlementDescription(person.name, direction) }),
    });
  };

  const handleSave = async () => {
    if (!draft || !effective || !person || !householdId || savingRef.current) return;
    const input = buildSettlementInput(effective, householdId);
    if (!input) {
      setFormError(tx('pplSetReview'));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      await createMutation.mutateAsync({ personId: person.id, input });
      if (draft.mode === 'create') saveSettlementAccount(householdId, draft.accountId);
      const created = draft.mode === 'create' ? (draft.direction === 'RECEIVED' ? tx('pplSetCreatedIncome') : tx('pplSetCreatedExpense')) : '';
      success(tx('pplSetSaved', { created }));
      onClose();
    } catch (err: unknown) {
      const message = shareFailureMessage(err, tx('pplSetErr'));
      setFormError(message);
      showError(message);
    } finally {
      savingRef.current = false;
      if (mountedRef.current) setSaving(false);
    }
  };

  const after = amountCents !== null && draft ? balanceAfterSettlement(balanceCents, draft.direction, amountCents) : null;

  return (
    <DialogShell open={open && !!person} onClose={onClose} canClose={!saving} titleId="settlement-dialog-title" widthClass="max-w-xl"
      title={person ? tx('pplSetTitleWith', { name: person.name }) : tx('pplSetTitle')}
      icon={<HandCoins className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />}>
      {person && draft && check && (
        <div className="space-y-4 min-w-0">
          <p className={`text-sm ${MUTED_CLS}`}>{draft.month ? tx('pplSetBalanceIn', { month: monthLabel(draft.month) }) : tx('pplSetCurrentBalance')} <strong className="font-medium text-gray-900 dark:text-white">{balanceSentence(person.name, balance)}</strong></p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {draft.month && (
              <div className="sm:col-span-2">
                <label htmlFor="settle-month" className={LABEL_CLS}>{tx('pplSetMonth')}</label>
                <select id="settle-month" value={draft.month} disabled={saving} className={INPUT_CLS} onChange={(e) => handleMonth(e.target.value)}>
                  {settlementMonths((months ?? []).map((m) => m.month), [draft.month, todayIso().slice(0, 7), ...(month ? [month] : [])]).map((key) => (
                    <option key={key} value={key}>{monthLabel(key)}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="settle-direction" className={LABEL_CLS}>{tx('pplSetWhatHappened')}</label>
              <select id="settle-direction" value={draft.direction} disabled={saving} className={INPUT_CLS}
                onChange={(e) => handleDirection(e.target.value as SettlementDirection)}>
                {(Object.keys(SETTLEMENT_DIRECTION_LABEL) as SettlementDirection[]).map((d) => (
                  <option key={d} value={d}>{SETTLEMENT_DIRECTION_LABEL[d]}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="settle-amount" className={LABEL_CLS}>{tx('pplSetAmount')}</label>
              <MoneyInput id="settle-amount" value={draft.amountText} disabled={saving} className={INPUT_CLS} placeholder={moneyPlaceholder()}
                aria-invalid={check.errors.amount ? true : undefined} onValueChange={(text) => { amountEditedRef.current = true; patch({ amountText: text }); }} />
              {check.errors.amount && <p role="alert" className={`mt-1 ${ERROR_CLS}`}>{check.errors.amount}</p>}
            </div>
            <div>
              <label htmlFor="settle-date" className={LABEL_CLS}>{tx('pplSetDate')}</label>
              <input id="settle-date" type="date" value={draft.date} disabled={saving} className={INPUT_CLS} onChange={(e) => patch({ date: e.target.value })} />
              {check.errors.date && <p role="alert" className={`mt-1 ${ERROR_CLS}`}>{check.errors.date}</p>}
            </div>
            <div>
              <label htmlFor="settle-note" className={LABEL_CLS}>{tx('pplSetNote')}</label>
              <input id="settle-note" type="text" maxLength={200} value={draft.note} disabled={saving} className={INPUT_CLS} placeholder={tx('pplSetOptional')}
                onChange={(e) => patch({ note: e.target.value })} />
            </div>
          </div>

          {after !== null && (
            <p className={`text-xs ${MUTED_CLS}`} aria-live="polite">{tx('pplSetBalanceAfter', { sentence: balanceSentenceIn(person.name, after / 100, draft.month ? monthLabel(draft.month) : null) })}</p>
          )}

          <fieldset className="space-y-2" disabled={saving}>
            <legend className={LABEL_CLS}>{tx('pplSetTransaction')}</legend>
            {modesOf(tx).map((mode) => (
              <label key={mode.value} className="flex items-center gap-2 text-sm text-gray-900 dark:text-gray-100 cursor-pointer">
                <input type="radio" name="settle-mode" value={mode.value} checked={draft.mode === mode.value}
                  onChange={() => patch({ mode: mode.value, transactionId: '' })} />
                {mode.label(draft.direction)}
              </label>
            ))}
          </fieldset>

          {draft.mode === 'create' && (
            <div className="space-y-3">
              <div>
                <label htmlFor="settle-account" className={LABEL_CLS}>{tx('pplSetAccount')}</label>
                <select id="settle-account" value={draft.accountId} disabled={saving} className={INPUT_CLS}
                  aria-invalid={check.errors.account ? true : undefined} onChange={(e) => patch({ accountId: e.target.value })}>
                  <option value="">{tx('pplSetSelectAccount')}</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                {check.errors.account && <p role="alert" className={`mt-1 ${ERROR_CLS}`}>{check.errors.account}</p>}
              </div>
              <div>
                <label htmlFor="settle-description" className={LABEL_CLS}>{tx('pplSetTxDescription')}</label>
                <input id="settle-description" type="text" maxLength={120} value={draft.description} disabled={saving} className={INPUT_CLS}
                  onChange={(e) => { descriptionEditedRef.current = true; patch({ description: e.target.value }); }} />
              </div>
            </div>
          )}

          {draft.mode === 'link' && (
            <div className="space-y-3">
              <div>
                <label htmlFor="settle-search" className={LABEL_CLS}>{tx('pplSetSearchTx')}</label>
                <input id="settle-search" type="text" value={searchText} disabled={saving} className={INPUT_CLS} placeholder={tx('pplSetDescPart')}
                  onChange={(e) => setSearchText(e.target.value)} />
              </div>
              <div>
                <label htmlFor="settle-transaction" className={LABEL_CLS}>{draft.direction === 'RECEIVED' ? tx('pplSetIncome') : tx('pplSetExpense')}</label>
                <select id="settle-transaction" value={chosen} disabled={saving} className={INPUT_CLS}
                  aria-invalid={check.errors.transaction ? true : undefined} onChange={(e) => patch({ transactionId: e.target.value })}>
                  <option value="">{loadingCandidates ? tx('pplSetSearching') : candidates.length === 0 ? tx('pplSetNoneFound') : tx('pplSetSelectTx')}</option>
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {fmtDate(String(c.date))} · {c.description} · {money(reaisToCents(Number(c.amount)))}
                    </option>
                  ))}
                </select>
                {check.errors.transaction && <p role="alert" className={`mt-1 ${ERROR_CLS}`}>{check.errors.transaction}</p>}
                <p className={`mt-1 text-xs ${MUTED_CLS}`}>{tx('pplSetAlreadyLinked')}</p>
              </div>
              {candidateCents !== null && amountCents !== null && candidateCents !== amountCents && (
                <p className={`text-xs ${MUTED_CLS}`}>
                  {tx('pplSetTxIsOf', { tx: money(candidateCents), settle: money(amountCents) })}{' '}
                  <button type="button" className={LINK_CLS} onClick={() => { amountEditedRef.current = true; patch({ amountText: formatCentsInput(candidateCents) }); }}>{tx('pplSetUseTxAmount')}</button>
                </p>
              )}
            </div>
          )}

          {draft.mode === 'none' && (
            <p className={`text-xs ${MUTED_CLS}`}>{tx('pplSetNoneHint')}</p>
          )}

          {formError && <p role="alert" className={ERROR_CLS}>{formError}</p>}

          <div className="flex gap-3 justify-end pt-2">
            <button type="button" onClick={onClose} disabled={saving} className={BTN_SECONDARY}>{tx('pplSetCancel')}</button>
            <button type="button" onClick={() => void handleSave()} disabled={saving || !check.ok} className={BTN_PRIMARY}>
              {saving ? tx('pplSetRecording') : tx('pplSetTitle')}
            </button>
          </div>
        </div>
      )}
    </DialogShell>
  );
};

export default SettlementDialog;
