import { loadFailureMessage, loadFailureRetry } from '../utils/loadFailure';
import { useAppTx } from '../utils/appTexts';

interface LoadFailureNoticeProps {
  onRetry: () => void;
  /** Overrides the default message ("Não foi possível carregar os dados."). */
  message?: string;
  className?: string;
}

/**
 * Shown in place of an empty state when a list failed to load and there is nothing to show: a failure is not "no
 * transactions". Same pattern as the new screens (message with role="alert" and a "Tentar de novo" button).
 */
export const LoadFailureNotice = ({ onRetry, message, className = '' }: LoadFailureNoticeProps) => {
  useAppTx(); // follows the language: loadFailureMessage() reads the one in effect
  return (
  <div role="alert" className={`space-y-2 py-6 text-center ${className}`}>
    <p className="text-sm text-rc-red">{message ?? loadFailureMessage()}</p>
    <button
      type="button"
      onClick={onRetry}
      className="min-h-[44px] rounded-xl border border-rc-line px-4 text-sm font-medium text-rc-ink"
    >
      {loadFailureRetry()}
    </button>
  </div>
  );
};

export default LoadFailureNotice;
