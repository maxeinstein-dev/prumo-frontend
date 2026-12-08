// P33 L4: stand-in for context/CommandMenuContext so the recurring page can be bundled; the palette is not simulated.
export function useCommandMenu() {
  return { registerHandler() {}, unregisterHandler() {} };
}
