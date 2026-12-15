// P47 #14: the panels of Ajustes "Categorias", "Grupos de gasto" and "Tema" keep their explanation in the "i" of the
// title (usePanelInfo), never as a fixed paragraph. Each text is read only inside the call that builds the "i", and the
// panel draws both pieces it returns (the button and the text).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, frontSrc } from './harness.mts';

console.log('\n[P47 #14] the explanation of the panels of Ajustes in the "i"');

const PANELS: ReadonlyArray<[string, string[]]> = [
  ['components/categories/CategoryManager.tsx', ['pplCmgIntro', 'pplCmgEssentialHelp']],
  ['components/spending-groups/SpendingGroupsManager.tsx', ['pplSgIntro']],
  ['pages/Settings.tsx', ['themeDescription']],
  // P47 #15: Ajustes › Conexões (the hint of where to find the id of the connection stays next to its field)
  ['components/openFinance/OpenFinanceCard.tsx', ['invOfIntro', 'invOfReplaceHint', 'invSavIntro']],
  ['components/capture/CaptureReaderCard.tsx', ['appRdrIntro', 'appRdrReparseHelp', 'appRdrByCardHelp']],
  ['components/capture/CaptureRulesCard.tsx', ['captureRulesIntro']],
  ['components/capture/CaptureDevicesCard.tsx', ['captureDevicesIntro']],
];

check('OpenFinanceSavingsSection.tsx draws no intro of its own (it is in the "i" of the Open Finance panel)', () => {
  assert.doesNotMatch(readFileSync(frontSrc('components/openFinance/OpenFinanceSavingsSection.tsx'), 'utf8'), /invSavIntro/);
});

check('the Leitor says "Reprocessar" once: the button', () => {
  const text = readFileSync(frontSrc('components/capture/CaptureReaderCard.tsx'), 'utf8');
  // the name of the section (aria-label) is not drawn on the screen
  const uses = text.match(/(?<!aria-label=\{)tx\('appRdrReparse'\)/g) ?? [];
  assert.equal(uses.length, 1, `"Reprocessar" is drawn ${uses.length} times`);
  // without its heading, the section of the button keeps a name for the screen reader
  for (const m of text.matchAll(/<section\b[^>]*>/g)) assert.match(m[0], /aria-label(ledby)?=/, `a section of the Leitor has no name: ${m[0]}`);
});

/** Each `const x = usePanelInfo(...)`: the name and the span of its arguments (balanced parentheses). */
function panelInfoCalls(text: string): Array<{ name: string; start: number; end: number }> {
  const calls: Array<{ name: string; start: number; end: number }> = [];
  const re = /const\s+(\w+)\s*=\s*usePanelInfo\(/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let depth = 1;
    let i = m.index + m[0].length;
    for (; i < text.length && depth > 0; i += 1) {
      if (text[i] === '(') depth += 1;
      else if (text[i] === ')') depth -= 1;
    }
    calls.push({ name: m[1]!, start: m.index, end: i });
  }
  return calls;
}

for (const [file, keys] of PANELS) {
  check(`${file}: ${keys.join(', ')} only inside the "i" of the panel, which is drawn`, () => {
    const text = readFileSync(frontSrc(file), 'utf8');
    const calls = panelInfoCalls(text);
    assert.ok(calls.length > 0, `${file} does not use the "i" of the panel`);
    for (const key of keys) {
      const at = [...text.matchAll(new RegExp(`\\b${key}\\b`, 'g'))].map((m) => m.index!);
      assert.ok(at.length > 0, `${key} is no longer read in ${file}`);
      for (const pos of at) {
        const inside = calls.some((c) => pos > c.start && pos < c.end);
        const line = text.slice(0, pos).split('\n').length;
        assert.ok(inside, `${file}:${line} draws ${key} outside the "i"`);
      }
    }
    for (const { name } of calls) {
      assert.ok(text.includes(`{${name}.button}`), `${file} builds the "i" ${name} but never draws its button`);
      assert.ok(text.includes(`{${name}.text}`), `${file} builds the "i" ${name} but never draws its text`);
    }
  });
}
