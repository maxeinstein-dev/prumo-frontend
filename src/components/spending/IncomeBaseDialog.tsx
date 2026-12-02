import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, INPUT_CLS, MUTED_CLS, getErrorMessage } from '../people/ui';
import { useSetIncomeBase } from '../../hooks/api/useBudgets';
import { monthLabelPt } from '../../utils/mobileShell';
import { incomeBaseUpdate, validateIncomeBase, type IncomeBaseView } from '../../utils/spendingScreen';

/** Edits the income base the percentage ceilings apply to. It holds from the current month on; earlier months keep theirs. */
export function IncomeBaseDialog({
  open,
  view,
  currentMonth,
  householdId,
  money,
  onClose,
  onSaved,
}: {
  open: boolean;
  view: IncomeBaseView | null | undefined;
  currentMonth: string;
  householdId: string | undefined;
  money: (cents: number) => string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  return (
    <DialogShell open={open} onClose={onClose} canClose titleId="spending-base-title" widthClass="max-w-lg" title="Renda-base dos tetos"
      icon={<Wallet className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />}>
      {open && <BaseForm view={view} currentMonth={currentMonth} householdId={householdId} money={money} onClose={onClose} onSaved={onSaved} />}
    </DialogShell>
  );
}

function BaseForm({ view, currentMonth, householdId, money, onClose, onSaved }: {
  view: IncomeBaseView | null | undefined;
  currentMonth: string;
  householdId: string | undefined;
  money: (cents: number) => string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [text, setText] = useState(view?.current ? view.current.amount.toFixed(2).replace('.', ',') : '');
  const [error, setError] = useState<string | null>(null);
  const set = useSetIncomeBase();

  const save = async () => {
    const check = validateIncomeBase(text);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    try {
      await set.mutateAsync(incomeBaseUpdate(check.amount, currentMonth, householdId));
      onSaved(`Renda-base de ${money(Math.round(check.amount * 100))} salva, valendo a partir de ${monthLabelPt(currentMonth)}.`);
    } catch (err) {
      setError(getErrorMessage(err, 'Não foi possível salvar a renda-base. Tente de novo.'));
    }
  };

  return (
    <div className="space-y-4">
      <p className={`text-sm ${MUTED_CLS}`}>É o valor sobre o qual os percentuais dos tetos são calculados. Um 13º ou férias não aumentam o teto: a base só muda quando você muda aqui.</p>
      <div>
        <label htmlFor="spending-base-field" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">Renda-base por mês (R$)</label>
        <input id="spending-base-field" type="text" inputMode="decimal" autoComplete="off" value={text} disabled={set.isPending}
          onChange={(e) => { setText(e.target.value); setError(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
          placeholder="Ex.: 5.000,00" className={INPUT_CLS} data-testid="base-field" />
      </div>
      {view?.suggestion && (
        <button type="button" disabled={set.isPending} onClick={() => { setText(view.suggestion!.amount.toFixed(2).replace('.', ',')); setError(null); }}
          className="min-h-[44px] rounded-lg border border-gray-200 px-3 text-sm text-gray-900 dark:border-gray-800 dark:text-white">
          Usar o líquido habitual da Renda ({money(Math.round(view.suggestion.amount * 100))})
        </button>
      )}
      <p className={`text-xs ${MUTED_CLS}`}>Vale a partir de {monthLabelPt(currentMonth)}; os meses anteriores mantêm a renda-base que tinham.</p>
      {error && <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400" data-testid="base-error">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} disabled={set.isPending} className={BTN_SECONDARY}>Cancelar</button>
        <button type="button" onClick={() => void save()} disabled={set.isPending} className={BTN_PRIMARY} data-testid="base-save">{set.isPending ? 'Salvando…' : 'Salvar renda-base'}</button>
      </div>
    </div>
  );
}
