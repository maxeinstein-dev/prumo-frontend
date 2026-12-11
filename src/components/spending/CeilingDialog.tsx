import { useState } from 'react';
import { ChevronDown, Target } from 'lucide-react';
import { BTN_BASE, BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, DialogShell, INPUT_CLS, MUTED_CLS, getErrorMessage } from '../people/ui';
import { useCreateBudget, useDeleteBudget, useUpdateBudget } from '../../hooks/api/useBudgets';
import { removalFor } from '../../utils/budgetPeriod';
import { CategoryType } from '../../lib/enums';
import MoneyInput from '../MoneyInput';
import { moneyFieldText } from '../../utils/moneyField';
import { monthLabel } from '../../utils/mobileShell';
import { usePeopleTx } from '../../utils/peopleTexts';
import { BudgetReferenceNote } from '../review/BudgetReferenceNote';
import {
  ceilingFromForm,
  ceilingNow,
  ceilingPreview,
  ceilingReais,
  ceilingBelowSpent,
  ceilingEndBody,
  ceilingEndOptions,
  endBeforeStart,
  ceilingSavePlan,
  equivalentText,
  newCeilingMeasure,
  nextMonthKey,
  parseDecimal,
  percentText,
  type CategoryChoice,
  type SavePlan,
  type LimitForm,
  type SummaryRow,
} from '../../utils/spendingScreen';

export interface CeilingTarget {
  categoryName: string;
  name: string;
  /** The budget in force in the month, when the category has one. */
  row: SummaryRow | null;
  /** P39 L1 "Novo teto": the categories to pick from; the category is then chosen in the dialog (`categoryName` is ''). */
  choices?: CategoryChoice[];
}

const FORMS: ReadonlyArray<{ id: LimitForm; labelKey: 'pplCeShare' | 'pplCeFixed' }> = [
  { id: 'share', labelKey: 'pplCeShare' },
  { id: 'fixed', labelKey: 'pplCeFixed' },
];

/** What the field starts with: the budget's own form and number, or empty for a new ceiling. */
function initialForm(target: CeilingTarget, baseReais: number | null): { form: LimitForm; text: string } {
  const row = target.row;
  if (row?.limitForm === 'share' && typeof row.incomeSharePercent === 'number') return { form: 'share', text: percentText(row.incomeSharePercent) };
  if (row && typeof row.monthlyLimit === 'number') return { form: 'fixed', text: moneyFieldText(Math.round(row.monthlyLimit * 100)) };
  return { form: baseReais === null ? 'fixed' : 'share', text: '' };
}

/**
 * Defines or edits the ceiling of a category (P27 L6): a percentage of the income base or a fixed amount. It always shows
 * the ceiling in reais and which form is in force today; the percentage shows its account (12,5% de R$ 5.000,00 =
 * R$ 625,00). The same validation as the server runs before anything is sent.
 */
