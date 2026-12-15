import { useEffect, useState, type CSSProperties } from 'react';
import { useCommandMenu } from '../context/CommandMenuContext';
import { Plus } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { shellTx } from '../utils/shellTexts';
import TransactionModal, { type TransactionModalPrefill } from './TransactionModal';
import AddTransactionSheet from './mobile/AddTransactionSheet';

/**
 * The round "+" of a new launch, the same in both shells (P47 #23): it opens the add sheet (a sheet from below on the
 * phone, a centered window from 768 px up), and from there the full form with what was typed. Each shell places it.
 */
export default function AddTransactionLauncher({ className, style }: { className: string; style?: CSSProperties }) {
  const { t } = useI18n();
  const sx = shellTx(t);
  const [addOpen, setAddOpen] = useState(false);
  // The full form opened from the add sheet, with the values typed there.
  const [fullForm, setFullForm] = useState<{ prefill: TransactionModalPrefill } | null>(null);
  // Ctrl+K › "Nova transação" opens this same sheet, on the screen where it was asked
  const { registerHandler, unregisterHandler } = useCommandMenu();
  useEffect(() => {
    registerHandler('newTransaction', () => setAddOpen(true));
    return () => unregisterHandler('newTransaction');
  }, [registerHandler, unregisterHandler]);
  return (
    <>
      <button
        type="button"
        onClick={() => setAddOpen(true)}
        aria-label={sx('shellAddTransaction')}
        className={`${className} z-30 flex h-14 w-14 items-center justify-center rounded-full bg-rc-accent text-rc-onAccent shadow-lg`}
        style={style}
      >
        <Plus className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />
      </button>

      {addOpen && (
        <AddTransactionSheet
          onClose={() => setAddOpen(false)}
          onOpenFullForm={(prefill) => {
            setAddOpen(false);
            setFullForm({ prefill });
          }}
        />
      )}

      {fullForm && (
        <TransactionModal
          transaction={null}
          onClose={() => setFullForm(null)}
          defaultAccountId={null}
          prefill={fullForm.prefill}
        />
      )}
    </>
  );
}
