import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P27 L7 (specs/redesign-enxuto.md, section 10): Ajustes as a list of five entries. Invented values only.
// SETTINGS_MAP_MODULE points to a changed copy of utils/settingsMap.ts (bite-checks).
const modPath = process.env.SETTINGS_MAP_MODULE || frontSrc('utils/settingsMap.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(modPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Shell: any = await import(pathToFileURL(frontSrc('utils/mobileShell.ts')).href);

console.log('\n[ajustes] utils/settingsMap.ts');

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');

// The blocks Settings.tsx showed before this lote (fork/main 74f59ed), by stable id. A block that is added to the page
// later must be added here and to the map: the test below reads the page and fails when the two lists differ.
const TODAY_BLOCKS = [
  'profile', 'theme', 'captureDiagnostics', 'captureRules', 'captureReader', 'captureDevices', 'openFinance',
  'categories', 'spendingGroups', 'resetAccount', 'deleteAccount', 'appInfo',
  // P47 #01: the income base left the top of Gastos and is edited here
  'incomeBase',
];

type Item = { id: string; label: string; to?: string; blocks?: string[]; action?: string };
type Entry = { id: string; title: string; description: string; items: Item[] };
const entries = (): Entry[] => S.SETTINGS_ENTRIES;
const entry = (id: string): Entry => entries().find((e) => e.id === id)!;
const blocksOf = (e: Entry): string[] => e.items.flatMap((i) => i.blocks ?? []);

// ---- as cinco entradas --------------------------------------------------------------------------------------

check('five entries, in the order of the spec', () => {
  assert.deepEqual(entries().map((e) => e.title), ['Contas e cartões', 'Recorrentes e tetos', 'Conexões', 'Aparência e conta', 'Avançado']);
  assert.deepEqual(entries().map((e) => e.id), ['accounts', 'recurring', 'connections', 'appearance', 'advanced']);
  for (const e of entries()) assert.ok(e.description.length > 0 && e.items.length > 0, e.id);
});

check('each entry has the items of the table in section 10 of the spec, in order', () => {
  const labels = (id: string) => entry(id).items.map((i) => i.label);
  assert.deepEqual(labels('accounts'), ['Contas', 'Ajustar saldo', 'Cartões: limite, datas e janela da fatura', 'Metas e cofrinhos']);
  assert.deepEqual(labels('recurring'), ['Recorrentes', 'Detectar recorrentes', 'Categorias', 'Tetos por categoria', 'Renda-base dos tetos por percentual', 'Grupos de gasto']);
  assert.deepEqual(labels('connections'), ['Open Finance', 'Leitor de notificações', 'Regras de conta das capturas', 'Aparelhos vinculados', 'Importar planilha, OFX ou CSV', 'Capturas descartadas e em estudo']);
  assert.deepEqual(labels('appearance'), ['Tema', 'Perfil']);
  assert.deepEqual(labels('advanced'), ['Diagnóstico do leitor', 'Resetar a conta', 'Excluir a conta', 'Sobre o app']);
});

check('every item opens something: a screen, blocks of the page or an action', () => {
  for (const e of entries()) {
    for (const i of e.items) {
      const kinds = [i.to, i.blocks, i.action].filter((x) => x !== undefined).length;
      assert.ok(kinds >= 1, `${e.id}/${i.id} opens nothing`);
    }
  }
});

check('the screens the items open keep their routes (nothing is deleted)', () => {
  const app = read('App.tsx');
  for (const e of entries()) {
    for (const i of e.items) {
      if (!i.to) continue;
      const child = i.to.replace(/^\/app\//, '');
      assert.ok(app.includes(`path="${child}`), `${i.to} is a route of App.tsx`);
    }
  }
});

check('items that open screens: Contas, Recorrentes, Capturas, Metas, Cartões and Tetos (Gastos)', () => {
  const to = (id: string, label: string) => entry(id).items.find((i) => i.label === label)?.to;
  assert.equal(to('accounts', 'Contas'), '/app/accounts');
  assert.equal(to('accounts', 'Metas e cofrinhos'), '/app/goals');
  assert.equal(to('accounts', 'Cartões: limite, datas e janela da fatura'), '/app/credit-cards');
  assert.equal(to('recurring', 'Recorrentes'), '/app/recurring');
  assert.equal(to('recurring', 'Tetos por categoria'), '/app/spending');
  assert.equal(to('connections', 'Capturas descartadas e em estudo'), '/app/captures');
});

// ---- o inventário de blocos ----------------------------------------------------------------------------------

check('every block Settings.tsx shows today has a place in exactly one entry', () => {
  const all = entries().flatMap(blocksOf);
  for (const id of TODAY_BLOCKS) {
    const places = entries().filter((e) => blocksOf(e).includes(id));
    assert.equal(places.length, 1, `${id} is in ${places.length} entries`);
  }
  assert.equal(all.length, new Set(all).size, 'a block appears twice');
  assert.deepEqual([...all].sort(), [...TODAY_BLOCKS].sort(), 'the map has a block the page never showed');
});

check('Settings.tsx draws exactly the blocks of the inventory (a new block must enter the map)', () => {
  const src = read('pages/Settings.tsx');
  const fn = src.slice(src.indexOf('function renderBlock'));
  const ids = [...fn.matchAll(/case '([A-Za-z]+)':/g)].map((m) => m[1]);
  assert.deepEqual([...ids].sort(), [...TODAY_BLOCKS].sort());
});

check('where each block went: connections, recurring, advanced and appearance take the pieces of the spec', () => {
  assert.deepEqual(blocksOf(entry('connections')).sort(), ['captureDevices', 'captureReader', 'captureRules', 'openFinance']);
  assert.deepEqual(blocksOf(entry('recurring')).sort(), ['categories', 'incomeBase', 'spendingGroups']);
  assert.deepEqual(blocksOf(entry('advanced')).sort(), ['appInfo', 'captureDiagnostics', 'deleteAccount', 'resetAccount']);
  assert.deepEqual(blocksOf(entry('appearance')).sort(), ['profile', 'theme']);
});

check('P47 #01: the income base is edited in Ajustes › Recorrentes e tetos, with the dialog that left Gastos', () => {
  const item = entry('recurring').items.find((i) => i.id === 'income-base');
  assert.ok(item, 'no item for the income base');
  assert.deepEqual(item.blocks, ['incomeBase']);
  const src = read('pages/Settings.tsx');
  const block = src.slice(src.indexOf("case 'incomeBase':"), src.indexOf("case 'incomeBase':") + 600);
  assert.match(block, /IncomeBaseCard|IncomeBaseDialog/, 'the block does not open the dialog of the income base');
});

check('the entry of a block is found by id', () => {
  assert.equal(S.entryOfBlock('resetAccount'), 'advanced');
  assert.equal(S.entryOfBlock('openFinance'), 'connections');
  assert.equal(S.entryOfBlock('nothing'), null);
});

// ---- importação e convites ---------------------------------------------------------------------------------

check('the import opens from Conexões, and it is the only item that does', () => {
  const item = entry('connections').items.find((i) => i.label === 'Importar planilha, OFX ou CSV');
  assert.equal(item?.action, 'import');
  assert.equal(entries().flatMap((e) => e.items).filter((i) => i.action === 'import').length, 1);
  assert.ok(read('pages/Settings.tsx').includes('ImportHubDialog'), 'Settings.tsx draws the dialog');
});

check('the import left the header of the Extrato and of the Cartões', () => {
  assert.ok(!read('pages/Transactions.tsx').includes('Importar arquivos'), 'Transactions.tsx has no import button');
  assert.ok(!read('pages/Transactions.tsx').includes('ImportHubDialog'), 'Transactions.tsx does not draw the dialog');
  assert.ok(!read('components/transactions/MobileExtrato.tsx').includes('onImport'), 'MobileExtrato has no import');
  const cards = read('pages/CreditCards.tsx');
  assert.ok(!cards.includes('aria-label="Importar arquivos"'), 'CreditCards.tsx has no import button in the header');
  assert.ok(!/<PageButton[^>]*>\s*Importar\s*<\/PageButton>/.test(cards.replace(/\n/g, ' ')), 'no "Importar" page button');
});

check('the card keeps one discreet way to import the invoice of the selected card (its own Mais sheet)', () => {
  const m = read('components/credit-cards/MobileCreditCards.tsx');
  assert.ok(m.includes("cx('cardsImportInvoice')"));
  assert.ok(read('pages/CreditCards.tsx').includes('defaultAccountId'));
});

check('invites left the screens (P32 L4): no item opens them and the avatar carries no dot', () => {
  assert.ok(!entries().some((e) => e.items.some((i) => i.action === 'invites')), 'an item still opens the invites');
  const shell = read('components/mobile/MobileShell.tsx');
  assert.ok(!shell.includes('invitesNotification'), 'the Mais sheet has no invites bell');
  assert.ok(!shell.includes('avatar-dot'), 'the avatar still carries the invite dot');
  assert.ok(!read('pages/Settings.tsx').includes('InvitesModal'), 'Settings.tsx no longer draws the invites modal');
});

// ---- ponto de pendência --------------------------------------------------------------------------------------

check('settingsPendency: no problem, no dot and no reason', () => {
  const p = S.settingsPendency({ openFinanceProblems: 0, readerStatus: 'ok' });
  for (const e of entries()) assert.equal(p[e.id], null, e.id);
  const unknown = S.settingsPendency({ openFinanceProblems: 0, readerStatus: null });
  for (const e of entries()) assert.equal(unknown[e.id], null, e.id);
});

check('settingsPendency: an authorization the bank asks for, or a reader that stopped, marks Conexões with the reason', () => {
  const bank = S.settingsPendency({ openFinanceProblems: 1, readerStatus: 'ok' });
  assert.equal(bank.connections, 'O banco pediu nova autorização');
  assert.equal(S.settingsPendency({ openFinanceProblems: 3, readerStatus: 'ok' }).connections, '3 bancos pedem nova autorização');
  assert.equal(S.settingsPendency({ openFinanceProblems: 0, readerStatus: 'error' }).connections, 'O leitor de notificações não está funcionando');
  assert.equal(bank.appearance, null);
  assert.equal(bank.accounts, null);
  // 'attention' (battery) works: no dot
  assert.equal(S.settingsPendency({ openFinanceProblems: 0, readerStatus: 'attention' }).connections, null);
});

check('settingsPendency: the invites no longer mark Aparência e conta (they left Ajustes, P32 L4)', () => {
  assert.equal(S.settingsPendency({ openFinanceProblems: 0, readerStatus: 'ok' }).appearance, null);
});

check('entryDescription: the reason takes the place of the description only while there is a problem', () => {
  const e = entry('connections');
  assert.equal(S.entryDescription(e, 'O banco pediu nova autorização'), 'O banco pediu nova autorização');
  assert.equal(S.entryDescription(e, null), e.description);
});

check('openFinanceProblems counts the connections that could not be read or lost the authorization', () => {
  assert.equal(S.openFinanceProblems([]), 0);
  assert.equal(S.openFinanceProblems([{ error: null, lastError: null }, { error: 'x', lastError: null }, { error: null, lastError: 'Autorização expirada' }]), 2);
  assert.equal(S.openFinanceProblems([{ lastSyncAt: '2026-12-01T10:00:00.000Z' }]), 0);
});

// ---- a casca -------------------------------------------------------------------------------------------------

check('Contas, Recorrentes and Capturas belong to the Ajustes item of the Mais; "Outras telas" is empty and the group is gone', () => {
  for (const p of ['/app/accounts', '/app/recurring', '/app/captures', '/app/captures/abc', '/app/settings']) {
    assert.equal(Shell.moreItemForPath(p)?.screen, 'settings', p);
    assert.equal(Shell.moreItemForPath(p)?.path, '/app/settings', p);
  }
  assert.deepEqual(Shell.MORE_OTHER_ITEMS, []);
  const shell = read('components/mobile/MobileShell.tsx');
  assert.ok(/MORE_OTHER_ITEMS\.length\s*>\s*0/.test(shell), 'the group is drawn only when it has items');
});
