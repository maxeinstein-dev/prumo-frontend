import { useI18n } from '../../context/I18nContext';
import { useCurrency } from '../../context/CurrencyContext';
import { formatCurrency } from '../../utils/format';
import { belowReferenceText } from '../../utils/review';
import { reviewText } from '../../utils/reviewTexts';

/**
 * P26 L4: "10% abaixo do que era (R$ 200,00)" for a budget reduced from the review (it carries the average it started
 * from). A piece of its own, so it moves with the budget wherever the budget is shown. Nothing for a budget set by hand.
 */
export function BudgetReferenceNote({ limit, referenceAmount, className = '' }: { limit: number; referenceAmount?: number | null; className?: string }) {
  const { t } = useI18n();
  const { baseCurrency } = useCurrency();
  const text = belowReferenceText(limit, referenceAmount, ((key: never, vars?: Record<string, string | number>) => reviewText(t, key, vars)) as never, (cents) => formatCurrency(cents / 100, baseCurrency));
  if (!text) return null;
  return <p className={`text-xs font-light text-gray-500 dark:text-gray-400 ${className}`}>{text}</p>;
}
