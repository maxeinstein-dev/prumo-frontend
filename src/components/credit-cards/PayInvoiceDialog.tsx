import { useRef, useState } from 'react';
import { usePanelInfo } from '../PanelInfo';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { maskMoneyText } from '../../utils/moneyField';
import MoneyInput from '../MoneyInput';
import { createPortal } from 'react-dom';
import { useI18n } from '../../context/I18nContext';
import { useCurrency } from '../../context/CurrencyContext';
import { formatCurrency } from '../../utils/format';
import { excessLine, excessOverOwed, parsePaymentField, paymentFieldText, previousOpenLine } from '../../utils/invoicePayment';
import { makeCardsTx } from '../../utils/cardsTexts';
import SelectCombobox from '../SelectCombobox';

export interface PayInvoiceDialogProps {
  /** "novembro/2026": the invoice being paid. */
  monthLabel: string;
  /** What is left to pay of THIS invoice (reais): the text and the field start with it. */
  suggestedAmount: number;
  /** What is still open of the earlier invoices (reais); 0 hides the line. */
  previousOpenAmount: number;
  /** Tap on that line: leaves the modal and opens the previous invoice. */
  onGoToPreviousOpen?: () => void;
  accounts: { id: string; name: string }[];
  /** The account the dialog starts with (the card's paying account); empty or absent: none selected. */
  defaultAccountId?: string;
  pending: boolean;
  onConfirm: (payment: { sourceAccountId: string; amount: number }) => void;
  onClose: () => void;
}

/** "Pagar fatura". Mounted only while open, so the field starts again from the suggestion each time. */
export default function PayInvoiceDialog({ monthLabel, suggestedAmount, previousOpenAmount, onGoToPreviousOpen, accounts, defaultAccountId, pending, onConfirm, onClose }: PayInvoiceDialogProps) {
  const { t } = useI18n();
  const { baseCurrency } = useCurrency();
  const [sourceAccountId, setSourceAccountId] = useState(() => (defaultAccountId && accounts.some((a) => a.id === defaultAccountId) ? defaultAccountId : ''));
  const [text, setText] = useState(() => maskMoneyText(paymentFieldText(suggestedAmount)));
  const amount = parsePaymentField(text);
  // Above what is owed (this invoice + the earlier open ones) the excess becomes credit on the card: ask first
  const excess = excessOverOwed(amount, suggestedAmount, previousOpenAmount);
  const [confirmingExcess, setConfirmingExcess] = useState(false);
  const cx = makeCardsTx(t);
  const tt = t as unknown as Record<string, string | undefined>;
  // A window like the others (P47 #22): focus in and back, Tab kept inside, Esc closes
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, panelRef, onClose);

  // P47 #19: the hint of the amount opens with the "i" of the field
  const amountInfo = usePanelInfo(tt.paymentAmountHint || cx('cardsAmountHint'), tt.amount || cx('cardsAmount'), { compact: true });

  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto">
      <div className="fixed inset-0 bg-black/40 transition-opacity" onClick={onClose} aria-hidden="true" />
      <div className="flex min-h-full items-center justify-center p-4">
        <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tt.payInvoice || cx('cardsPayInvoice')} className="outline-none relative w-full sm:w-96 max-w-md p-6 border rounded-lg bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800">
          <h3 className="text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 pb-4 border-b border-gray-100 dark:border-gray-800">
            {tt.payInvoice || cx('cardsPayInvoice')}
          </h3>
          <p className="text-sm font-light text-gray-600 dark:text-gray-400 mb-2">
            {/* P47 #19: the amount is in the field below (filled with it): the text names the invoice only */}
            {tt.payInvoiceDescription || cx('cardsPayDescription')} {monthLabel}.
          </p>
          {previousOpenAmount > 0 && (
            <button
              type="button"
              onClick={onGoToPreviousOpen}
              disabled={!onGoToPreviousOpen}
              className="mb-6 text-left text-xs font-light text-primary-600 dark:text-primary-400 underline-offset-2 hover:underline"
            >
              {previousOpenLine(previousOpenAmount, cx)}: {formatCurrency(previousOpenAmount, baseCurrency)}
            </button>
          )}

          <div className="space-y-4 mt-4">
            <div>
              <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">{tt.paymentAccount || cx('cardsPaymentAccount')}</label>
              <SelectCombobox
                value={sourceAccountId}
                onValueChange={setSourceAccountId}
                options={[{ value: '', label: tt.selectAccount || cx('cardsSelectAccount') }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
                placeholder={tt.selectAccount || cx('cardsSelectAccount')}
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <label htmlFor="pay-invoice-amount" className="block text-sm font-light text-gray-500 dark:text-gray-400">
                  {tt.amount || cx('cardsAmount')}
                </label>
                {amountInfo.button}
              </div>
              {amountInfo.text}
              <MoneyInput
                id="pay-invoice-amount"
                value={text}
                // Focusing selects the suggestion, so typing replaces it instead of landing in the middle of "1.214,80".
                onValueChange={(next) => { setConfirmingExcess(false); setText(next); }}
                placeholder={paymentFieldText(suggestedAmount)}
                className="block w-full px-3 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 sm:text-sm font-light tracking-tight"
              />
              {/* the second number only when it differs: a partial payment keeps the total of the invoice in sight */}
              {Math.round(amount * 100) !== Math.round(suggestedAmount * 100) && (
                <p className="mt-1 text-xs font-light text-gray-500 dark:text-gray-400" data-testid="pay-invoice-total">
                  {cx('cardsInvoiceTotalLine', { amount: formatCurrency(suggestedAmount, baseCurrency) })}
                </p>
              )}
            </div>

            {confirmingExcess && excess > 0 && (
              <p role="alert" className="text-sm font-light text-amber-700 dark:text-amber-300">{excessLine(excess, cx)}</p>
            )}

            <div className="flex flex-col gap-3 pt-6 border-t border-gray-100 dark:border-gray-800">
              <button
                type="button"
                onClick={() => {
                  if (excess > 0 && !confirmingExcess) {
                    setConfirmingExcess(true);
                    return;
                  }
                  onConfirm({ sourceAccountId, amount });
                }}
                disabled={!sourceAccountId || amount <= 0 || pending}
                className="w-full px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed order-1"
              >
                {confirmingExcess && excess > 0 ? cx('cardsPayAnyway') : tt.confirmInvoicePayment || cx('cardsConfirmPayment')}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full px-4 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 hover:opacity-70 transition-opacity order-2"
              >
                {tt.cancel || cx('cardsCancel')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
