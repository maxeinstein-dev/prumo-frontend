import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, frontSrc } from './harness.mts';

// P41 L1 (celular: nada fora da tela). Guardas de código-fonte: o jsdom não calcula layout, então a medição de 375 e
// 320 px é feita no navegador (ver a descrição do PR); aqui ficam as regras que a medição mostrou ser necessárias.
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');

console.log('\n[celular: nada fora da tela] index.css, tabelas, ToastContainer.tsx, MobileShell.tsx');

// As telas citadas no P41: prévia de importação (extrato e fatura por OFX), extrato da pessoa, detectar recorrentes e
// a revisão das linhas sem recibo (mesma família de tabela da fatura).
const TABLE_FILES = [
  // P47 #10: the ledger of a person is a list of one-line entries now (no table)
  'components/ImportTransactionsDialog.tsx',
  'components/ImportCardOfxDialog.tsx',
  'components/DetectRecurringDialog.tsx',
  'components/CardOfxReviewDialog.tsx',
];

const tablesOf = (src: string): string[] => [...src.matchAll(/<table\b[\s\S]*?<\/table>/g)].map((m) => m[0]);
// `<td ...>` com atributos que podem ter `{...}` (um `=>` dentro não fecha a tag).
const cellsOf = (table: string): string[] => [...table.matchAll(/<td\b(?:[^>{]|\{[^}]*\})*>/g)].map((m) => m[0]);

