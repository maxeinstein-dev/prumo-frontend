import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Trash2, Undo2, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useI18n } from '../../context/I18nContext';
import { statementText } from '../../utils/statementTexts';
import { refundsDeleteMessage, type RefundsOnDelete } from '../../utils/refundLink';

interface RefundsDeleteModalProps {
  /** How many refunds are linked to the purchase; null closes the window. */
  count: number | null;
  /** The description of the purchase, as the list shows it. */
  description: string;
  onChoose: (refunds: RefundsOnDelete) => void;
  onClose: () => void;
}

const OPTION = 'w-full min-h-[44px] flex items-center gap-3 p-4 rounded-xl border text-left transition-colors';

/**
 * P48 ticket 02: deleting a purchase with linked refunds asks what happens to them (decision of 18/12/2026): "Apagar também
 * os estornos" (DELETE ?refunds=delete) or "Manter os estornos" (?refunds=keep, they stay as loose refunds).
 */
export default function RefundsDeleteModal({ count, description, onChoose, onClose }: RefundsDeleteModalProps) {
  const { t } = useI18n();
  const isOpen = count !== null;
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(isOpen, panelRef, onClose);
  if (!isOpen) return null;
  const text = (key: Parameters<typeof statementText>[1]) => statementText(t, key);

  return createPortal(
    <div className="fixed inset-0 z-[70] overflow-y-auto">
      <div className="fixed inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          data-testid="refunds-delete"
          className="outline-none relative w-full sm:w-[450px] max-w-lg p-6 border shadow-2xl rounded-lg bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center min-w-0">
              <div className="flex-shrink-0 bg-red-100 dark:bg-red-900/30 rounded-full p-2 mr-3">
                <AlertTriangle className="h-6 w-6 text-red-600 dark:text-red-400" aria-hidden="true" />
              </div>
              <h3 id={titleId} className="text-lg font-bold text-gray-900 dark:text-gray-100">
                {text('statementRefundsDeleteTitle')}
              </h3>
            </div>
            <button type="button" onClick={onClose} aria-label={t.closeModal} className="min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-400 hover:text-gray-500">
              <X className="h-6 w-6" />
            </button>
          </div>

          <div className="mb-4 rounded-lg bg-gray-50 dark:bg-gray-900/40 p-3">
            <p className="font-semibold text-gray-900 dark:text-gray-100 truncate" title={description}>{description}</p>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{refundsDeleteMessage(count, (key, vars) => statementText(t, key, vars))}</p>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => onChoose('delete')}
              className={`${OPTION} border-red-100 dark:border-red-900/20 bg-red-50/50 dark:bg-red-900/10 hover:bg-red-50 dark:hover:bg-red-900/20`}
            >
              <Trash2 className="h-5 w-5 flex-none text-red-600 dark:text-red-400" aria-hidden="true" />
              <span>
                <span className="block font-bold text-gray-900 dark:text-gray-100">{text('statementRefundsDeleteBoth')}</span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">{text('statementRefundsDeleteBothHint')}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => onChoose('keep')}
              className={`${OPTION} border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700`}
            >
              <Undo2 className="h-5 w-5 flex-none text-gray-600 dark:text-gray-400" aria-hidden="true" />
              <span>
                <span className="block font-bold text-gray-900 dark:text-gray-100">{text('statementRefundsDeleteKeep')}</span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">{text('statementRefundsDeleteKeepHint')}</span>
              </span>
            </button>
            <button type="button" onClick={onClose} className="w-full min-h-[44px] py-3 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700">
              {t.cancel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
