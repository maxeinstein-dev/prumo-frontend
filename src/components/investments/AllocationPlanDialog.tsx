import { useInvestTx } from '../../utils/investTexts';
import { getErrorMessage } from '../../utils/apiError';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAllocation, useSaveAllocation } from '../../hooks/api/usePortfolio';
import { useToastContext } from '../../context/ToastContext';
import { CLASS_LABEL, emptyPlanForm, planBody, planForm, planGroups, planTotal, type PlanForm } from '../../utils/portfolio';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, ERROR_CLS, INPUT_CLS } from '../people/ui';
import ContributionSection from './ContributionSection';

/**
 * The allocation plan (P29 L6, spec 4.7): the share of the portfolio wanted in each type, grouped in fixed and variable
 * income, adding up to 100. The planned share of a group is the sum of its types. It is the user's plan, not advice.
 * With a saved plan, "Quanto comprar" comes first (L16a): how to split the month's contribution following it.
 */
export default function AllocationPlanDialog({ householdId, owner, money, onClose }: { householdId?: string; owner?: string; money: (cents: number) => string; onClose: () => void }) {
  const tx = useInvestTx();
  const { success } = useToastContext();
  const query = useAllocation({ householdId, owner });
  const save = useSaveAllocation({ householdId, owner });
  const sending = useRef(false);
  const [form, setForm] = useState<PlanForm | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (query.data && form === null) setForm(planForm(query.data.targets));
  }, [query.data, form]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || sending.current) return;
    const result = planBody(form);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    sending.current = true;
    try {
      await save.mutateAsync(result.body);
      success(result.body.targets.length === 0 ? tx('invPlanDeleted') : tx('invPlanSaved'));
      onClose();
    } catch (e) {
      setError(getErrorMessage(e, tx('invPlanSaveFail')));
    } finally {
      sending.current = false;
    }
  };

  const groupSum = (classes: readonly string[]) => (form ? planTotal({ ...emptyPlanForm(), ...Object.fromEntries(classes.map((c) => [c, form[c as keyof PlanForm]])) } as PlanForm) : '');

  return (
    <DialogShell open onClose={onClose} canClose={!save.isPending} titleId="plan-title" title={tx('invPlanTitle')} widthClass="max-w-md">
      {!form ? (
        <p role="status" className="text-sm text-rc-ink2">{query.isError ? tx('invPlanLoadFail') : tx('invLoadingDots')}</p>
      ) : (
        <div className="space-y-6">
        {(query.data?.targets.length ?? 0) > 0 && <ContributionSection householdId={householdId} owner={owner} money={money} />}
        <form onSubmit={submit} noValidate className="space-y-4">
          <p className="text-sm text-rc-ink2">{tx('invPlanIntro')}</p>
          {planGroups().map((g) => (
            <fieldset key={g.label} className="min-w-0 space-y-2">
              <legend className="flex w-full justify-between rounded-lg bg-rc-card2 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-rc-ink2">
                <span>{g.label}</span>
                <span className="normal-case tracking-normal tabular-nums">{groupSum(g.classes)}</span>
              </legend>
              {g.classes.map((c) => (
                <label key={c} htmlFor={`plan-${c}`} className="flex min-h-[44px] items-center justify-between gap-3">
                  <span className="min-w-0 text-sm font-medium text-rc-ink">{CLASS_LABEL[c]}</span>
                  <span className="flex w-28 flex-none items-center gap-1">
                    <input
                      id={`plan-${c}`}
                      inputMode="decimal"
                      autoComplete="off"
                      className={`${INPUT_CLS} min-w-0 text-right tabular-nums`}
                      value={form[c]}
                      onChange={(e) => setForm({ ...form, [c]: e.target.value })}
                    />
                    <span className="text-sm text-rc-ink2">%</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
          <p className="flex justify-between border-t border-rc-line pt-2 text-sm font-semibold tabular-nums text-rc-ink"><span>{tx('invSumWord')}</span><span data-testid="plan-total">{planTotal(form)}</span></p>
          {error && <p role="alert" className={ERROR_CLS}>{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={save.isPending}>{tx('invCancelLink')}</button>
            <button type="submit" className={BTN_PRIMARY} disabled={save.isPending}>{save.isPending ? tx('invSavingDots') : tx('invSaveWord')}</button>
          </div>
        </form>
        </div>
      )}
    </DialogShell>
  );
}
