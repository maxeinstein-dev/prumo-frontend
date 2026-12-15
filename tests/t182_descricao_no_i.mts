// P47 #08: the guard of the fixed sentence, over the real pages. The description of an inner screen opens with the "i" of
// the common header; it is no fixed paragraph. A page keeps one visible line only when that line is a warning the user
// must see (listed below with the reason), and the description text is drawn in one place only: the header.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { check, frontSrc } from './harness.mts';

console.log('\n[P47 #08] the description of the inner screens in the "i"');

/** The pages that keep one visible line under the title (description + info), and why. */
export const VISIBLE_LINE: Readonly<Record<string, string>> = {
  'MonthClose.tsx': 'the one line of the Fechamento (ticket 07); the whole explanation is in the "i"',
  'Investments.tsx': 'the warning "É acompanhamento, não recomendação" stays in sight',
  'NetWorth.tsx': 'the warning "É acompanhamento, não recomendação" stays in sight',
  'Captures.tsx': 'the promise "Nada vira lançamento sem você confirmar" stays in sight',
  'IncomeSimulator.tsx': 'the notice "Nada é salvo" stays in sight',
};

const pages = readdirSync(frontSrc('pages')).filter((f) => f.endsWith('.tsx'));
const withHeader = pages.filter((f) => readFileSync(frontSrc(`pages/${f}`), 'utf8').includes('<PageHeader'));

check('only the listed pages keep a visible line under the title (description + info), each with its reason', () => {
  const keeping = withHeader.filter((f) => /<PageHeader[\s\S]*?\binfo=\{/.test(readFileSync(frontSrc(`pages/${f}`), 'utf8'))).sort();
  assert.deepEqual(keeping, Object.keys(VISIBLE_LINE).sort(), 'a page keeps a line under the title without a reason, or a listed one lost it');
});

/** The parts of a page inside a <PageHeader ...> opening tag (up to the line that closes it with > or />). */
function headerRegions(text: string): Array<[number, number]> {
  const regions: Array<[number, number]> = [];
  let at = text.indexOf('<PageHeader');
  while (at >= 0) {
    const sameLine = text.indexOf('\n', at);
    const lineText = text.slice(at, sameLine);
    const close = /\/>\s*$|>\s*$/.test(lineText) && !/=>\s*$/.test(lineText) ? sameLine : (() => {
      const m = /\n\s*(\/>|>)\s*\n/.exec(text.slice(at));
      return m ? at + m.index + m[0].length : text.length;
    })();
    regions.push([at, close]);
    at = text.indexOf('<PageHeader', close);
  }
  return regions;
}

check('the description text of each page is drawn only in the header (or as the explanation of an empty screen)', () => {
  for (const file of withHeader) {
    const text = readFileSync(frontSrc(`pages/${file}`), 'utf8');
    const regions = headerRegions(text);
    // The description keys the header draws (what the "i" opens)
    const inHeaders = regions.map(([a, b]) => text.slice(a, b)).join('\n');
    const keys = new Set([...inHeaders.matchAll(/['"`.](\w+Description)\b/g)].map((m) => m[1]));
    for (const key of keys) {
      for (const m of text.matchAll(new RegExp(`\\b${key}\\b`, 'g'))) {
        const index = m.index ?? 0;
        const inHeader = regions.some(([a, b]) => index >= a && index < b);
        const line = text.slice(text.lastIndexOf('\n', index) + 1, text.indexOf('\n', index));
        assert.ok(inHeader || /\bdescription=/.test(line), `${file}: ${key} is drawn outside the header (a fixed paragraph besides the "i"?): ${line.trim()}`);
      }
    }
  }
});

check('Ajustes on the computer has no description (it only said "Configure as preferências do sistema")', () => {
  const settings = readFileSync(frontSrc('pages/Settings.tsx'), 'utf8');
  const header = /<PageHeader[\s\S]*?\n\s*\/>/.exec(settings)?.[0] ?? '';
  assert.ok(header, 'no PageHeader in Settings');
  assert.doesNotMatch(header, /description=/);
});
