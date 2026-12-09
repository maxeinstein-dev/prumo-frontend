import { useEffect, useMemo, useRef, useState } from 'react';
import MoneyInput from '../MoneyInput';
import { moneyPlaceholder } from '../../utils/moneyField';
import { Plus, Trash2, Users } from 'lucide-react';
import { usePeople, usePutTransactionShares, useSharesPreview, useTransactionShares } from '../../hooks/api/usePeople';
import type { Person, PutSharesInput, SharesPreviewResponse, SplitStrategy, ShareDirection } from '../../hooks/api/usePeople';
import { useToastContext } from '../../context/ToastContext';
import { useCurrency } from '../../context/CurrencyContext';
import { formatCurrency } from '../../utils/format';
import {
  DIRECTION_LABEL, STRATEGY_LABEL, buildPutSharesInput, clearSharesInput, compareWithServer, computeSharePreview, convertDraftStrategy,
  MAX_NOTE, MAX_SPLIT_ENTRIES, draftFromServerPreview, draftFromShares, emptyDraft, emptyRow, initialDirection, reaisToCents, restLabel,
  savedSharesMessage, laterInstallments, laterInstallmentsLabel, laterInstallmentsSaved, withLaterInstallments,
} from '../../utils/people';
import type { ShareDraft, ShareDraftRow } from '../../utils/people';
import { shareFailureMessage } from '../../utils/people';
import { withoutMe } from '../../utils/defaultSplit';
import { usePeopleTx } from '../../utils/peopleTexts';
import PersonFormDialog from './PersonFormDialog';
import {
  BTN_DANGER, BTN_PRIMARY, CHECKBOX_CLS, BTN_SECONDARY, BTN_SECONDARY_SM, DialogShell, ERROR_CLS, INPUT_SM_CLS, LABEL_CLS, LINK_CLS, MUTED_CLS, NOTICE_BOX_CLS,
  getErrorMessage,
} from './ui';

const NEW_PERSON_VALUE = '__new__';
const STRATEGIES: SplitStrategy[] = ['equal', 'exact', 'percent', 'shares'];
const DIRECTIONS: ShareDirection[] = ['THEY_OWE_ME', 'I_OWE_THEM'];

export interface DivideTransactionTarget {
  id: string;
  description: string;
  /** Reais; the server amount takes over as soon as it arrives. */
  amount: number;
  /** An installment of a card purchase: the split can go to the later installments too. */
  installmentNumber?: number | null;
  totalInstallments?: number | null;
}

interface DivideTransactionDialogProps {
  open: boolean;
  onClose: () => void;
  householdId: string | undefined;
  transaction: DivideTransactionTarget | null;
  /** Viewers see the division but cannot change it. */
  readOnly?: boolean;
}

interface ServerCheck {
  /** JSON of the input that was checked: the result only counts while the draft still produces it. */
  inputKey: string;
  result: SharesPreviewResponse | null;
  error: string | null;
}

