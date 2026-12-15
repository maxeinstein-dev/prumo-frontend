import { useRef } from 'react';
import { useBackLayer } from '../hooks/useBackLayer';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useAppTx } from '../utils/appTexts';

interface DiscardConfirmProps {
  /** Keep editing: the question goes away and the form stays as it was. */
  onKeep: () => void;
  /** Throw away what was typed and close the form. */
  onDiscard: () => void;
}

/**
 * Asked before a sheet or form that holds typed data closes (X, Cancel, backdrop, Esc, Android back).
 * It is its own back layer, so the back button answers "keep editing" first, and it takes Esc for the same answer.
 */
const DiscardConfirm = ({ onKeep, onDiscard }: DiscardConfirmProps) => {
  const tx = useAppTx();
  useBackLayer(true, onKeep);
  // On top of the form (P47 #22): Esc answers "keep editing" for this question only, Tab stays in it, and the focus goes
  // back to where it was in the form
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, panelRef, onKeep);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onKeep} aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="discard-confirm-title"
        className="outline-none relative w-full max-w-sm rounded-2xl bg-white p-5 text-gray-900 shadow-xl dark:bg-gray-900 dark:text-white"
      >
        <h2 id="discard-confirm-title" className="text-base font-semibold">{tx('appDiscardTitle')}</h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{tx('appDiscardText')}</p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            data-initial-focus
            onClick={onKeep}
            className="min-h-[44px] w-full rounded-xl bg-rc-accent px-4 text-sm font-medium text-rc-onAccent sm:w-auto"
          >
            {tx('appDiscardKeep')}
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="min-h-[44px] w-full rounded-xl border border-gray-200 px-4 text-sm font-medium text-red-600 dark:border-gray-700 dark:text-red-400 sm:w-auto"
          >
            {tx('appDiscardDrop')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DiscardConfirm;
