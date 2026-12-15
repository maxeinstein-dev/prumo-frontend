import { useRef, useState } from 'react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { createPortal } from 'react-dom';
import { AlertCircle } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { useCurrency } from '../../context/CurrencyContext';
import { formatCurrency } from '../../utils/format';
import { defaultUndoPayment, type InvoicePaymentRow } from '../../utils/invoicePayment';

export interface UndoPaymentDialogProps {
  /** The payments of the invoice, the most recent first. */
  payments: InvoicePaymentRow[];
  pending: boolean;
  /** Undoes ONE payment: the chosen one (the most recent by default). */
  onConfirm: (transactionId: string) => void;
  onClose: () => void;
}

/** "Desfazer pagamento": one payment at a time. With several, they are listed with amount and date. */
export default function UndoPaymentDialog({ payments, pending, onConfirm, onClose }: UndoPaymentDialogProps) {
  const { t } = useI18n();
  const { baseCurrency } = useCurrency();
  const tt = t as unknown as Record<string, string | undefined>;
  const [selectedId, setSelectedId] = useState<string>(() => defaultUndoPayment(payments)?.id ?? '');
  const several = payments.length > 1;
  // A window like the others (P47 #22): focus in and back, Tab kept inside, Esc closes
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, panelRef, onClose);

  return createPortal(
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Desfazer pagamento" className="outline-none bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg w-full max-w-md p-6">
        <div className="flex items-center gap-3 text-red-500 mb-6 pb-6 border-b border-gray-100 dark:border-gray-800">
          <AlertCircle className="h-6 w-6" />
          <h3 className="text-xl font-light tracking-tight text-gray-900 dark:text-white">{tt.undoInvoicePayment || 'Desfazer pagamento'}</h3>
        </div>
        {several ? (
          <fieldset className="mb-8">
            <legend className="text-sm font-light text-gray-600 dark:text-gray-400 mb-3">
              Esta fatura tem {payments.length} pagamentos. Desfaz um por vez: o mais recente vem marcado.
            </legend>
            <ul className="space-y-2">
              {payments.map((p) => (
                <li key={p.id}>
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-md border border-gray-200 dark:border-gray-800 px-3 py-2 text-sm font-light text-gray-900 dark:text-white">
                    <input type="radio" name="undo-payment" value={p.id} checked={p.id === selectedId} onChange={() => setSelectedId(p.id)} />
                    <span className="tabular-nums">{formatCurrency(p.amount, baseCurrency)}</span>
                    <span className="text-gray-500 dark:text-gray-400">{p.dateLabel}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : (
          <p className="text-sm font-light text-gray-600 dark:text-gray-400 mb-8">
            {tt.undoInvoicePaymentDescription || 'Tem certeza que deseja desfazer o pagamento desta fatura?'}
          </p>
        )}

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => onConfirm(selectedId)}
            disabled={pending || !selectedId}
            className="w-full px-4 py-2.5 text-sm font-light tracking-tight text-white bg-red-500 dark:bg-red-500 border border-red-500 dark:border-red-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed order-1"
          >
            {tt.undoInvoicePayment || 'Desfazer pagamento'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full px-4 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 hover:opacity-70 transition-opacity order-2"
          >
            {tt.cancel || 'Cancelar'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
