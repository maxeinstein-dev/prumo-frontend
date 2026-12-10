const g = globalThis as any;
g.__toasts ??= [];
const api = {
  success: (m: string) => g.__toasts.push(['success', m]),
  error: (m: string) => g.__toasts.push(['error', m]),
  warning: (m: string) => g.__toasts.push(['warning', m]),
  // P34 L3: a notice with a button; the scenario presses it through __toastActions
  successWithAction: (m: string, action: { label: string; onClick: () => void }) => { g.__toasts.push(['success', m, action.label]); (g.__toastActions ??= []).push(action); },
  showToast: (m: string, kind?: string) => g.__toasts.push([kind ?? 'info', m]),
};
export const useToastContext = () => api;
