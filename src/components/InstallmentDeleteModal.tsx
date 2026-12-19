import { useEffect, useId, useRef } from 'react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { createPortal } from 'react-dom';
import { useI18n } from '../context/I18nContext';
import { useCurrency } from '../context/CurrencyContext';
import { formatCurrency } from '../utils/format';
import { closedInvoiceWarning, deleteScopes, installmentTag, type InstallmentDeleteScope } from '../utils/installmentScreens';
import { statementText } from '../utils/statementTexts';
import { AlertTriangle, X, Trash2, Layers, ListEnd } from 'lucide-react';

interface InstallmentDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The scope the user chose: only this installment, this and the following ones, or the whole purchase. */
  onDelete: (scope: InstallmentDeleteScope) => void;
  /** What the dialog is about: the installment on screen. */
  description: string;
  installmentNumber?: number | null;
  totalInstallments?: number | null;
  amount: number;
  /** How many installments each option would delete that already sit in a closed invoice. */
  closedCounts?: { following: number; all: number };
  /** P48 ticket 03: the purchase has linked refunds: the dialog says the next step asks what to do with them. */
  hasRefunds?: boolean;
}

const InstallmentDeleteModal = ({
  isOpen,
  onClose,
  onDelete,
  description,
  installmentNumber,
  totalInstallments,
  amount,
  closedCounts,
  hasRefunds,
}: InstallmentDeleteModalProps) => {
  const { t } = useI18n();
  const { baseCurrency } = useCurrency();
  // A window like the others (P47 #22): announced as one, focus in and back, Tab kept inside, Esc closes
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(isOpen, panelRef, onClose);
  const tag = installmentTag(installmentNumber, totalInstallments);
  const scopes = deleteScopes(installmentNumber, totalInstallments);
  const warningTexts = { one: t.installmentClosedInvoiceOne, many: t.installmentClosedInvoiceMany };
  const warningAll = closedInvoiceWarning(closedCounts?.all ?? 0, warningTexts);
  const warningFollowing = closedInvoiceWarning(closedCounts?.following ?? 0, warningTexts);

  // Handler para fechar com ESC e prevenir scroll do body
  useEffect(() => {
    if (!isOpen) return;
    
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] overflow-y-auto">
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-black/60 transition-opacity" 
        onClick={onClose}
        aria-hidden="true"
      />
      
      {/* Scrollable Container */}
      <div className="flex min-h-full items-center justify-center p-4">
        {/* Modal Card */}
        <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="outline-none relative w-full sm:w-[450px] max-w-lg p-6 border shadow-2xl rounded-lg bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 animate-in fade-in zoom-in duration-200">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center">
              <div className="flex-shrink-0 bg-red-100 dark:bg-red-900/30 rounded-full p-2 mr-3">
                <AlertTriangle className="h-6 w-6 text-red-600 dark:text-red-400" />
              </div>
              <h3 id={titleId} className="text-xl font-bold text-gray-900 dark:text-gray-100">
                {t.installmentDeleteTitle}
              </h3>
            </div>
            <button
              onClick={onClose}
              aria-label={t.closeModal}
              className="text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-gray-400 transition-colors"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          <div className="mb-6 rounded-lg bg-gray-50 dark:bg-gray-900/40 p-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold text-gray-900 dark:text-gray-100 truncate" title={description}>
                {description}
                {tag && <span className="ml-2 text-sm font-medium text-gray-500 dark:text-gray-400">{tag}</span>}
              </span>
              <span className="whitespace-nowrap font-semibold text-gray-900 dark:text-gray-100">{formatCurrency(amount, baseCurrency)}</span>
            </div>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{t.installmentDeleteMessage}</p>
            {hasRefunds && (
              <p data-testid="installment-refunds-warning" className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-400">
                {statementText(t, 'statementInstallmentRefundsWarning')}
              </p>
            )}
          </div>

          <div className="space-y-3">
            {scopes.includes('all') && (
              <button
                onClick={() => {
                  onDelete('all');
                  onClose();
                }}
                className="w-full flex items-center justify-between p-4 border-2 border-red-100 dark:border-red-900/20 bg-red-50/50 dark:bg-red-900/10 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all group"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 group-hover:scale-110 transition-transform">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div className="text-left">
                    <div className="font-bold text-gray-900 dark:text-gray-100">{t.deleteAllInstallments}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">{t.deleteAllInstallmentsHint}</div>
                    {warningAll && <div className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">{warningAll}</div>}
                  </div>
                </div>
              </button>
            )}

            {scopes.includes('following') && (
              <button
                onClick={() => {
                  onDelete('following');
                  onClose();
                }}
                className="w-full flex items-center justify-between p-4 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 rounded-xl transition-all group"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 group-hover:scale-110 transition-transform">
                    <ListEnd className="h-5 w-5" />
                  </div>
                  <div className="text-left">
                    <div className="font-bold text-gray-900 dark:text-gray-100">{t.deleteAllSubsequentInstallments}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">{t.deleteAllSubsequentHint}</div>
                    {warningFollowing && <div className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">{warningFollowing}</div>}
                  </div>
                </div>
              </button>
            )}

            <button
              onClick={() => {
                onDelete('one');
                onClose();
              }}
              className="w-full flex items-center justify-between p-4 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 rounded-xl transition-all group"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 group-hover:scale-110 transition-transform">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div className="text-left">
                  <div className="font-bold text-gray-900 dark:text-gray-100">{t.deleteOnlyThisInstallment}</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{t.deleteOnlyThisHint}</div>
                </div>
              </div>
            </button>

            <button
              onClick={onClose}
              className="w-full py-3 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
            >
              {t.cancel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default InstallmentDeleteModal;

