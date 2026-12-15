import { useEffect, type RefObject } from 'react';

const CONTROLS = 'button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Focus in, kept in and back for a window (aria-modal):
 * - when it opens, the focus goes to the window itself (it needs tabIndex={-1}), so Tab walks its controls and a screen
 *   reader reads its title. The window, not its first field: a focused field would open the phone's keyboard unasked;
 * - Tab and Shift+Tab go round its controls and never reach the screen behind it;
 * - when it closes, the focus goes back to the control that opened it (if that control is still on the screen).
 */
export function useDialogFocus(open: boolean, panelRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!open) return undefined;
    // Read without HTMLElement, which is not global in every environment the screens run in (the tests' DOM)
    const active = document.activeElement as HTMLElement | null;
    const opener = active && active !== document.body && typeof active.focus === 'function' ? active : null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
    const keepInside = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !panel) return;
      const controls = Array.from(panel.querySelectorAll<HTMLElement>(CONTROLS));
      if (controls.length === 0) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      const now = document.activeElement;
      if (e.shiftKey && (now === first || now === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && now === last) {
        e.preventDefault();
        first.focus();
      }
    };
    panel?.addEventListener('keydown', keepInside);
    return () => {
      panel?.removeEventListener('keydown', keepInside);
      if (opener && opener.isConnected) opener.focus();
    };
  }, [open, panelRef]);
}
