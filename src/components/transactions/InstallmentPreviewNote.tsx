import { installmentPreview } from '../../utils/installmentScreens';

interface InstallmentPreviewNoteProps {
  /** Total of the purchase, as typed. */
  total: number;
  installments: number;
  /** Purchase day, YYYY-MM-DD. */
  date: string;
  /** Effective closing day of the card (null: the calendar month). */
  closingDay?: number | null;
  /** false: no card chosen yet, so the invoice cannot be told and only the amounts are shown. */
  hasCard?: boolean;
}

/** "3x de R$ 33,34 + 33,33 + 33,33, primeira na fatura de janeiro": what will be saved, said before saving it. */
export const InstallmentPreviewNote = ({ total, installments, date, closingDay, hasCard = true }: InstallmentPreviewNoteProps) => {
  const preview = installmentPreview({ total, installments, date, closingDay, withInvoice: hasCard });
  if (!preview) return null;
  return (
    <p className="text-sm text-gray-700 dark:text-gray-300" role="status" aria-live="polite">
      {preview.text}
    </p>
  );
};

export default InstallmentPreviewNote;
