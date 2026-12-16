// P30 L2: the REAL PayInvoiceDialog and UndoPaymentDialog under jsdom. Registered by scenarios.mjs, names PI* / PU*.
// Every name and amount is invented.
import assert from 'node:assert/strict';

export function registerPayInvoiceScenarios({ B, w, scenario, flush, all, btn, bodyText, click }) {
  let current = null;
  async function mount(element) {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__toasts = [];
    globalThis.__translations = {};
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(element); });
    await flush(5);
    current = { root };
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const accounts = [{ id: 'acc-main', name: 'Conta Principal' }, { id: 'acc-2', name: 'Reserva' }];
  const field = () => document.getElementById('pay-invoice-amount');
  async function typeReplacing(el, value) {
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    await B.act(async () => { setter.call(el, value); el.dispatchEvent(new w.Event('input', { bubbles: true })); });
    await flush(2);
  }
  async function choose(selectEl, value) {
    const setter = Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value').set;
    await B.act(async () => { setter.call(selectEl, value); selectEl.dispatchEvent(new w.Event('change', { bubbles: true })); });
    await flush(2);
  }
  const payDialog = (over = {}) => B.createElement(B.PayInvoiceDialog, {
    monthLabel: 'novembro/2026', suggestedAmount: 764.9, previousOpenAmount: 1214.8, onGoToPreviousOpen: () => {}, accounts, pending: false,
    onConfirm: () => {}, onClose: () => {}, ...over,
  });

  // P47 #19: the amount of the invoice is in the field only (the text names the invoice)
  as('PI1 the modal opens with the invoice amount in the field; the earlier open invoices are shown apart', async () => {
    await mount(payDialog());
    assert.equal(field().value, '764,90');
    assert.match(bodyText(), /Faturas anteriores em aberto/);
    assert.match(bodyText(), /R\$ 1214\.80/);
    assert.doesNotMatch(bodyText(), /Dívida total do cartão/);
    assert.match(bodyText(), /Pagar fatura/);
  });

  // P47 #19 (part 3): the amount of the invoice once, in the field; the hint of the field in its "i"
  as('P47-19i pay invoice: the amount once (in the field, not repeated in the text); the hint opens with the "i" of the field', async () => {
    await mount(payDialog({ previousOpenAmount: 0 }));
    assert.equal(field().value, '764,90');
    assert.doesNotMatch(bodyText(), /R\$ 764\.90/, 'the amount is repeated in the text above the field');
    assert.match(bodyText(), /novembro\/2026/, 'the text must still name the invoice');
    assert.doesNotMatch(bodyText(), /deixe como está/, 'the hint is a fixed line');
    const info = document.querySelector('[data-testid="panel-info"]');
    assert.ok(info, 'the field has no "i"');
    await click(info);
    assert.match(bodyText(), /deixe como está/);
  });

  as('P47-19j a partial payment typed: the total of the invoice shows under the field (the second number only when it differs)', async () => {
    await mount(payDialog({ previousOpenAmount: 0 }));
    assert.doesNotMatch(bodyText(), /R\$ 764\.90/, 'the total repeats while the field holds it');
    await typeReplacing(field(), '500,00');
    assert.match(bodyText(), /R\$ 764\.90/, 'the total of the invoice is gone once another amount is typed');
  });

  as('PI2 no earlier-invoices line when nothing is open before', async () => {
    await mount(payDialog({ suggestedAmount: 300, previousOpenAmount: 0 }));
    assert.doesNotMatch(bodyText(), /Faturas anteriores em aberto/);
    assert.equal(field().value, '300,00');
  });

  as('PI5 tapping the earlier-invoices line goes to the previous invoice', async () => {
    let went = 0;
    await mount(payDialog({ onGoToPreviousOpen: () => { went += 1; } }));
    await click(btn(/Faturas anteriores em aberto/));
    assert.equal(went, 1);
  });

  as('PI3 focusing the field selects all: typing 500,00 over "1.214,80" sends 500, not 12.148,05', async () => {
    const calls = [];
    await mount(payDialog({ suggestedAmount: 1214.8, previousOpenAmount: 0, onConfirm: (p) => calls.push(p) }));
    const el = field();
    assert.equal(el.value, '1.214,80');
    await B.act(async () => { el.focus(); });
    await flush(2);
    assert.equal(el.selectionStart, 0, 'selection starts at 0');
    assert.equal(el.selectionEnd, el.value.length, 'everything is selected');
    // Typing over a full selection replaces the whole text.
    await typeReplacing(el, '500,00');
    assert.equal(el.value, '500,00');
    await choose(document.querySelector('select'), 'acc-main');
    await click(btn(/^Confirmar pagamento$/i));
    assert.deepEqual(calls, [{ sourceAccountId: 'acc-main', amount: 500 }]);
  });

  as('PI4 confirm needs a source account and an amount above zero', async () => {
    await mount(payDialog());
    assert.equal(btn(/^Confirmar pagamento$/i).disabled, true, 'no account yet');
    await choose(document.querySelector('select'), 'acc-main');
    assert.equal(btn(/^Confirmar pagamento$/i).disabled, false);
    await typeReplacing(field(), '');
    assert.equal(btn(/^Confirmar pagamento$/i).disabled, true, 'empty amount');
  });

  const rows = [
    { id: 'p-new', amount: 464.9, dateLabel: '09/11/2026', accountId: 'acc-main' },
    { id: 'p-old', amount: 300, dateLabel: '05/11/2026', accountId: 'acc-main' },
  ];
  const undoDialog = (payments, onConfirm) => B.createElement(B.UndoPaymentDialog, { payments, pending: false, onConfirm, onClose: () => {} });

  as('PU1 two payments: both listed with amount and date, the most recent is the default, and its id is sent', async () => {
    const calls = [];
    await mount(undoDialog(rows, (id) => calls.push(id)));
    assert.match(bodyText(), /R\$ 464\.90/);
    assert.match(bodyText(), /09\/11\/2026/);
    assert.match(bodyText(), /R\$ 300\.00/);
    assert.match(bodyText(), /05\/11\/2026/);
    const radios = all('input[type=radio]');
    assert.equal(radios.length, 2);
    assert.equal(radios.find((r) => r.checked).value, 'p-new');
    await click(btn(/^Desfazer pagamento$/i));
    assert.deepEqual(calls, ['p-new']);
  });

  as('PU2 choosing the older payment sends the older id', async () => {
    const calls = [];
    await mount(undoDialog(rows, (id) => calls.push(id)));
    await click(all('input[type=radio]').find((r) => r.value === 'p-old'));
    await click(btn(/^Desfazer pagamento$/i));
    assert.deepEqual(calls, ['p-old']);
  });

  as('PU3 one payment: no list, the same confirmation as before, and its id is sent', async () => {
    const calls = [];
    await mount(undoDialog([rows[0]], (id) => calls.push(id)));
    assert.equal(all('input[type=radio]').length, 0);
    await click(btn(/^Desfazer pagamento$/i));
    assert.deepEqual(calls, ['p-new']);
  });
  // ---- P30 L3: the paying account ------------------------------------------------------------------------------------
  as('PI6 the modal comes with the card paying account already selected, and confirms with it untouched', async () => {
    const calls = [];
    await mount(payDialog({ defaultAccountId: 'acc-2', onConfirm: (p) => calls.push(p) }));
    assert.equal(document.querySelector('select').value, 'acc-2');
    assert.equal(btn(/^Confirmar pagamento$/i).disabled, false);
    await click(btn(/^Confirmar pagamento$/i));
    assert.deepEqual(calls, [{ sourceAccountId: 'acc-2', amount: 764.9 }]);
  });

  as('PI7 without a default account nothing is selected, as before', async () => {
    await mount(payDialog());
    assert.equal(document.querySelector('select').value, '');
    assert.equal(btn(/^Confirmar pagamento$/i).disabled, true);
  });

  as('PF1 the paying account field is called "Conta que paga a fatura", offers "Nenhuma" and the accounts, and reports the choice', async () => {
    const picked = [];
    await mount(B.createElement(B.PayingAccountField, { value: '', onChange: (id) => picked.push(id), accounts }));
    assert.match(bodyText(), /Conta que paga a fatura/);
    const select = document.querySelector('select');
    assert.deepEqual([...select.options].map((o) => o.text), ['Nenhuma', 'Conta Principal', 'Reserva']);
    await choose(select, 'acc-2');
    assert.deepEqual(picked, ['acc-2']);
    await choose(select, '');
    assert.deepEqual(picked, ['acc-2', '']);
  });

  as('PI8 paying above what is owed asks for a confirmation that says the excess becomes credit; confirming sends it', async () => {
    const calls = [];
    await mount(payDialog({ suggestedAmount: 700, previousOpenAmount: 300, defaultAccountId: 'acc-main', onConfirm: (p) => calls.push(p) }));
    await typeReplacing(field(), '150000');
    await click(btn(/^Confirmar pagamento$/i));
    assert.deepEqual(calls, [], 'not sent yet');
    assert.match(bodyText(), /R\$\s?500,00 a mais/);
    assert.match(bodyText(), /crédito no cartão/);
    await click(btn(/^Pagar mesmo assim$/i));
    assert.deepEqual(calls, [{ sourceAccountId: 'acc-main', amount: 1500 }]);
  });

  as('PI9 paying exactly what is owed (invoice plus earlier ones) or less needs no confirmation', async () => {
    const calls = [];
    await mount(payDialog({ suggestedAmount: 700, previousOpenAmount: 300, defaultAccountId: 'acc-main', onConfirm: (p) => calls.push(p) }));
    await typeReplacing(field(), '100000');
    await click(btn(/^Confirmar pagamento$/i));
    assert.deepEqual(calls, [{ sourceAccountId: 'acc-main', amount: 1000 }]);
  });

  as('PC1 the Fluxo asks, for each card without a paying account, which account pays it', async () => {
    await mount(B.createElement(B.PayerChoice, { cards: [{ id: 'c1', name: 'Cartao A' }, { id: 'c2', name: 'Cartao B' }], accounts, busyCardId: null, onChoose: () => {} }));
    assert.match(bodyText(), /Cartao A/);
    assert.match(bodyText(), /Cartao B/);
    assert.equal(all('select').length, 2);
    assert.ok(all('button').every((b) => b.disabled), 'nothing chosen yet');
  });

  as('PC2 choosing an account and confirming sends the card and the account once', async () => {
    const calls = [];
    await mount(B.createElement(B.PayerChoice, { cards: [{ id: 'c1', name: 'Cartao A' }], accounts, busyCardId: null, onChoose: (card, account) => calls.push([card, account]) }));
    await choose(document.querySelector('select'), 'acc-main');
    await click(btn(/Usar esta conta/i));
    assert.deepEqual(calls, [['c1', 'acc-main']]);
  });

  as('PC3 while one card is being saved its button is disabled', async () => {
    await mount(B.createElement(B.PayerChoice, { cards: [{ id: 'c1', name: 'Cartao A' }], accounts, busyCardId: 'c1', onChoose: () => {} }));
    await choose(document.querySelector('select'), 'acc-main');
    assert.equal(btn(/Usar esta conta|Salvando/i).disabled, true);
  });

  as('PC5 the name of the card is not prefixed with "Cartão" again', async () => {
    await mount(B.createElement(B.PayerChoice, { cards: [{ id: 'c1', name: 'Cartão Roxo' }], accounts, busyCardId: null, onChoose: () => {} }));
    assert.doesNotMatch(bodyText(), /Cartão Cartão/);
    assert.match(bodyText(), /Cartão Roxo: qual conta paga a fatura\?/);
  });

  as('PC4 no cards, nothing is shown', async () => {
    await mount(B.createElement(B.PayerChoice, { cards: [], accounts, busyCardId: null, onChoose: () => {} }));
    assert.equal(all('select').length, 0);
  });
}
