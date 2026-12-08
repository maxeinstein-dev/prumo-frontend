import { X } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { makeCardsTx } from '../../utils/cardsTexts';

interface CreditCardModalHeaderProps {
  isEditing: boolean;
  onClose: () => void;
}

export const CreditCardModalHeader = ({ isEditing, onClose }: CreditCardModalHeaderProps) => {
  const { t } = useI18n();
  const cx = makeCardsTx(t);

  return (
    <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700 px-6 py-4">
      <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
        {isEditing ? (t.editCreditCard || cx('cardsEditCreditCard')) : (t.newCreditCard || cx('cardsNewCreditCard'))}
      </h2>
      <button
        type="button"
        onClick={onClose}
        aria-label={t.close}
        className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
      >
        <X className="h-6 w-6" aria-hidden="true" />
      </button>
    </div>
  );
};
