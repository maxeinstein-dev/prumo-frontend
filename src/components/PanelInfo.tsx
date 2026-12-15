import { useId, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { useAppTx } from '../utils/appTexts';

/**
 * P47 #14: the "i" on the title of a panel (Ajustes). The explanation of the panel is no fixed paragraph: the button goes
 * next to the title and the text opens under it with a tap. Returns both pieces, so the panel places them.
 */
export function usePanelInfo(about: ReactNode, title?: string) {
  const ax = useAppTx();
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      aria-label={title ? ax('appAboutNamedScreen', { title }) : ax('appAboutScreen')}
      data-testid="panel-info"
      className="ml-1 inline-flex h-11 w-11 flex-none items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-gray-300 dark:hover:bg-gray-800"
    >
      <Info className="h-5 w-5" aria-hidden="true" />
    </button>
  );
  const text = open ? (
    <div id={id} data-testid="panel-info-text" className="mb-4 space-y-2 text-sm font-light text-gray-600 dark:text-gray-300">
      {about}
    </div>
  ) : null;
  return { button, text };
}
