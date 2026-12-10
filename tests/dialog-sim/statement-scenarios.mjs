// P38 L3: the REAL ImportTransactionsDialog with the statement checks: lines repeated in the file (unchecked, to be
// confirmed), the confirm with nothing to import, the balance of the file against the account's after the import, and the
// column mapping of a CSV whose header is unknown (and its memory). Registered by scenarios.mjs (names `L3-*`); the fake
// server is the one of stubs/api.ts. Every fixture is invented.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export function registerStatementScenarios({ B, w, fake, scenario, flush, all, btn, bodyText, click }) {
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const ACCOUNTS = [{ id: 'acc-main', householdId: 'h1', name: 'Conta Principal', type: 'CHECKING', isActive: true }];
  let current = null;
  async function mountStatement() {
    document.body.innerHTML = '<div id="root"></div>';
    w.localStorage.clear();
    fake.calls = [];
    for (const key of ['preview', 'workbook', 'confirm', 'cardPreview', 'cardConfirm', 'statementPreview']) fake[key] = null;
    globalThis.__toasts = [];
    globalThis.__defaultHousehold = undefined;
    globalThis.__accountsPayload = { accounts: clone(ACCOUNTS), totals: [] };
    globalThis.__categoriesPayload = [];
    return remount();
  }
  async function remount() {
    document.body.innerHTML = '<div id="root"></div>';
    const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    let closed = 0;
    const onClose = () => { closed += 1; };
    await B.act(async () => { root.render(B.createElement(B.QueryClientProvider, { client: qc }, B.createElement(B.StatementDialog, { open: true, onClose, householdId: 'h1' }))); });
    await flush(30);
    current = { root, qc, get closed() { return closed; } };
    return current;
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
  }
  const l3 = (name, fn) => scenario(`L3-${name}`, async () => { try { await fn(); } finally { await unmount(); } });

  async function changeSelect(el, value) {
    assert.ok(el, 'select missing');
    await B.act(async () => { el.value = value; el.dispatchEvent(new w.Event('change', { bubbles: true })); });
    await flush(10);
  }
  async function pickFile(name, content) {
    const input = document.getElementById('import-file');
    assert.ok(input, 'file input missing');
    const file = new w.File([content], name);
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await B.act(async () => { input.dispatchEvent(new w.Event('change', { bubbles: true })); });
    return file;
  }
  async function toPreview(name = 'extrato.csv', content = 'Data,Descrição,Valor\n') {
    await changeSelect(document.getElementById('import-account'), 'acc-main');
    await pickFile(name, content);
    await click(btn(/^Pré-visualizar$/));
    await flush(30);
  }
  const confirmBtn = () => btn(/^(Confirmar importação|Importando…)$/);
  const box = (description) => all('input[type=checkbox]').find((i) => i.getAttribute('aria-label') === `Confirmar a linha repetida: ${description}`);
  const confirmCalls = () => fake.calls.filter((c) => c.kind === 'confirm');
  const previewCalls = () => fake.calls.filter((c) => c.kind === 'statement-preview');
  const R = (index, description, amount, o = {}) => ({ index, date: '2027-11-05', description, amount, type: 'EXPENSE', duplicate: false, repeatedInFile: false, ...o });
  const servePreview = (data) => { fake.statementPreview = async () => ({ data: { data: { total: data.rows.length, duplicateCount: 0, newCount: data.rows.length, ...data } } }); };
  const OK = { imported: 1, skipped: 0, ids: ['t1'], balanceCheck: null };

  // ---- repeated lines ---------------------------------------------------------------------------------------------

  l3('1 two equal lines of the file come unchecked with the warning; the others are imported without asking', async () => {
    await mountStatement();
    servePreview({ rows: [R(0, 'Ride app', 41.19, { repeatedInFile: true }), R(1, 'Padaria Beta', 9.37), R(2, 'Ride app', 41.19, { repeatedInFile: true })], repeatedInFileCount: 2 });
    fake.confirm = async () => ({ data: OK });
    await toPreview();
    assert.equal((bodyText().match(/repetida no arquivo: confirmar/g) ?? []).length, 2, 'the warning on each of the two lines');
    assert.equal(box('Ride app') !== undefined, true);
    assert.deepEqual(all('input[type=checkbox]').map((i) => i.checked), [false, false], 'both unchecked');
    assert.ok(!confirmBtn().disabled, 'the purchase that appears once is still new');
    await click(confirmBtn());
    await flush(20);
    assert.deepEqual(confirmCalls()[0].payload.rows.map((r) => r.description), ['Padaria Beta'], 'the repeated lines are not sent');
  });

  l3('2 the user can confirm both (the bank really sent two equal purchases): both go', async () => {
    await mountStatement();
    servePreview({ rows: [R(0, 'Ride app', 41.19, { repeatedInFile: true }), R(1, 'Padaria Beta', 9.37), R(2, 'Ride app', 41.19, { repeatedInFile: true })] });
    fake.confirm = async () => ({ data: { ...OK, imported: 3 } });
    await toPreview();
    for (const el of all('input[type=checkbox]')) await B.act(async () => { el.click(); });
    await flush(10);
    assert.deepEqual(all('input[type=checkbox]').map((i) => i.checked), [true, true]);
    await click(confirmBtn());
    await flush(20);
    assert.deepEqual(confirmCalls()[0].payload.rows.map((r) => r.description), ['Ride app', 'Padaria Beta', 'Ride app']);
  });

  l3('3 only repeated lines: the confirm stays disabled until one is checked', async () => {
    await mountStatement();
    servePreview({ rows: [R(0, 'Ride app', 41.19, { repeatedInFile: true }), R(1, 'Ride app', 41.19, { repeatedInFile: true })] });
    await toPreview();
    assert.equal(confirmBtn().disabled, true);
    await B.act(async () => { all('input[type=checkbox]')[0].click(); });
    await flush(10);
    assert.equal(confirmBtn().disabled, false);
  });

  l3('4 every line of the file skipped ("data inválida"): the confirm is disabled', async () => {
    await mountStatement();
    servePreview({ rows: [], skipped: [{ line: 2, reason: 'invalid-date' }, { line: 3, reason: 'invalid-date' }], skippedCount: 2 });
    await toPreview();
    assert.match(bodyText(), /2 linhas do arquivo foram ignoradas/);
    assert.equal(confirmBtn().disabled, true);
  });

  // ---- balance of the file ----------------------------------------------------------------------------------------

  l3('5 the file balance is sent on confirm; a different one is shown with both values and the difference, and the dialog stays open', async () => {
    const m = await mountStatement();
    servePreview({ rows: [R(0, 'Padaria Beta', 9.37)], fileBalance: { amount: 142.37, asOf: '2027-11-30' } });
    fake.confirm = async () => ({ data: { ...OK, balanceCheck: { fileBalance: 142.37, asOf: '2027-11-30', appBalance: 137.37, difference: -5, matches: false } } });
    await toPreview();
    await click(confirmBtn());
    await flush(20);
    assert.deepEqual(confirmCalls()[0].payload.fileBalance, { amount: 142.37, asOf: '2027-11-30' });
    assert.equal(m.closed, 0, 'not closed: the user reads the warning first');
    const text = bodyText();
    // (the fake formatters of the sim print plain numbers and ISO days; the real formats are checked on screen)
    assert.match(text, /30\/11\/2027|2027-11-30/);
    assert.match(text, /142[.,]37/);
    assert.match(text, /137[.,]37/);
    assert.match(text, /-?5[.,]00/);
    await click(btn(/^Fechar$/));
    assert.equal(m.closed, 1);
  });

  l3('6 a matching balance, or a file without one, closes as before and says nothing', async () => {
    const m = await mountStatement();
    servePreview({ rows: [R(0, 'Padaria Beta', 9.37)], fileBalance: { amount: 137.37, asOf: '2027-11-30' } });
    fake.confirm = async () => ({ data: { ...OK, balanceCheck: { fileBalance: 137.37, asOf: '2027-11-30', appBalance: 137.37, difference: 0, matches: true } } });
    await toPreview();
    await click(confirmBtn());
    await flush(20);
    assert.equal(m.closed, 1);
    await unmount();

    const n = await mountStatement();
    servePreview({ rows: [R(0, 'Padaria Beta', 9.37)] });
    fake.confirm = async () => ({ data: OK });
    await toPreview();
    await click(confirmBtn());
    await flush(20);
    assert.equal('fileBalance' in confirmCalls()[0].payload, false, 'nothing to send without a balance in the file');
    assert.equal(n.closed, 1);
  });

  // ---- CSV column mapping -----------------------------------------------------------------------------------------

  const HEADERS = ['Valor', 'Histórico', 'Dia'];
  const needsMapping = () => ({ rows: [], total: 0, duplicateCount: 0, newCount: 0, needsMapping: { headers: HEADERS, suggested: { date: null, description: 1, amount: 0, debit: null } } });
  const mappingRows = () => ({ rows: [R(0, 'Ride app', 41.19)] });
  const serveMapped = () => {
    fake.statementPreview = async (_u, body) => ({ data: { data: body.get('mapping') ? { total: 1, duplicateCount: 0, newCount: 1, ...mappingRows() } : needsMapping() } });
  };

  l3('7 "Valor;Histórico;Dia" asks which column is which, with the server guess filled in, instead of refusing every line', async () => {
    await mountStatement();
    serveMapped();
    await toPreview('banco.csv', 'Valor;Histórico;Dia\n-45,90;Ride app;05/11/2027\n');
    assert.match(bodyText(), /Quais são as colunas deste arquivo\?/);
    assert.equal(document.getElementById('import-map-amount').value, '0');
    assert.equal(document.getElementById('import-map-description').value, '1');
    assert.equal(document.getElementById('import-map-date').value, '', 'no guess for the date');
    assert.equal(btn(/^Usar estas colunas$/).disabled, true, 'a column is missing');
    await changeSelect(document.getElementById('import-map-date'), '2');
    assert.equal(btn(/^Usar estas colunas$/).disabled, false);
    await click(btn(/^Usar estas colunas$/));
    await flush(30);
    assert.deepEqual(JSON.parse(previewCalls().at(-1).body.get('mapping')), { date: 2, description: 1, amount: 0 });
    assert.match(bodyText(), /Ride app/);
    assert.ok(!confirmBtn().disabled);
    assert.deepEqual(JSON.parse(w.localStorage.getItem('prumo.csvMappings.v1')), { 'valor|historico|dia': { date: 2, description: 1, amount: 0 } });
  });

  l3('8 a file with a header already mapped goes straight to the preview', async () => {
    await mountStatement();
    serveMapped();
    await toPreview('banco.csv', 'x');
    await changeSelect(document.getElementById('import-map-date'), '2');
    await click(btn(/^Usar estas colunas$/));
    await flush(30);
    await unmount();

    await remount();
    fake.calls = [];
    await toPreview('banco2.csv', 'x');
    assert.equal(document.getElementById('import-map-date'), null, 'no question the second time');
    assert.match(bodyText(), /Ride app/);
    assert.deepEqual(previewCalls().map((c) => c.body.get('mapping') !== null), [false, true], 'the file is read once without and once with the saved mapping');
    assert.match(bodyText(), /Mudar colunas/);
  });

  l3('9 a mapping with a repeated column is not accepted', async () => {
    await mountStatement();
    serveMapped();
    await toPreview('banco.csv', 'x');
    await changeSelect(document.getElementById('import-map-date'), '0');
    assert.equal(btn(/^Usar estas colunas$/).disabled, true);
    assert.match(bodyText(), /Escolha três colunas diferentes\./);
  });

  l3('10 a mapping that reads no valid line is not remembered, and "Mudar colunas" is still there to try again', async () => {
    await mountStatement();
    fake.statementPreview = async (_u, body) => ({ data: { data: body.get('mapping')
      ? { rows: [], total: 0, duplicateCount: 0, newCount: 0, skipped: [{ line: 2, reason: 'invalid-date' }], skippedCount: 1 }
      : needsMapping() } });
    await toPreview('banco.csv', 'x');
    await changeSelect(document.getElementById('import-map-date'), '1');
    await changeSelect(document.getElementById('import-map-description'), '2');
    await click(btn(/^Usar estas colunas$/));
    await flush(30);
    assert.equal(w.localStorage.getItem('prumo.csvMappings.v1'), null, 'a wrong choice is not kept for the next file');
    assert.equal(confirmBtn().disabled, true);
    await click(btn(/^Mudar colunas$/));
    assert.ok(document.getElementById('import-map-date'), 'the question is open again');
    assert.equal(document.getElementById('import-map-date').value, '1', 'with the columns in use already chosen');
  });

  l3('11 a CSV with Crédito and Débito columns: the debit column is offered, suggested, and sent in the mapping', async () => {
    await mountStatement();
    const headers = ['Data', 'Histórico', 'Crédito', 'Débito'];
    fake.statementPreview = async (_u, body) => ({ data: { data: body.get('mapping')
      ? { total: 1, duplicateCount: 0, newCount: 1, rows: [R(0, 'Ride app', 41.19)] }
      : { rows: [], total: 0, duplicateCount: 0, newCount: 0, needsMapping: { headers, suggested: { date: 0, description: 1, amount: 2, debit: 3 } } } } });
    await toPreview('banco.csv', 'x');
    assert.equal(document.getElementById('import-map-debit').value, '3');
    assert.equal(document.getElementById('import-map-amount').value, '2');
    assert.match(bodyText(), /Crédito \(entrada\)/, 'the amount field is called credit while a debit column is chosen');
    await click(btn(/^Usar estas colunas$/));
    await flush(30);
    assert.deepEqual(JSON.parse(previewCalls().at(-1).body.get('mapping')), { date: 0, description: 1, amount: 2, debit: 3 });
    assert.deepEqual(JSON.parse(w.localStorage.getItem('prumo.csvMappings.v1'))['data|historico|credito|debito'], { date: 0, description: 1, amount: 2, debit: 3 });
  });

  l3('12 without a debit column the mapping has none (the usual three columns)', async () => {
    await mountStatement();
    serveMapped();
    await toPreview('banco.csv', 'x');
    await changeSelect(document.getElementById('import-map-date'), '2');
    assert.equal(document.getElementById('import-map-debit').value, '', 'optional, empty');
    await click(btn(/^Usar estas colunas$/));
    await flush(30);
    assert.equal('debit' in JSON.parse(previewCalls().at(-1).body.get('mapping')), false);
  });

  // ---- P41 L3: the dialog in English (nothing fixed in Portuguese) ------------------------------------------------

  const EN = JSON.parse(fs.readFileSync(path.join(here, '../../src/i18n/en-US.json'), 'utf8'));
  const PT_WORDS = /Importar transa|nova|duplicada|DUPLICADA|Nenhuma transa|Confirmar importa|Descrição|Situação|Atualize|Voltar|Cancelar|Conta de destino|Extrato do banco|Pular|Continuar|E mais/;
  async function toPreviewEn(name, content) {
    await changeSelect(document.getElementById('import-account'), 'acc-main');
    await pickFile(name, content);
    await click(btn(/^Preview$/));
    await flush(30);
  }

  l3('13 in English the dialog has no fixed Portuguese: title, counters, empty file, table and confirm', async () => {
    globalThis.__translations = EN;
    try {
      await mountStatement();
      globalThis.__translations = EN;
      await unmount();
      await remount();
      assert.match(bodyText(), /Import transactions/, 'the title');
      assert.doesNotMatch(bodyText(), PT_WORDS, 'the first step');
      servePreview({ rows: [], newCount: 0, duplicateCount: 0 });
      await toPreviewEn('extrato.csv', 'Data,Descrição,Valor\n');
      let text = bodyText();
      assert.match(text, /0 new/, 'counter of new');
      assert.match(text, /0 duplicates/, 'counter of duplicates');
      assert.match(text, /No transactions found in the file/);
      assert.match(text, /Confirm import/);
      assert.doesNotMatch(text, PT_WORDS, 'empty preview');
      servePreview({ rows: [R(0, 'Ride app', 41.19), R(1, 'Padaria Beta', 9.37, { duplicate: true })], newCount: 1, duplicateCount: 1 });
      await click(btn(/^Back$/));
      await flush(10);
      await toPreviewEn('extrato.csv', 'Data,Descrição,Valor\n');
      text = bodyText();
      assert.match(text, /1 new/);
      assert.match(text, /1 duplicate(?!s)/);
      for (const head of ['Date', 'Description', 'Amount', 'Status']) assert.match(text, new RegExp(head), head);
      assert.match(text, /duplicate/i);
      assert.doesNotMatch(text, PT_WORDS, 'preview with rows');
    } finally {
      delete globalThis.__translations;
    }
  });
}
