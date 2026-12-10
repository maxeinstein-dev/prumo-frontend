import { useAppTx } from '../utils/appTexts';
import { X, CheckCircle, XCircle, Info, AlertTriangle } from 'lucide-react';
import { Toast } from '../hooks/useToast';

interface ToastContainerProps {
  toasts: Toast[];
  onRemove: (id: string) => void;
}

const ToastItem = ({ toast, onRemove }: { toast: Toast; onRemove: (id: string) => void }) => {
  const tx = useAppTx();
  const icons = {
    success: CheckCircle,
    error: XCircle,
    info: Info,
    warning: AlertTriangle,
  };

  const colors = {
    success: 'bg-green-50 border-green-200 text-green-800',
    error: 'bg-red-50 border-red-200 text-red-800',
    info: 'bg-blue-50 border-blue-200 text-blue-800',
    warning: 'bg-yellow-50 border-yellow-200 text-yellow-800',
  };

  const Icon = icons[toast.type];

  return (
    <div
      className={`
        flex items-start p-4 rounded-lg border shadow-lg mb-2 animate-in slide-in-from-top-5
        ${colors[toast.type]}
      `}
    >
      <Icon className="h-5 w-5 mr-3 flex-shrink-0 mt-0.5" />
      <div className="flex-1 text-sm font-medium">{toast.message}</div>
      {toast.action && (
        <button
          onClick={() => {
            toast.action?.onClick();
            onRemove(toast.id);
          }}
          className="ml-3 flex-shrink-0 text-sm font-semibold underline underline-offset-2 hover:opacity-80"
        >
          {toast.action.label}
        </button>
      )}
      <button
        onClick={() => onRemove(toast.id)}
        aria-label={tx('appTcClose')}
        className="ml-3 flex-shrink-0 text-gray-400 hover:text-gray-600"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
};

export const ToastContainer = ({ toasts, onRemove }: ToastContainerProps) => {
  if (toasts.length === 0) return null;

  return (
    // Desktop: top right, below the phone's status bar inside the Android app (env() is 0 in the browser, so it keeps top-4).
    // Below 768 px (P41 L1): at the bottom, above the tab bar (58 px) and the "+" button (12 px + 56 px), plus 8 px of air;
    // at the top it covered the header and the month selector. !top-auto beats the inline top.
    <div
      className="fixed right-4 z-[110] w-[calc(100%-2rem)] max-w-sm space-y-2 max-md:!top-auto max-md:bottom-[calc(58px+env(safe-area-inset-bottom,0px)+12px+56px+8px)]"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onRemove={onRemove} />
      ))}
    </div>
  );
};

