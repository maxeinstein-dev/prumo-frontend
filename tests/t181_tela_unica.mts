// P47 #25: the same screen at both widths. After the tickets 21, 22 and 24 no screen has a computer version of its own:
// the width only chooses the shell and a few details, each one listed below with its reason. A file that starts reading
// the width, or a listed one that returns another tree by width, fails here by its name.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { check, frontSrc } from './harness.mts';

console.log('\n[P47 #25] one screen at both widths');

/** The files that may read the width, and why. Anything else that reads it is a screen growing a second version. */
export const WIDTH_READERS: Readonly<Record<string, string>> = {
  'hooks/useIsMobileShell.ts': 'the hook itself',
  'components/Layout.tsx': 'chooses the shell: the phone shell (tab bar, "Mais") or the computer shell (sidebar, header)',
  'pages/Dashboard.tsx': 'the Início in two columns from 768 px up (MobileHome wide) and the startup notices of the computer',
  'pages/Settings.tsx': 'the header of Ajustes on the computer (the phone shell already has its own title)',
  'hooks/useBackLayer.ts': 'the Android back button arms a layer only below 768 px (there is no back button on the computer)',
  'hooks/useMonthSwipe.ts': 'measures the swipe of the month against the width of the window (a gesture, not a layout)',
  'utils/monthSwipe.ts': 'tells a sideways-scrolling element (scrollWidth > clientWidth) from the page, for the swipe',
  'utils/analytics.ts': 'records the screen size with an event (no layout)',
};

/**
 * How many times each screen file may use the answer of useIsMobileShell (a ternary or an && counts as one use). A new
 * use, even without an early return, is a second version growing: raise the number only with the reason above.
 */
export const WIDTH_USES: Readonly<Record<string, number>> = {
  'pages/Dashboard.tsx': 2, // MobileHome wide, StartupNotices
  'pages/Settings.tsx': 1, // the header of Ajustes
};

const SRC = frontSrc('');
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}
const rel = (path: string) => relative(SRC, path).split(sep).join('/');
// The width, read in any of the usual ways: the hook, any matchMedia that is not a system preference (prefers-*), the
// sizes of the window, the screen or an element, a ResizeObserver, or a width hook of a library.
const readsWidth = (text: string) =>
  /useIsMobileShell\s*\(/.test(text) ||
  /matchMedia\(\s*(?!['"`]\s*\(?\s*prefers-)/.test(text) ||
  /\b(innerWidth|clientWidth|outerWidth)\b|screen\.width|\bResizeObserver\b/.test(text) ||
  /\b(useMediaQuery|useWindowSize|useBreakpoint|useWindowDimensions)\b/.test(text);

check('only the listed files read the width (useIsMobileShell, a width matchMedia), each with its reason', () => {
  const readers = sources(SRC).filter((path) => readsWidth(readFileSync(path, 'utf8'))).map(rel).sort();
  const unlisted = readers.filter((file) => !(file in WIDTH_READERS));
  assert.deepEqual(unlisted, [], `these files read the width and are not in WIDTH_READERS (a second version of a screen?): ${unlisted.join(', ')}`);
  for (const file of Object.keys(WIDTH_READERS)) assert.ok(readers.includes(file), `${file} is listed but no longer reads the width: take it off the list`);
});

check('no listed file returns another tree by width (an early return under the width test)', () => {
  for (const file of Object.keys(WIDTH_READERS)) {
    if (file === 'components/Layout.tsx') continue; // the shell is the one place that draws a different tree by width
    const text = readFileSync(frontSrc(file), 'utf8');
    assert.doesNotMatch(text, /if\s*\(\s*!?\s*isMobile\w*\s*\)\s*\{?\s*(\/\/[^\n]*\n\s*)*(return|const\s+\w+\s*=)/, `${file} returns another tree by width`);
  }
});

check('each screen file uses the width only as many times as listed (a ternary or an && on the width counts)', () => {
  for (const [file, max] of Object.entries(WIDTH_USES)) {
    const text = readFileSync(frontSrc(file), 'utf8');
    const name = /const\s+(\w+)\s*=\s*useIsMobileShell\(\)/.exec(text)?.[1];
    assert.ok(name, `${file}: no const x = useIsMobileShell()`);
    const uses = (text.match(new RegExp(`\\b${name}\\b`, 'g')) ?? []).length - 1; // minus the declaration
    assert.ok(uses <= max, `${file} uses the width ${uses} times (listed: ${max}): a new branch by width?`);
  }
});

check('the main screens draw the phone screen at every width (Fluxo, Cartões, Extrato, Início)', () => {
  const screens: Record<string, RegExp> = {
    'pages/CashFlow.tsx': /<MobileCashFlow\b/,
    'pages/CreditCards.tsx': /<MobileCreditCards\b/,
    'pages/Transactions.tsx': /<MobileExtrato\b/,
    'pages/Dashboard.tsx': /<MobileHome\b/,
  };
  for (const [file, screen] of Object.entries(screens)) assert.match(readFileSync(frontSrc(file), 'utf8'), screen, file);
});
