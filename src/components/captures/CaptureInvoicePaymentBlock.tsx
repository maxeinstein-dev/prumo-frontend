import { useId } from 'react';
import { CreditCard } from 'lucide-react';
import { INPUT_CLS, LABEL_CLS, MUTED_CLS } from '../people/ui';
import { invoiceCards, invoiceMonths, suggestionText, type InvoiceChoice, type InvoicePaymentOptions } from '../../utils/captureInvoicePayment';

const TOUCH = 'min-h-[44px]';

interface CaptureInvoicePaymentBlockProps {
  options: InvoicePaymentOptions;
  on: boolean;
  choice: InvoiceChoice;
  disabled: boolean;
  onToggle: (on: boolean) => void;
  onChoice: (choice: InvoiceChoice) => void;
}

/**
 * "É o pagamento de uma fatura" in the confirmation of a capture: the debit of a card invoice payment. Turned on, the user
 * picks the card and the invoice; a month whose payment is already written is matched (nothing new), any other is paid
 * from the account of the capture. It always starts off; a payment or an open invoice of the same value is shown as a
 * suggestion, with its card and invoice already picked, and one tap turns it on (decided on 03/12/2026).
 */
const CaptureInvoicePaymentBlock = ({ options, on, choice, disabled, onToggle, onChoice }: CaptureInvoicePaymentBlockProps) => {
  const ids = { toggle: useId(), card: useId(), month: useId(), note: useId() };
  const cards = invoiceCards(options);
  const months = choice.cardAccountId ? invoiceMonths(options, choice.cardAccountId) : [];
  const note = suggestionText(options);
  const matched = months.find((m) => m.month === choice.month)?.transactionId ?? null;

  const chooseCard = (cardAccountId: string) => {
    const list = invoiceMonths(options, cardAccountId);
    const keep = list.some((m) => m.month === choice.month);
    onChoice({ cardAccountId, month: keep ? choice.month : '' });
  };

  return (
    <div className="space-y-3 rounded-md border border-gray-200 dark:border-gray-800 px-3 py-3" data-testid="capture-invoice-payment">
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
          <CreditCard className="h-4 w-4" aria-hidden="true" />
          É o pagamento de uma fatura
        </span>
      </label>
      {note && (
        <p id={ids.note} role="note" className="rounded-md bg-primary-50 dark:bg-primary-900/30 px-3 py-2 text-xs font-light text-primary-800 dark:text-primary-200">
          {note}
        </p>
      )}
      {on && (
        <>
          {cards.length === 0 ? (
            <p className={`text-xs font-light ${MUTED_CLS}`}>Nenhum cartão de crédito ativo neste espaço.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={ids.card} className={LABEL_CLS}>Cartão</label>
                <select id={ids.card} value={choice.cardAccountId} disabled={disabled} onChange={(e) => chooseCard(e.target.value)} className={`${INPUT_CLS} ${TOUCH}`}>
                  <option value="">Escolher</option>
                  {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={ids.month} className={LABEL_CLS}>Fatura</label>
                <select
                  id={ids.month}
                  value={choice.month}
                  disabled={disabled || !choice.cardAccountId}
                  onChange={(e) => onChoice({ ...choice, month: e.target.value })}
                  className={`${INPUT_CLS} ${TOUCH}`}
                >
                  <option value="">Escolher</option>
                  {months.map((m) => <option key={m.month} value={m.month}>{m.label}</option>)}
                </select>
              </div>
            </div>
          )}
          <p className={`text-xs font-light ${MUTED_CLS}`}>
            {matched
              ? 'O pagamento desta fatura já está lançado: a captura só fica ligada a ele, sem lançar de novo.'
              : 'Lança o pagamento da fatura saindo da conta abaixo, como o "Pagar fatura": não vira despesa.'}
          </p>
        </>
      )}
    </div>
  );
};

export default CaptureInvoicePaymentBlock;