/** "Dividir" a transaction with people: direction, strategy, people and values, live preview, save with PUT. */
const DivideTransactionDialog = ({ open, onClose, householdId, transaction, readOnly = false }: DivideTransactionDialogProps) => {
  const tx = usePeopleTx();
  const { success, error: showError } = useToastContext();
  const { baseCurrency } = useCurrency();
  const money = (cents: number): string => formatCurrency(cents / 100, baseCurrency);

  const transactionId = transaction?.id;
  const sharesQuery = useTransactionShares(transactionId, open);
  const { data: people } = usePeople(householdId);
  const putMutation = usePutTransactionShares();
  const previewMutation = useSharesPreview();

  const [draft, setDraft] = useState<ShareDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverCheck, setServerCheck] = useState<ServerCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [newPersonRow, setNewPersonRow] = useState<string | null>(null);
  // An installment: the split goes to the later installments of the purchase too, unless unchecked
  const later = laterInstallments(transaction ?? {});
  const [applyLater, setApplyLater] = useState(true);
  // People created from this dialog: selectable at once, before the people list refetches.
  const [createdPeople, setCreatedPeople] = useState<Person[]>([]);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);
  // Latest-wins for the server check: a late answer of an older draft never replaces the newer one.
  const checkSeqRef = useRef(0);
  const rowSeqRef = useRef(1);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Every opening starts over; the draft is seeded once the stored division arrives (fresh, not the cached one).
  useEffect(() => {
    if (!open) return;
    setDraft(null);
    setServerCheck(null);
    setChecking(false);
    setConfirmingClear(false);
    setNewPersonRow(null);
    checkSeqRef.current += 1;
    return () => {
      checkSeqRef.current += 1;
    };
  }, [open, transactionId]);

  const data = sharesQuery.data;
  const settled = open && !!data && data.transactionId === transactionId && !sharesQuery.isFetching && !sharesQuery.isError;
  useEffect(() => {
    if (!settled || draft || !data) return;
    const seeded = draftFromShares(data.shares, initialDirection(data.shares));
    rowSeqRef.current = seeded.rows.length + 1;
    setDraft(seeded);
  }, [settled, draft, data]);

  const totalCents = reaisToCents(data?.transactionAmount ?? transaction?.amount ?? 0);
  const preview = useMemo(() => (draft ? computeSharePreview(totalCents, draft) : null), [draft, totalCents]);
  const putInput = useMemo<PutSharesInput | null>(() => {
    if (!draft || !preview) return null;
    if (preview.isEmpty) return clearSharesInput(draft.direction);
    return buildPutSharesInput(totalCents, draft);
  }, [draft, preview, totalCents]);
  const existing = data?.shares ?? [];
  const existingInDirection = draft ? existing.filter((s) => s.direction === draft.direction) : [];
  const otherDirection = draft ? existing.filter((s) => s.direction !== draft.direction) : [];

  const activePeople = useMemo(() => {
    const list = withoutMe(people ?? []);
    for (const created of createdPeople) if (!list.some((p) => p.id === created.id)) list.push(created);
    return list;
  }, [people, createdPeople]);
  const personName = (id: string): string =>
    activePeople.find((p) => p.id === id)?.name ?? existing.find((s) => s.personId === id)?.personName ?? '—';

  const update = (fn: (current: ShareDraft) => ShareDraft) => {
    setDraft((current) => (current ? fn(current) : current));
    // The old server answer is about a draft that no longer exists.
    checkSeqRef.current += 1;
    setChecking(false);
  };
  const updateRow = (key: string, patch: Partial<ShareDraftRow>) =>
    update((d) => ({ ...d, rows: d.rows.map((row) => (row.key === key ? { ...row, ...patch } : row)) }));

  const handleDirection = (direction: ShareDirection) => {
    if (!data) return;
    update((d) => {
      const stored = draftFromShares(data.shares, direction);
      // Stored shares of that direction are shown as they are; otherwise a fresh draft with the same strategy.
      const next = data.shares.some((s) => s.direction === direction) ? stored : emptyDraft(direction, d.strategy);
      rowSeqRef.current = next.rows.length + 1;
      return next;
    });
  };
  const handleStrategy = (strategy: SplitStrategy) => update((d) => convertDraftStrategy(d, strategy, totalCents));
  const addRow = () => update((d) => {
    rowSeqRef.current += 1;
    return { ...d, rows: [...d.rows, emptyRow(`r${rowSeqRef.current}`)] };
  });
  const removeRow = (key: string) => update((d) => ({ ...d, rows: d.rows.filter((row) => row.key !== key) }));

  const handlePersonChange = (key: string, value: string) => {
    if (value === NEW_PERSON_VALUE) setNewPersonRow(key);
    else updateRow(key, { personId: value });
  };

  const requestInputKey = putInput ? JSON.stringify(putInput) : '';
  const check = serverCheck && serverCheck.inputKey === requestInputKey ? serverCheck : null;
  const comparison = check?.result && preview ? compareWithServer(preview, check.result) : null;

  const handleCheck = async () => {
    if (!transactionId || !putInput || !preview || preview.isEmpty) return;
    checkSeqRef.current += 1;
    const run = checkSeqRef.current;
    const inputKey = requestInputKey;
    setChecking(true);
    try {
      const result = await previewMutation.mutateAsync({ transactionId, input: putInput });
      if (!mountedRef.current || run !== checkSeqRef.current) return;
      setServerCheck({ inputKey, result, error: null });
    } catch (err: unknown) {
      if (!mountedRef.current || run !== checkSeqRef.current) return;
      setServerCheck({ inputKey, result: null, error: shareFailureMessage(err, tx('pplDivErrCheck')) });
    } finally {
      if (mountedRef.current && run === checkSeqRef.current) setChecking(false);
    }
  };

  const handleSave = async () => {
    if (!transactionId || !putInput || savingRef.current || readOnly) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await putMutation.mutateAsync({ transactionId, input: withLaterInstallments(putInput, later, applyLater) });
      success((putInput.entries.length === 0 ? tx('pplDivRemoved') : savedSharesMessage(putInput.direction, result)) + laterInstallmentsSaved(result.installmentsUpdated));
      onClose();
    } catch (err: unknown) {
      showError(shareFailureMessage(err, tx('pplDivErrSave')));
    } finally {
      savingRef.current = false;
      if (mountedRef.current) setSaving(false);
    }
  };

  // Clears the division of both directions: one PUT with no entries per direction that has shares.
  const handleClearAll = async () => {
    if (!transactionId || savingRef.current || readOnly) return;
    savingRef.current = true;
    setSaving(true);
    try {
      for (const direction of DIRECTIONS) {
        if (existing.some((s) => s.direction === direction)) {
          await putMutation.mutateAsync({ transactionId, input: withLaterInstallments(clearSharesInput(direction), later, applyLater) });
        }
      }
      success(tx('pplDivRemoved'));
      onClose();
    } catch (err: unknown) {
      showError(getErrorMessage(err, tx('pplDivErrRemove')));
    } finally {
      savingRef.current = false;
      if (mountedRef.current) setSaving(false);
    }
  };

  const optionsFor = (row: ShareDraftRow): Array<Pick<Person, 'id' | 'name'>> => {
    const taken = new Set(draft?.rows.filter((r) => r.key !== row.key).map((r) => r.personId));
    const list: Array<Pick<Person, 'id' | 'name'>> = activePeople.filter((p) => !taken.has(p.id));
    if (row.personId && !list.some((p) => p.id === row.personId)) list.push({ id: row.personId, name: personName(row.personId) });
    return list;
  };

  const canSave = !readOnly && !saving && !!putInput && (!preview?.isEmpty || existingInDirection.length > 0);
  const strategy = draft?.strategy;

  return (
    <>
      <DialogShell open={open} onClose={onClose} canClose={!saving} titleId="divide-dialog-title" widthClass="max-w-3xl"
        title={tx('pplDivTitle')} icon={<Users className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />}>
        <div className="space-y-4 min-w-0">
          {transaction && (
            <p className="text-sm text-gray-900 dark:text-white">
              <strong className="font-medium">{transaction.description}</strong>
              <span className={MUTED_CLS}> · {money(totalCents)}</span>
            </p>
          )}

          {sharesQuery.isError && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="alert" className={ERROR_CLS}>{getErrorMessage(sharesQuery.error, tx('pplDivErrLoad'))}</p>
              <button type="button" onClick={() => void sharesQuery.refetch()} className={BTN_SECONDARY_SM}>{tx('pplDivRetry')}</button>
            </div>
          )}
          {!draft && !sharesQuery.isError && <p className={`text-sm ${MUTED_CLS}`} role="status">{tx('pplDivLoading')}</p>}

          {draft && preview && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="divide-direction" className={LABEL_CLS}>{tx('pplDivDirection')}</label>
                  <select id="divide-direction" value={draft.direction} disabled={saving || readOnly} className={INPUT_SM_CLS}
                    onChange={(e) => handleDirection(e.target.value as ShareDirection)}>
                    {DIRECTIONS.map((d) => <option key={d} value={d}>{DIRECTION_LABEL[d]}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="divide-strategy" className={LABEL_CLS}>{tx('pplDivHow')}</label>
                  <select id="divide-strategy" value={draft.strategy} disabled={saving || readOnly} className={INPUT_SM_CLS}
                    onChange={(e) => handleStrategy(e.target.value as SplitStrategy)}>
                    {STRATEGIES.map((s) => <option key={s} value={s}>{STRATEGY_LABEL[s]}</option>)}
                  </select>
                </div>
              </div>

              {otherDirection.length > 0 && (
                <p className={`text-xs ${MUTED_CLS}`}>
                  {otherDirection.length === 1 ? tx('pplDivOtherDirOne') : tx('pplDivOtherDirOther', { count: otherDirection.length })}{' '}
                  {tx('pplDivOtherDirTail', { list: otherDirection.map((s) => `${s.personName} ${money(reaisToCents(s.amount))}`).join(', ') })}
                </p>
              )}

              {strategy === 'shares' && (
                <div className="max-w-[12rem]">
                  <label htmlFor="divide-my-shares" className={LABEL_CLS}>{tx('pplDivMyShares')}</label>
                  <input id="divide-my-shares" type="text" inputMode="numeric" value={draft.myShares} disabled={saving || readOnly} className={INPUT_SM_CLS}
                    onChange={(e) => update((d) => ({ ...d, myShares: e.target.value }))} />
                </div>
              )}

              <ul className="space-y-3" aria-label={tx('pplDivPeopleList')}>
                {draft.rows.map((row, index) => {
                  const part = preview.parts[index];
                  return (
                    <li key={row.key} className="rounded-md border border-gray-200 dark:border-gray-800 p-3 space-y-2">
                      <div className="flex flex-wrap items-start gap-2">
                        <div className="flex-1 min-w-[10rem]">
                          <label htmlFor={`divide-person-${row.key}`} className="sr-only">{tx('pplDivPersonN', { n: index + 1 })}</label>
                          <select id={`divide-person-${row.key}`} value={row.personId} disabled={saving || readOnly} className={INPUT_SM_CLS}
                            aria-invalid={part?.error ? true : undefined} onChange={(e) => handlePersonChange(row.key, e.target.value)}>
                            <option value="">{tx('pplDivSelectPerson')}</option>
                            {optionsFor(row).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            {!readOnly && <option value={NEW_PERSON_VALUE}>{tx('pplDivNewPersonOpt')}</option>}
                          </select>
                        </div>
                        {strategy === 'exact' && (
                          <div className="w-32">
                            <label htmlFor={`divide-amount-${row.key}`} className="sr-only">{tx('pplDivAmountOf', { name: personName(row.personId) })}</label>
                            <MoneyInput id={`divide-amount-${row.key}`} placeholder={moneyPlaceholder()} value={row.amountText}
                              disabled={saving || readOnly} className={INPUT_SM_CLS} onValueChange={(text) => updateRow(row.key, { amountText: text })} />
                          </div>
                        )}
                        {strategy === 'percent' && (
                          <div className="w-28">
                            <label htmlFor={`divide-percent-${row.key}`} className="sr-only">{tx('pplDivPercentOf', { name: personName(row.personId) })}</label>
                            <input id={`divide-percent-${row.key}`} type="text" inputMode="decimal" placeholder="%" value={row.percentText}
                              disabled={saving || readOnly} className={INPUT_SM_CLS} onChange={(e) => updateRow(row.key, { percentText: e.target.value })} />
                          </div>
                        )}
                        {strategy === 'shares' && (
                          <div className="w-24">
                            <label htmlFor={`divide-shares-${row.key}`} className="sr-only">{tx('pplDivSharesOf', { name: personName(row.personId) })}</label>
                            <input id={`divide-shares-${row.key}`} type="text" inputMode="numeric" placeholder={tx('pplDivSharesPlaceholder')} value={row.sharesText}
                              disabled={saving || readOnly} className={INPUT_SM_CLS} onChange={(e) => updateRow(row.key, { sharesText: e.target.value })} />
                          </div>
                        )}
                        <p className="w-28 pt-1.5 text-sm text-right text-gray-900 dark:text-white" aria-label={tx('pplDivPartN', { n: index + 1 })}>
                          {part?.cents != null ? money(part.cents) : '—'}
                        </p>
                        {!readOnly && (
                          <button type="button" onClick={() => removeRow(row.key)} disabled={saving} aria-label={tx('pplDivRemovePersonN', { n: index + 1 })}
                            className="p-1.5 text-gray-400 dark:text-gray-500 hover:opacity-70 disabled:opacity-40">
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div>
                        <label htmlFor={`divide-note-${row.key}`} className="sr-only">{tx('pplDivNoteOfPart', { n: index + 1 })}</label>
                        <input id={`divide-note-${row.key}`} type="text" maxLength={MAX_NOTE} placeholder={tx('pplDivNotePlaceholder')} value={row.note}
                          disabled={saving || readOnly} className={INPUT_SM_CLS} onChange={(e) => updateRow(row.key, { note: e.target.value })} />
                      </div>
                      {part?.error && <p role="alert" className={ERROR_CLS}>{part.error}</p>}
                    </li>
                  );
                })}
              </ul>

              {!readOnly && (
                <button type="button" onClick={addRow} disabled={saving || draft.rows.length >= MAX_SPLIT_ENTRIES} className={`${LINK_CLS} inline-flex items-center gap-1`}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {tx('pplDivAddPerson')}
                </button>
              )}
              {draft.rows.length >= MAX_SPLIT_ENTRIES && <p className={`text-xs ${MUTED_CLS}`}>{tx('pplDivMaxPeople', { max: MAX_SPLIT_ENTRIES })}</p>}

              {!readOnly && later > 0 && (
                <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                  <input type="checkbox" className={CHECKBOX_CLS} checked={applyLater} disabled={saving} onChange={(e) => setApplyLater(e.target.checked)} data-testid="divide-later-installments" />
                  {laterInstallmentsLabel(later)}
                </label>
              )}

              <dl className="grid grid-cols-3 gap-3 text-sm rounded-md bg-gray-50 dark:bg-gray-800/50 px-4 py-3" aria-label={tx('pplDivSummary')}>
                <div>
                  <dt className={`text-xs ${MUTED_CLS}`}>{tx('pplDivTxAmount')}</dt>
                  <dd className="font-medium text-gray-900 dark:text-white">{money(preview.totalCents)}</dd>
                </div>
                <div>
                  <dt className={`text-xs ${MUTED_CLS}`}>{draft.direction === 'THEY_OWE_ME' ? tx('pplDivSplitTheyOwe') : tx('pplDivYouOwe')}</dt>
                  <dd className="font-medium text-gray-900 dark:text-white">{money(preview.sumCents)}</dd>
                </div>
                <div>
                  <dt className={`text-xs ${MUTED_CLS}`}>{restLabel(draft.direction)}</dt>
                  <dd className="font-medium text-gray-900 dark:text-white">{preview.valid || preview.isEmpty ? money(preview.restCents) : '—'}</dd>
                </div>
              </dl>

              {preview.formError && <p role="alert" className={ERROR_CLS}>{preview.formError}</p>}

              {check && (
                <div role="status" className={check.error || (comparison && (comparison.differences.length > 0 || comparison.restDiffers)) ? NOTICE_BOX_CLS : `text-sm ${MUTED_CLS}`}>
                  {check.error && <p>{check.error}</p>}
                  {comparison && comparison.differences.length === 0 && !comparison.restDiffers && <p>{tx('pplDivChecked')}</p>}
                  {comparison && (comparison.differences.length > 0 || comparison.restDiffers) && (
                    <>
                      <p className="font-medium">{tx('pplDivDiffers')}</p>
                      <ul className="list-disc list-inside">
                        {comparison.differences.map((diff) => (
                          <li key={diff.personId}>
                            {tx('pplDivDiffLine', { name: personName(diff.personId), server: diff.serverCents === null ? '—' : money(diff.serverCents), local: diff.localCents === null ? '—' : money(diff.localCents) })}
                          </li>
                        ))}
                        {comparison.restDiffers && check.result && <li>{tx('pplDivRestLine', { label: restLabel(draft.direction), amount: money(reaisToCents(check.result.myPart)) })}</li>}
                      </ul>
                      {check.result && (
                        <button type="button" className={LINK_CLS} onClick={() => update((d) => draftFromServerPreview(d, check.result as SharesPreviewResponse))}>
                          {tx('pplDivUseServer')}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {confirmingClear && !readOnly && (
            <div role="alertdialog" aria-label={tx('pplDivConfirmClear')} className={NOTICE_BOX_CLS}>
              <p className="font-medium">{tx('pplDivRemoveAllQ')}</p>
              <p>{tx('pplDivRemoveAllHint')}</p>
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => void handleClearAll()} disabled={saving} className={BTN_DANGER}>{saving ? tx('pplDivRemoving') : tx('pplDivRemove')}</button>
                <button type="button" onClick={() => setConfirmingClear(false)} disabled={saving} className={BTN_SECONDARY}>{tx('pplDivKeep')}</button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3 justify-between pt-2">
            <div className="flex gap-3">
              {!readOnly && existing.length > 0 && (
                <button type="button" onClick={() => setConfirmingClear(true)} disabled={saving || confirmingClear} className={BTN_SECONDARY}>{tx('pplDivClear')}</button>
              )}
              {draft && preview && !preview.isEmpty && !readOnly && (
                <button type="button" onClick={() => void handleCheck()} disabled={saving || checking || !putInput} className={BTN_SECONDARY}>
                  {checking ? tx('pplDivChecking') : tx('pplDivCheck')}
                </button>
              )}
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={onClose} disabled={saving} className={BTN_SECONDARY}>{readOnly ? tx('pplDivClose') : tx('pplDivCancel')}</button>
              {!readOnly && (
                <button type="button" onClick={() => void handleSave()} disabled={!canSave} className={BTN_PRIMARY}>
                  {saving ? tx('pplDivSaving') : preview?.isEmpty ? tx('pplDivRemoveShares') : tx('pplDivSave')}
                </button>
              )}
            </div>
          </div>
        </div>
      </DialogShell>
      <PersonFormDialog open={open && newPersonRow !== null} onClose={() => setNewPersonRow(null)} householdId={householdId} person={null}
        zClass="z-[70]" onSaved={(person) => {
          setCreatedPeople((list) => [...list, person]);
          if (newPersonRow) updateRow(newPersonRow, { personId: person.id });
        }} />
    </>
  );
};

export default DivideTransactionDialog;
