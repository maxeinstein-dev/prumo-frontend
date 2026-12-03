import { useEffect, useId } from 'react';
import { Receipt } from 'lucide-react';
import { useCurrencyMask } from '../../hooks/useCurrencyMask';
import { INPUT_CLS, MUTED_CLS } from '../people/ui';
import {
  candidateDetail,
  differenceCents,
  differenceText,
  suggestionText,
  type CapturePaymentOptions,
  type PaymentAmounts,
  type PaymentCandidate,
} from '../../utils/captureBillPayment';
import { formatCurrency } from '../../utils/format';

const TOUCH = 'min-h-[44px]';

interface CaptureBillPaymentBlockProps {
  options: CapturePaymentOptions;
  on: boolean;
  selected: string[];
  amounts: PaymentAmounts;
  disabled: boolean;
  onToggle: (on: boolean) => void;
  onSelected: (selected: string[]) => void;
  onAmount: (key: string, amount: number) => void;
}

/** One bill: a checkbox and, for a bill still to pay, the value paid for it (the bill's own value to start with). */
const BillRow = ({ candidate, checked, amount, disabled, onToggle, onAmount }: {
  candidate: PaymentCandidate;
  checked: boolean;
  amount: number | undefined;
  disabled: boolean;
  onToggle: (checked: boolean) => void;
  onAmount: (amount: number) => void;
}) => {
  const ids = { check: useId(), amount: useId() };
  const mask = useCurrencyMask(amount ?? candidate.amount);
  const editable = candidate.kind !== 'existing';
  useEffect(() => {
    if (editable) onAmount(mask.numericValue);
    // onAmount changes on every render of the parent; the typed value is what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mask.numericValue, editable]);

  return (
    <li className="flex items-start gap-3 py-2">
      <input
        id={ids.check}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onToggle(e.target.checked)}
        className="mt-3 h-5 w-5 shrink-0 accent-primary-600"
      />
      <label htmlFor={ids.check} className={`${TOUCH} flex-1 min-w-0 flex flex-col justify-center text-sm font-light text-gray-900 dark:text-white`}>
        <span className="break-words">{candidate.description || 'Conta'}</span>
        <span className={`text-xs ${MUTED_CLS}`}>{candidateDetail(candidate)}</span>
      </label>
      {editable ? (
        <div className="w-28 shrink-0">
        <input
          id={ids.amount}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={`Valor pago de ${candidate.description || 'conta'}`}
          disabled={disabled || !checked}
          value={mask.value}
          onChange={mask.onChange}
          className={`${INPUT_CLS} ${TOUCH} text-right`}
        />
        </div>
      ) : (
        <span className={`${TOUCH} w-28 shrink-0 flex items-center justify-end text-sm font-light text-gray-900 dark:text-white`}>
          {formatCurrency(candidate.amount)}
        </span>
      )}
    </li>
  );
};

/**
 * "É pagamento de contas" in the confirmation of a capture: the debit of a Pix or boleto that paid a card invoice,
 * occurrences of recurrences, or rows the app already paid. It always starts off; the bills whose values add up to the
 * debit come picked as a suggestion and one tap turns it on (decided on 03/12/2026). The total and the difference to the
 * captured value show as the user picks and corrects values.
 */
const CaptureBillPaymentBlock = ({ options, on, selected, amounts, disabled, onToggle, onSelected, onAmount }: CaptureBillPaymentBlockProps) => {
  const ids = { toggle: useId(), note: useId(), diff: useId() };
  const note = suggestionText(options);
  const diff = differenceCents(options, selected, amounts);
  const diffText = selected.length > 0 ? differenceText(diff) : null;

  return (
    <div className="space-y-3 rounded-md border border-gray-200 dark:border-gray-800 px-3 py-3" data-testid="capture-bill-payment">
      <label htmlFor={ids.toggle} className={`${TOUCH} flex items-center gap-3 text-sm font-light text-gray-900 dark:text-white`}>
        <input
          id={ids.toggle}
          type="checkbox"
          checked={on}
          disabled={disabled}
          onChange={(e) => onToggle(e.target.checked)}
          aria-describedby={note ? ids.note : undefined}
          className="h-5 w-5 shrink-0 accent-primary-600"
        />
        <span className="flex items-center gap-1.5">
          <Receipt className="h-4 w-4" aria-hidden="true" />
          É pagamento de contas (fatura, boletos)
        </span>
      </label>
      {note && (
        <p id={ids.note} role="note" className="rounded-md bg-primary-50 dark:bg-primary-900/30 px-3 py-2 text-xs font-light text-primary-800 dark:text-primary-200">
          {note}
        </p>
      )}
      {on && (
        <>
          {options.candidates.length === 0 ? (
            <p className={`text-xs font-light ${MUTED_CLS}`}>Nenhuma fatura em aberto nem conta do mês para ligar a esta captura.</p>
          ) : (
            <ul className="divide-y divide-gray-200 dark:divide-gray-800" aria-describedby={diffText ? ids.diff : undefined}>
              {options.candidates.map((c) => (
                <BillRow
                  key={c.key}
                  candidate={c}
                  checked={selected.includes(c.key)}
                  amount={amounts[c.key]}
                  disabled={disabled}
                  onToggle={(checked) => onSelected(checked ? [...selected, c.key] : selected.filter((k) => k !== c.key))}
                  onAmount={(amount) => onAmount(c.key, amount)}
                />
              ))}
            </ul>
          )}
          {diffText ? (
            <p id={ids.diff} role="status" className="rounded-md bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-xs font-light text-amber-800 dark:text-amber-200">
              {diffText} Ajuste os valores ou as contas marcadas.
            </p>
          ) : (
            <p className={`text-xs font-light ${MUTED_CLS}`}>
              Cada conta marcada é paga com o valor ao lado, saindo da conta abaixo; as que o app já pagou só ficam ligadas. Nada vira despesa a mais.
            </p>
          )}
        </>
      )}
    </div>
  );
};

export default CaptureBillPaymentBlock;
