// P33: some real components (react-hook-form, the Radix popover of the category picker) look the DOM classes up as globals,
// but the scenarios run on a jsdom window. `lendDom(w)` puts them on globalThis and returns the function that gives back
// what was there before (Node has its own EventTarget and CustomEvent: they must come back, not vanish).
const NAMES = ['HTMLElement', 'Element', 'Node', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'SVGElement',
  'MutationObserver', 'KeyboardEvent', 'MouseEvent', 'CustomEvent', 'EventTarget', 'NodeFilter', 'getComputedStyle'];

export function lendDom(w) {
  const before = new Map(NAMES.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const name of NAMES) {
    const value = name === 'getComputedStyle' ? w.getComputedStyle.bind(w) : w[name];
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  const resizeBefore = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  return () => {
    for (const [name, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
    if (resizeBefore) Object.defineProperty(globalThis, 'ResizeObserver', resizeBefore); else delete globalThis.ResizeObserver;
  };
}