export function CeilingDialog({
  target,
  viewMonth,
  baseReais,
  householdId,
  money,
  spentOf,
  usualMeasure,
  onClose,
  onSaved,
}: {
  target: CeilingTarget | null;
  viewMonth: string;
  baseReais: number | null;
  householdId: string | undefined;
  money: (cents: number) => string;
  /** What the category already spent in the month shown (reais); null when unknown. A ceiling below it is warned about. */
  spentOf?: (categoryName: string) => number | null;
  /** How a new ceiling is measured (the measure of the other budgets of the month). */
  usualMeasure?: 'WHOLE' | 'OWN_SHARE';
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const px = usePeopleTx();
  return (
    <DialogShell open={!!target} onClose={onClose} canClose titleId="spending-ceiling-title" widthClass="max-w-lg"
      title={target ? (target.choices ? px('pplCeTitleNewPick') : target.row ? px('pplCeTitleEdit', { name: target.name }) : px('pplCeTitleNew', { name: target.name })) : ''}
      icon={<Target className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />}>
      {target && (
        <CeilingForm key={`${target.categoryName}:${target.row?.budgetId ?? 'new'}`} target={target} viewMonth={viewMonth} baseReais={baseReais}
          householdId={householdId} money={money} spentOf={spentOf} usualMeasure={usualMeasure} onClose={onClose} onSaved={onSaved} />
      )}
    </DialogShell>
  );
}

function CeilingForm({ target, viewMonth, baseReais, householdId, money, spentOf, usualMeasure, onClose, onSaved }: {
  target: CeilingTarget;
  viewMonth: string;
  baseReais: number | null;
  householdId: string | undefined;
  money: (cents: number) => string;
  spentOf?: (categoryName: string) => number | null;
  usualMeasure?: 'WHOLE' | 'OWN_SHARE';
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const px = usePeopleTx();
  const start = initialForm(target, baseReais);
  const [form, setForm] = useState<LimitForm>(start.form);
  const [text, setText] = useState(start.text);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState(target.categoryName);
  const picking = !!target.choices;
  const categoryLabel = picking ? (target.choices?.find((c) => c.value === category)?.label ?? '') : target.name;
  const create = useCreateBudget();
  const update = useUpdateBudget();
  const remove = useDeleteBudget();
  const busy = create.isPending || update.isPending || remove.isPending;
  // P32 L5 "Mais opções": the measure and the last month in force (closed by default), and the delete confirmation
  const [moreOpen, setMoreOpen] = useState(false);
  const [measure, setMeasure] = useState<'WHOLE' | 'OWN_SHARE'>(newCeilingMeasure(target.row, usualMeasure));
  const [endKey, setEndKey] = useState(target.row?.endMonth ?? '');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // A ceiling created here whose last month could not be set: saving again edits it instead of creating a second one
  const [createdId, setCreatedId] = useState<string | null>(null);
  const preview = ceilingPreview({ form, text }, baseReais, money);
  const percentTooHigh = form === 'share' && (parseDecimal(text) ?? 0) > 100;
  // P39 L1: a ceiling below what the month already spent is born over; say so and offer to start next month
  const typedReais = ceilingReais({ form, text }, baseReais);
  const spent = category ? (spentOf?.(category) ?? null) : null;
  const below = ceilingBelowSpent(typedReais, spent);
  const startNext = nextMonthKey(viewMonth);

  const choose = (next: LimitForm) => {
    if (next === form) return;
    // The same ceiling written the other way, so switching does not start from zero
    setText(equivalentText(next, ceilingReais({ form, text }, baseReais), baseReais));
    setForm(next);
    setError(null);
  };

  const save = async (month: string = viewMonth) => {
    if (picking && !category) {
      setError(px('pplCeNeedCategory'));
      return;
    }
    const check = ceilingFromForm({ form, text });
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    const plan: SavePlan = createdId ? { kind: 'update', budgetId: createdId } : ceilingSavePlan(target.row, month);
    const startKey = plan.kind === 'update' ? (createdId ? month : (target.row?.month ?? month)) : plan.month.slice(0, 7);
    if (endBeforeStart(endKey, startKey)) {
      setError(px('pplCeErrEndBefore', { month: monthLabel(startKey) }));
      return;
    }
    try {
      if (plan.kind === 'update') {
        // The measure travels only when it changed; the end only when it changed (null takes it away)
        const measureChanged = measure !== (createdId ? 'WHOLE' : (target.row?.measure ?? 'WHOLE'));
        await update.mutateAsync({
          id: plan.budgetId,
          ...check.body,
          ...(measureChanged || createdId ? { measure } : {}),
          ...ceilingEndBody(endKey, createdId ? null : target.row?.endMonth),
        });
      } else {
        const created = await create.mutateAsync({
          ...(householdId ? { householdId } : {}),
          categoryName: category as never,
          month: plan.month,
          type: CategoryType.EXPENSE,
          measure,
          ...check.body,
        });
        // The server takes the last month only on an edit: a second request, on the ceiling just created
        const end = ceilingEndBody(endKey, null);
        if (end.endMonth) {
          try {
            await update.mutateAsync({ id: created.id, ...end });
          } catch {
            setCreatedId(created.id);
            setError(px('pplCeErrEndSave'));
            return;
          }
        }
      }
      onSaved(px('pplCeSaved', { name: categoryLabel, month: monthLabel(month) }));
    } catch (err) {
      setError(getErrorMessage(err, px('pplCeErrSave')));
    }
  };

  // P32 L5: a ceiling that starts in the month shown is deleted; one inherited from an earlier month is ended in the month
  // before (the past keeps it), as the old Orçamentos screen did.
  const removal = target.row ? removalFor(target.row.month, viewMonth) : null;
  const doRemove = async () => {
    if (!target.row || !removal) return;
    setError(null);
    try {
      if (removal.kind === 'end') {
        await update.mutateAsync({ id: target.row.budgetId, endMonth: removal.endMonth });
        onSaved(px('pplCeEnded', { name: categoryLabel, month: monthLabel(viewMonth) }));
      } else {
        await remove.mutateAsync(target.row.budgetId);
        onSaved(px('pplCeDeleted', { name: categoryLabel }));
      }
    } catch (err) {
      setConfirmingDelete(false);
      setError(getErrorMessage(err, px('pplCeErrDelete')));
    }
  };

  const fieldId = 'spending-ceiling-field';
  const categoryId = 'spending-ceiling-category';
  if (picking && (target.choices?.length ?? 0) === 0) {
    return (
      <div className="space-y-4">
        <p className={`text-sm ${MUTED_CLS}`} data-testid="ceiling-no-choices">{px('pplCeNoChoices')}</p>
        <div className="flex justify-end"><button type="button" onClick={onClose} className={BTN_SECONDARY}>{px('pplCeCancel')}</button></div>
      </div>
    );
  }
  if (confirmingDelete && removal) {
    const ending = removal.kind === 'end';
    return (
      <div className="space-y-4" data-testid="ceiling-delete-ask">
        <p className="text-sm text-gray-900 dark:text-white">
          {ending ? px('pplCeEndAsk', { name: categoryLabel, month: monthLabel(viewMonth) }) : px('pplCeDeleteAsk', { name: categoryLabel, month: monthLabel(viewMonth) })}
        </p>
        {error && <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400" data-testid="ceiling-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setConfirmingDelete(false)} disabled={busy} className={BTN_SECONDARY} data-testid="ceiling-delete-back">{px('pplCeBack')}</button>
          <button type="button" onClick={() => void doRemove()} disabled={busy} className={BTN_DANGER} data-testid="ceiling-delete-confirm">{ending ? px('pplCeEndConfirm') : px('pplCeDeleteConfirm')}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {picking ? (
        <div>
          <label htmlFor={categoryId} className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">{px('pplCeCategoryLabel')}</label>
          <select id={categoryId} value={category} disabled={busy} onChange={(e) => { setCategory(e.target.value); setError(null); }} className={INPUT_CLS} data-testid="ceiling-category">
            <option value="">{px('pplCeCategoryPlaceholder')}</option>
            {target.choices?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
      ) : (
        <div>
          <p className={`text-sm ${MUTED_CLS}`} data-testid="ceiling-now">{ceilingNow(target.row, baseReais, money)}</p>
          {target.row && typeof target.row.monthlyLimit === 'number' && <BudgetReferenceNote limit={target.row.monthlyLimit} referenceAmount={target.row.referenceAmount} className="mt-1" />}
        </div>
      )}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-gray-900 dark:text-white">{px('pplCeFormLegend')}</legend>
        <div className="flex flex-wrap gap-2">
          {FORMS.map((f) => (
            <button key={f.id} type="button" aria-pressed={form === f.id} disabled={busy} onClick={() => choose(f.id)} data-testid={`ceiling-form-${f.id}`}
              className={`min-h-[44px] flex-1 rounded-lg border px-3 text-sm disabled:opacity-50 ${form === f.id
                ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900'
                : 'border-gray-200 text-gray-900 dark:border-gray-800 dark:text-white'}`}>
              {px(f.labelKey)}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={fieldId} className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
          {form === 'share' ? px('pplCeLabelShare') : px('pplCeLabelFixed')}
        </label>
        {form === 'fixed' ? (
          <MoneyInput id={fieldId} autoComplete="off" value={text} disabled={busy}
            onValueChange={(next) => { setText(next); setError(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
            placeholder={px('pplCePlaceholderFixed')} className={INPUT_CLS} data-testid="ceiling-field" />
        ) : (
          <input id={fieldId} type="text" inputMode="decimal" autoComplete="off" value={text} disabled={busy}
            onChange={(e) => { setText(e.target.value); setError(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
            aria-invalid={percentTooHigh || undefined}
            placeholder={px('pplCePlaceholderShare')} className={INPUT_CLS} data-testid="ceiling-field" />
        )}
      </div>
      <p aria-live="polite" className="min-h-[1.25rem] text-sm font-medium text-gray-900 dark:text-white" data-testid="ceiling-preview">{preview}</p>
      <p className={`text-xs ${MUTED_CLS}`}>{px('pplCeValidFrom', { month: monthLabel(viewMonth) })}</p>
      {below && typedReais !== null && spent !== null && (
        <p role="status" className="text-sm text-amber-800 dark:text-amber-300" data-testid="ceiling-below-spent">
          {px('pplCeBelowSpent', { spent: money(Math.round(spent * 100)), name: categoryLabel, month: monthLabel(viewMonth), limit: money(Math.round(typedReais * 100)) })}
        </p>
      )}
      <div>
        <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} aria-controls="spending-ceiling-more" disabled={busy}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-1 text-sm font-medium text-gray-700 dark:text-gray-200" data-testid="ceiling-more">
          {px('pplCeMore')}
          <ChevronDown className={`h-4 w-4 transition-transform ${moreOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {moreOpen && (
          <div id="spending-ceiling-more" className="space-y-4 border-t border-gray-100 pt-3 dark:border-gray-800" data-testid="ceiling-more-panel">
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-200">{px('pplCeMeasureLegend')}</legend>
              {(['WHOLE', 'OWN_SHARE'] as const).map((option) => (
                <label key={option} htmlFor={`spending-ceiling-measure-${option}`} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-900 dark:text-white">
                  <input id={`spending-ceiling-measure-${option}`} type="radio" name="spending-ceiling-measure" value={option} checked={measure === option} disabled={busy}
                    onChange={() => { setMeasure(option); setError(null); }} className="h-4 w-4" data-testid={`ceiling-measure-${option}`} />
                  {option === 'WHOLE' ? px('pplCeMeasureWhole') : px('pplCeMeasureOwn')}
                </label>
              ))}
              <p className={`text-xs ${MUTED_CLS}`}>{px('pplCeMeasureHint')}</p>
            </fieldset>
            <div>
              <label htmlFor="spending-ceiling-end" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">{px('pplCeEndLabel')}</label>
              <select id="spending-ceiling-end" value={endKey} disabled={busy} onChange={(e) => { setEndKey(e.target.value); setError(null); }} className={INPUT_CLS} data-testid="ceiling-end">
                <option value="">{px('pplCeEndNone')}</option>
                {ceilingEndOptions(viewMonth, target.row?.endMonth).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
              <p className={`mt-1 text-xs ${MUTED_CLS}`}>{px('pplCeEndHint')}</p>
            </div>
          </div>
        )}
      </div>
      {error && <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400" data-testid="ceiling-error">{error}</p>}
      <div className={below ? 'flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end' : 'flex flex-wrap justify-end gap-2'}>
        {target.row && !picking && !createdId && removal && (
          <button type="button" onClick={() => { setError(null); setConfirmingDelete(true); }} disabled={busy} className={`${BTN_BASE} px-4 py-2.5 text-sm text-red-600 dark:text-red-400 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:opacity-70 sm:mr-auto`} data-testid="ceiling-delete">
            {removal.kind === 'end' ? px('pplCeEnd') : px('pplCeDelete')}
          </button>
        )}
        <button type="button" onClick={onClose} disabled={busy} className={BTN_SECONDARY}>{px('pplCeCancel')}</button>
        <button type="button" onClick={() => void save()} disabled={busy} className={below ? BTN_SECONDARY : BTN_PRIMARY} data-testid="ceiling-save">{busy ? px('pplCeSaving') : below ? px('pplCeSaveNow') : px('pplCeSave')}</button>
        {below && (
          <button type="button" onClick={() => void save(startNext)} disabled={busy} className={BTN_PRIMARY} data-testid="ceiling-start-next">{px('pplCeStartNext', { month: monthLabel(startNext) })}</button>
        )}
      </div>
    </div>
  );
}
