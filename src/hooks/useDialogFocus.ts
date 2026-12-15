import { useEffect, useRef, type RefObject } from 'react';

// The windows open now, the last on top: only the top one answers Esc (one Esc closes one window, not every one)
const openWindows: HTMLElement[] = [];

// The last controls that held the focus, newest last. When the control that opened a window left the screen (an item of
// a menu that closed to open it, a menu that gives the focus back to its button only later), the focus goes back to the
// newest of these still on the screen: the menu's button.
const focusHistory: HTMLElement[] = [];
let listening = false;
export function followFocus(): void {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  document.addEventListener('focusin', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target || typeof target.focus !== 'function') return;
    focusHistory.push(target);
    if (focusHistory.length > 20) focusHistory.shift();
  });
}
function lastOnScreen(): HTMLElement | null {
  for (let i = focusHistory.length - 1; i >= 0; i -= 1) {
    const el = focusHistory[i];
    if (el.isConnected && el !== document.body) return el;
  }
  return null;
}

/** Gives the focus back when a window closes: to the control that opened it, or, if it left the screen, to the newest
 * control that held the focus and is still on it. Also for windows with focus code of their own (DialogShell). */
export function focusBack(opener: HTMLElement | null | undefined): void {
  const back = opener && opener.isConnected ? opener : lastOnScreen();
  if (back) back.focus();
}

const CONTROLS = 'button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Focus in, kept in and back for a window (aria-modal):
 * - when it opens, the focus goes to the control marked data-initial-focus, else to the window itself (it needs
 *   tabIndex={-1}), so Tab walks its controls and a screen reader reads its title. The window, not its first field: a focused field would open the phone's keyboard unasked;
 * - Tab and Shift+Tab go round its controls and never reach the screen behind it;
 * - when it closes, the focus goes back to the control that opened it, or, if that one left the screen, to the newest
 *   control that held the focus and is still on it;
 * - with onEscape, Esc calls it, only for the window on top (an Esc a popover inside already answered is left alone).
 * The window's element must be on the screen with the window (panelRef set when it opens): one that is not is not stacked.
 */
export function useDialogFocus(open: boolean, panelRef: RefObject<HTMLElement | null>, onEscape?: () => void): void {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  // The control that opened the window, read during the render that opens it: before a child with autoFocus (mounted in
  // that same render) takes the focus. undefined: not read yet for this opening.
  const openerRef = useRef<HTMLElement | null | undefined>(undefined);
  if (!open) {
    openerRef.current = undefined;
  } else if (openerRef.current === undefined && typeof document !== 'undefined') {
    // Read without HTMLElement, which is not global in every environment the screens run in (the tests' DOM)
    const active = document.activeElement as HTMLElement | null;
    openerRef.current = active && active !== document.body && typeof active.focus === 'function' ? active : null;
  }
  useEffect(() => {
    followFocus();
    if (!open) return undefined;
    const panel = panelRef.current;
    // When the control read at render left the screen (an item of a menu that closed to open this window), the control
    // that holds the focus now opened it (the menu gave the focus back to its own button)
    const now = document.activeElement as HTMLElement | null;
    const fallback = now && now !== document.body && !panel?.contains(now) && typeof now.focus === 'function' ? now : null;
    const opener = openerRef.current?.isConnected ? openerRef.current : fallback;
    // A control marked data-initial-focus starts with the focus (the safe answer of a question); else the window itself
    const takeFocus = () => {
      if (panel && panel.isConnected && !panel.contains(document.activeElement)) (panel.querySelector<HTMLElement>('[data-initial-focus]') ?? panel).focus();
    };
    // What held the focus before this window opened (the button of the menu that opened it, among others)
    const before = new Set(focusHistory);
    takeFocus();
    // A menu that closed to open this window may give the focus back to its button a moment later (Radix does): if the
    // focus went back to the page or to a control that held it before, outside every open window, it comes back once.
    // A field the window itself just opened in a popover (a picker's search, in a portal) keeps it.
    const settle = window.setTimeout(() => {
      const now = document.activeElement as HTMLElement | null;
      const stolen = !now || now === document.body || before.has(now);
      if (stolen && openWindows[openWindows.length - 1] === panel && !openWindows.some((w) => w.contains(now))) takeFocus();
    }, 50);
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
    if (panel) openWindows.push(panel);
    const onKey = (e: KeyboardEvent) => {
      // An Esc a select or popover inside the window already answered (Radix prevents it) closes only that one
      if (e.key !== 'Escape' || e.defaultPrevented || !onEscapeRef.current || openWindows[openWindows.length - 1] !== panel) return;
      onEscapeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(settle);
      panel?.removeEventListener('keydown', keepInside);
      window.removeEventListener('keydown', onKey);
      const at = panel ? openWindows.lastIndexOf(panel) : -1;
      if (at >= 0) openWindows.splice(at, 1);
      focusBack(opener);
    };
  }, [open, panelRef]);
}
