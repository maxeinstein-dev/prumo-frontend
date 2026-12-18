import { useInvestTx } from '../../utils/investTexts';
import { getErrorMessage } from '../../utils/apiError';
import { useRef, useState } from 'react';
import { useRegisterContribution } from '../../hooks/api/usePortfolio';
import { useToastContext } from '../../context/ToastContext';
import { todayIsoDate } from '../../utils/adjustBalance';
import { registerBody, registerDraft, type ContributionData, type RegisterDraft, type PortfolioPosition } from '../../utils/portfolio';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, ERROR_CLS, INPUT_CLS } from '../people/ui';
import MoneyInput from '../MoneyInput';

/**
 * "Registrar compras" (P29 L16b, spec section 7): after buying at the broker, the suggested purchases are created at once,
 * editable before confirming (day, quotas, amount, which asset). What the capture of the broker already brought is not
 * created again (the server checks). The contribution goes to "Aportes calculados".
 */
export default function RegisterContributionDialog({
  householdId,
  owner,
  contribution,
  positions,
  onClose,
}: {
  householdId?: string;
  owner?: string;
  contribution: ContributionData;
  positions: readonly PortfolioPosition[];
  onClose: () => void;
}) {
  const tx = useInvestTx();
  const { success } = useToastContext();
  const register = useRegisterContribution({ householdId, owner });
  const [draft, setDraft] = useState<RegisterDraft>(() => registerDraft(contribution, positions, todayIsoDate()));
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);

  const setRow = (key: string, patch: Partial<RegisterDraft['rows'][number]>) =>
    setDraft({ ...draft, rows: draft.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) });

  const confirm = async () => {
    if (sending.current) return;
    const result = registerBody(draft, contribution);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    sending.current = true;
    try {
      const r = await register.mutateAsync(result.body);
      const created = r.created === 1 ? '1 compra registrada' : `${r.created} compras registradas`;
      success(r.skipped > 0 ? tx(r.skipped === 1 ? 'invRegSkippedOne' : 'invRegSkippedMany', { created, count: r.skipped }) : `${created}.`);
      onClose();
    } catch (e) {
      setError(getErrorMessage(e, tx('invRegSaveFail')));
    } finally {
      sending.current = false;
    }
  };

  return (
    <DialogShell open onClose={onClose} canClose={!register.isPending} titleId="register-title" title={tx('invRegTitle')} widthClass="max-w-md" zClass="z-[70]">
      <div className="space-y-4">
        <p className="text-sm text-rc-ink2">{tx('invRegIntro')}</p>
        <label htmlFor="register-date" className="flex items-center justify-between gap-3 text-sm font-medium text-rc-ink">
          <span>{tx('invPurchaseDate')}</span>
          <input id="register-date" type="date" className={`${INPUT_CLS} w-40`} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
        </label>
        <ul className="divide-y divide-rc-line">
          {draft.rows.map((r) => (
            <li key={r.key} className="space-y-2 py-3">
              <p className="text-sm font-medium text-rc-ink">{r.title}</p>
              {r.note && <p className="text-xs text-rc-ink3">{r.note}</p>}
              {r.options.length > 0 && (
                <label className="block text-xs text-rc-ink2">
                  Ativo
                  <select
                    className={`${INPUT_CLS} mt-1`}
                    value={r.positionId ?? ''}
                    onChange={(e) => setRow(r.key, { positionId: e.target.value === '' ? null : e.target.value })}
                  >
                    {r.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    <option value="">{tx('invRegNotNow')}</option>
                  </select>
                </label>
              )}
              {r.positionId !== null && (
                <div className="flex gap-3">
                  {r.byQuotas && (
                    <label className="block w-24 text-xs text-rc-ink2">
                      Cotas
                      <input inputMode="numeric" autoComplete="off" className={`${INPUT_CLS} mt-1 text-right tabular-nums`} value={r.quantity} onChange={(e) => setRow(r.key, { quantity: e.target.value })} />
                    </label>
                  )}
                  <label className="block flex-1 text-xs text-rc-ink2">
                    Valor (R$)
                    <MoneyInput autoComplete="off" className={`${INPUT_CLS} mt-1 text-right tabular-nums`} value={r.amount} onValueChange={(text) => setRow(r.key, { amount: text })} />
                  </label>
                </div>
              )}
            </li>
          ))}
        </ul>
        {error && <p role="alert" className={ERROR_CLS}>{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={register.isPending}>{tx('invCancelLink')}</button>
          <button type="button" className={BTN_PRIMARY} onClick={confirm} disabled={register.isPending}>{register.isPending ? tx('invRegisteringDots') : tx('invRegisterWord')}</button>
        </div>
      </div>
    </DialogShell>
  );
}
