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

  as('PI1 the modal opens with the invoice amount in the text and in the field; the earlier open invoices are shown apart', async () => {
    await mount(payDialog());
    assert.match(bodyText(), /R\$ 764\.90/);
    assert.equal(field().value, '764,90');
    assert.match(bodyText(), /Faturas anteriores em aberto/);
    assert.match(bodyText(), /R\$ 1214\.80/);
    assert.doesNotMatch(bodyText(), /Dívida total do cartão/);
    assert.match(bodyText(), /Pagar fatura/);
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

  as('PI3 focusing the field selects all: typing 500 over "1.214,80" sends 500, not 12.148,05', async () => {
    const calls = [];
    await mount(payDialog({ suggestedAmount: 1214.8, previousOpenAmount: 0, onConfirm: (p) => calls.push(p) }));
    const el = field();
    assert.equal(el.value, '1214,80');
    await B.act(async () => { el.focus(); });
    await flush(2);
    assert.equal(el.selectionStart, 0, 'selection starts at 0');
    assert.equal(el.selectionEnd, el.value.length, 'everything is selected');
    // Typing over a full selection replaces the whole text.
    await typeReplacing(el, '500');
    assert.equal(el.value, '500');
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
}