check('index.css: abaixo de 400 px a tabela com .stack-table vira linhas empilhadas, com o rótulo vindo de data-label', () => {
  const css = read('index.css');
  const block = /@media \(max-width: 399(?:\.98)?px\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
  assert.ok(block.includes('.stack-table'), 'falta o bloco @media (max-width: 399.98px) com .stack-table');
  assert.ok(/\.stack-table[^{]*td[^{]*\{[^}]*display:\s*block/.test(block), 'a célula vira bloco (empilha)');
  assert.ok(/\.stack-table[^{]*thead[^{]*\{[^}]*display:\s*none/.test(block), 'o cabeçalho sai: cada célula leva o seu rótulo');
  assert.ok(/\[data-label\][^{]*::before[^{]*\{[^}]*content:\s*attr\(data-label\)/.test(block), 'o rótulo vem de data-label');
  assert.ok(/white-space:\s*normal/.test(block), 'o texto quebra em vez de empurrar a linha para fora');
});

for (const file of TABLE_FILES) {
  const src = read(file);
  const tables = tablesOf(src);
  check(`${file}: ${tables.length} tabela(s) com stack-table e rótulo em cada célula do arquivo`, () => {
    assert.ok(tables.length > 0, 'a guarda não achou tabela: arquivo mudou de lugar?');
    tables.forEach((table, i) => {
      assert.ok(/<table\b[^>]*className="[^"]*\bstack-table\b/.test(table), `tabela ${i + 1} sem a classe stack-table`);
    });
    // As linhas de algumas tabelas são componentes à parte (GroupRow, DetectRow): confere todo <td> do arquivo.
    const cells = cellsOf(src);
    assert.ok(cells.length > 0, 'sem <td>');
    const bare = cells.filter((cell) => !/data-label=|data-stack-skip/.test(cell));
    assert.equal(bare.length, 0, `${bare.length} célula(s) sem data-label: ${bare[0] ?? ''}`);
  });
}

// Medidas do "+" e da barra (MobileShell): barra 58 px, "+" a 12 px acima dela, com 56 px.
const NAV = 58;
const FAB_GAP = 12;
const FAB = 56;

const pxIn = (expr: string): number => [...expr.matchAll(/(\d+(?:\.\d+)?)px/g)].reduce((sum, m) => sum + Number(m[1]), 0);

check('MobileShell: o fim do conteúdo fica acima do "+" com folga de 16 px (o "+" mede 56 px e está a 12 px da barra)', () => {
  const shell = read('components/mobile/MobileShell.tsx');
  assert.ok(shell.includes(`bottom: 'calc(${NAV}px + env(safe-area-inset-bottom, 0px) + ${FAB_GAP}px)'`), 'o "+" mudou de lugar: ajustar as constantes desta guarda');
  // P47 #23: the "+" is the launcher shared by both shells; the shell places it, the launcher sizes it
  assert.ok(shell.includes('<AddTransactionLauncher'), 'o "+" saiu da casca do celular');
  assert.ok(/h-14 w-14/.test(read('components/AddTransactionLauncher.tsx')), 'o "+" mudou de tamanho: ajustar as constantes desta guarda');
  // pb-N (N x 4 px) ou pb-[...] no contêiner do conteúdo, que fica ACIMA da barra (a main termina onde a barra começa).
  const pad = /className="px-4 (pb-(\d+)|pb-\[([^\]]+)\]) pt-4">\{children\}/.exec(shell);
  assert.ok(pad, 'o contêiner do conteúdo (px-4 pb-N pt-4) mudou: ajustar esta guarda');
  const reserved = pad[2] ? Number(pad[2]) * 4 : pxIn(pad[3]);
  assert.ok(reserved >= FAB_GAP + FAB + 16, `reservado ${reserved} px, precisa de pelo menos ${FAB_GAP + FAB + 16}`);
});

check('ToastContainer: abaixo de 768 px o aviso fica embaixo, acima da barra e do "+", respeitando a safe area', () => {
  const src = read('components/ToastContainer.tsx');
  const cls = /className="(fixed[^"]*)"/.exec(src)?.[1] ?? '';
  assert.ok(/max-md:!top-auto/.test(cls), 'no celular o topo é solto (o aviso cobria o cabeçalho e o seletor de mês): ' + cls);
  const bottom = /max-md:bottom-\[(calc\([^\]]+\))\]/.exec(cls)?.[1] ?? '';
  assert.ok(bottom, 'no celular o aviso tem bottom próprio: ' + cls);
  assert.ok(bottom.includes('env(safe-area-inset-bottom'), 'respeita a safe area de baixo: ' + bottom);
  const need = NAV + FAB_GAP + FAB;
  assert.ok(pxIn(bottom) >= need, `precisa ficar acima da barra e do "+": ${pxIn(bottom)} px < ${need} px`);
});

check('ToastContainer: no computador continua no topo, abaixo da barra de status (a regra do t57 vale)', () => {
  const src = read('components/ToastContainer.tsx');
  assert.ok(src.includes("top: 'calc(env(safe-area-inset-top, 0px) + 16px)'"), 'o topo do computador sumiu');
});

// Ações dentro da largura: a fileira de botões de um diálogo das telas citadas quebra de linha em vez de passar da borda
// (visto em 320 px no "Detectar recorrentes": 3 botões numa linha só empurravam o diálogo 37 px para o lado).
const ACTION_ROW_FILES = [
  'components/people/PersonDetail.tsx',
  'components/people/SettlementUndoPanel.tsx',
  'components/ImportTransactionsDialog.tsx',
  'components/ImportCardOfxDialog.tsx',
  'components/ImportHubDialog.tsx',
  'components/DetectRecurringDialog.tsx',
  'components/CardOfxReviewDialog.tsx',
];

for (const file of ACTION_ROW_FILES) {
  check(`${file}: a fileira de botões (flex gap-N com <button> logo abaixo) tem flex-wrap`, () => {
    const lines = read(file).split('\n');
    const bad: string[] = [];
    lines.forEach((line, i) => {
      const m = /className=(?:"|\{`)(flex [^"`]*gap-\d[^"`]*)/.exec(line);
      if (!m || /flex-wrap|flex-col/.test(m[1])) return;
      const next = lines.slice(i + 1, i + 4).join('\n');
      if (/<button\b/.test(next) && !/<(div|section|li|ul)\b/.test(next.split('<button')[0].replace(/^\s*\n/, ''))) bad.push(`l.${i + 1}: ${line.trim().slice(0, 90)}`);
    });
    assert.deepEqual(bad, [], 'fileira de botões sem flex-wrap:\n' + bad.join('\n'));
  });
}
