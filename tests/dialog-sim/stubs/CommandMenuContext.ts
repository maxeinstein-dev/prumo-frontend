// P33 L4: stand-in for context/CommandMenuContext so the recurring page can be bundled; the palette is not simulated.
// P32 L5: the handlers a page registers are kept in globalThis.__handlers so a scenario can call them like Ctrl+K does.
export function useCommandMenu() {
  const g = globalThis as any;
  g.__handlers ??= {};
  return {
    registerHandler(key: string, fn: () => void) { g.__handlers[key] = fn; },
    unregisterHandler(key: string) { delete g.__handlers[key]; },
  };
}
