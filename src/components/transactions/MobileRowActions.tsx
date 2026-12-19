import { useRef } from 'react';
import { CheckCircle, Clock, Edit, Eye, Trash2, Undo2, Users, X } from 'lucide-react';
import type { RowAction } from '../../utils/extratoMobile';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useI18n } from '../../context/I18nContext';
import { statementText, type StatementTextKey } from '../../utils/statementTexts';

const TOUCH = 'min-h-[44px]';

const LABEL_KEYS: Record<RowAction, StatementTextKey> = {
  view: 'statementActionView',
  confirm: 'statementActionConfirm',
  markAsPaid: 'statementActionMarkAsPaid',
  markAsPending: 'statementActionMarkAsPending',
  edit: 'statementActionEdit',
  split: 'statementActionSplit',
  refund: 'statementActionRefund',
  delete: 'statementActionDelete',
};

const ICONS: Record<RowAction, typeof Eye> = {
  view: Eye,
  confirm: CheckCircle,
  markAsPaid: CheckCircle,
  markAsPending: Clock,
  edit: Edit,
  split: Users,
  refund: Undo2,
  delete: Trash2,
};

interface MobileRowActionsProps {
  /** The row's name, for the sheet title. */
  title: string;
  /** The actions the row offers (rowActions in utils/extratoMobile). */
  actions: RowAction[];
  /** "Confirmar pagamento" or "Confirmar recebimento", the same words as the desktop menu. */
  confirmLabel: string;
  /** Runs the action. The sheet closes first, so the page's own dialogs (confirm delete, dividing) open on top. */
  onAction: (action: RowAction) => void;
  onClose: () => void;
}

/**
 * The "more options" of a row on the phone: a sheet that rises from the bottom. Closes on the button, on the backdrop
 * and with Esc. Each button is 44 px tall.
 */
const MobileRowActions = ({ title, actions, confirmLabel, onAction, onClose }: MobileRowActionsProps) => {
  const { t } = useI18n();
  // The page passes a new onClose on every render: keep the latest one, and let the listener and the focus happen once.
  const closeLatest = useRef(onClose);
  closeLatest.current = onClose;
  useBackLayer(true, onClose);

  // A window like the others (P47 #24): the focus starts on "close", Tab stays inside, Esc closes (the top window only),
  // and the focus goes back to the row when it closes
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, panelRef, () => closeLatest.current());

  return (
    // A sheet from below on the phone; from 768 px up a centered window
    <div className="fixed inset-0 z-40 flex items-end md:items-center md:justify-center md:p-6">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="row-actions-title"
        tabIndex={-1}
        className="relative max-h-[92%] w-full overflow-y-auto overflow-x-hidden rounded-t-[26px] bg-rc-card px-4 pt-2 outline-none md:max-w-md md:rounded-[26px]"
        style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-rc-line md:hidden" aria-hidden="true" />
        <div className="flex items-center gap-2">
          <h2 id="row-actions-title" className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h2>
          <button
            data-initial-focus
            type="button"
            onClick={onClose}
            aria-label={statementText(t, 'statementCloseActions')}
            className={`${TOUCH} flex w-11 items-center justify-center rounded-xl text-rc-ink2`}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <ul className="mt-2 space-y-1">
          {actions.map((action) => {
            const Icon = ICONS[action];
            const danger = action === 'delete';
            return (
              <li key={action}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAction(action);
                  }}
                  className={`${TOUCH} flex w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] ${
                    danger ? 'text-rc-red' : 'text-rc-ink'
                  }`}
                >
                  <Icon className="h-5 w-5 flex-none" aria-hidden="true" />
                  {action === 'confirm' ? confirmLabel : statementText(t, LABEL_KEYS[action])}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};

export default MobileRowActions;
