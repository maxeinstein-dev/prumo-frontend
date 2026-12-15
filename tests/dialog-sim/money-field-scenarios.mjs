// P33 L3: the money fields of the full transaction form (edit mode), the pay-invoice dialog and the salary simulator,
// driven key by key like a browser: a tap selects the whole text, and each key replaces the selected range.
// Registered by scenarios.mjs, names MF*. Every amount is invented.
import assert from 'node:assert/strict';

export function registerMoneyFieldScenarios({ B, w, scenario, flush, all, btn, click }) {
  let current = null;
  async function mount(element) {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__toasts = [];
    globalThis.__translations = {};
    const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(B.createElement(B.QueryClientProvider, { client: qc }, element)); });
    await flush(10);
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
  async function focusAndType(el, keys) {
    assert.ok(el, 'input missing');
    await B.act(async () => { el.blur(); el.focus(); }); // a tap on a field that is not focused: the focus event selects everything
    await flush(2);
    for (const key of keys) {
      await B.act(async () => {
        el.setRangeText(key, el.selectionStart, el.selectionEnd, 'end');
        el.dispatchEvent(new w.Event('input', { bubbles: true }));
      });
      await flush(2);
    }
  }
  const amountField = () => all('input[type=text]')[0];
  const sent = () => document.getElementById('form-amount').textContent;

  as('MF1 edit a launch: the form opens with 120,00; typing "5" over it is 0,05 and what the form sends is 0.05, not 12000.05', async () => {
    await mount(B.createElement(B.MoneyFieldHarness, { initial: 120 }));
    const field = amountField();
    assert.match(field.value, /120,00/);
    await focusAndType(field, '5');
    assert.match(field.value, /0,05/);
    assert.equal(sent(), '0.05');
  });

  as('MF2 edit a launch: typing 1214 over 120,00 gives 12,14; focusing again and typing 50000 gives 500,00', async () => {
    await mount(B.createElement(B.MoneyFieldHarness, { initial: 120 }));
    const field = amountField();
    await focusAndType(field, '1214');
    assert.match(field.value, /12,14/);
    assert.equal(sent(), '12.14');
    await B.act(async () => { field.blur(); });
    await focusAndType(field, '50000');
    assert.match(field.value, /500,00/);
    assert.equal(sent(), '500');
  });

  as('MF2c the WebView places the caret after the focus: the tap (pointerup/click) selects everything again, until the user types', async () => {
    await mount(B.createElement(B.MoneyFieldHarness, { initial: 120 }));
    const field = amountField();
    await B.act(async () => { field.blur(); field.focus(); });
    await flush(2);
    field.setSelectionRange(2, 2); // the WebView's own caret placement, after focus
    await B.act(async () => { field.dispatchEvent(new w.Event('pointerup', { bubbles: true })); });
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, field.value.length], 'pointerup reselects');
    field.setSelectionRange(2, 2);
    await B.act(async () => { field.dispatchEvent(new w.Event('click', { bubbles: true })); });
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, field.value.length], 'click reselects');
    await B.act(async () => {
      field.setRangeText('5', field.selectionStart, field.selectionEnd, 'end');
      field.dispatchEvent(new w.Event('input', { bubbles: true }));
    });
    field.setSelectionRange(2, 2); // the user moves the caret on purpose while typing
    await B.act(async () => { field.dispatchEvent(new w.Event('click', { bubbles: true })); });
    assert.deepEqual([field.selectionStart, field.selectionEnd], [2, 2], 'after typing, a tap only places the caret');
  });

  async function pasteInto(el, text) {
    await B.act(async () => { el.blur(); el.focus(); });
    await flush(2);
    const event = new w.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    await B.act(async () => {
      el.dispatchEvent(event);
      // What a browser does when nobody cancelled the paste: the text lands in the selection and an input event fires.
      if (!event.defaultPrevented) {
        el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
        el.dispatchEvent(new w.Event('input', { bubbles: true }));
      }
    });
    await flush(2);
  }

  as('MF2b pasting a value replaces the field and is read as money: 1.214 is 1.214,00, 1214,8 is 1.214,80, R$ 50 is 50,00', async () => {
    await mount(B.createElement(B.MoneyFieldHarness, { initial: 120 }));
    const field = amountField();
    for (const [text, shown, wire] of [['1.214', '1.214,00', '1214'], ['1214,8', '1.214,80', '1214.8'], ['R$ 50', '50,00', '50'], ['1214.8', '1.214,80', '1214.8']]) {
      await pasteInto(field, text);
      assert.ok(field.value.endsWith(shown) && !/\d$/.test(field.value.slice(0, field.value.length - shown.length)), `pasted ${text}: ${field.value}`);
      assert.equal(sent(), wire, `sent after pasting ${text}`);
    }
  });

  const payDialog = (over = {}) => B.createElement(B.PayInvoiceDialog, {
    monthLabel: 'novembro/2026', suggestedAmount: 1214.8, previousOpenAmount: 0, accounts: [{ id: 'acc-main', name: 'Conta Principal' }], pending: false,
    onConfirm: () => {}, onClose: () => {}, ...over,
  });

  as('MF3 pay invoice: 1.214,80 is selected on focus and typing 50000 over it pays 500,00', async () => {
    const calls = [];
    await mount(payDialog({ onConfirm: (p) => calls.push(p) }));
    const field = document.getElementById('pay-invoice-amount');
    assert.equal(field.value, '1.214,80');
    await focusAndType(field, '50000');
    assert.equal(field.value, '500,00');
    const select = document.querySelector('select');
    await B.act(async () => { select.value = 'acc-main'; select.dispatchEvent(new w.Event('change', { bubbles: true })); });
    await flush(2);
    await click(btn(/^Confirmar pagamento$/i));
    assert.deepEqual(calls, [{ sourceAccountId: 'acc-main', amount: 500 }]);
  });

  const SIM = {
    mode: 'net', amount: '5000,00', date: '2026-12-08', dependents: '0', workedDays: '', bracketMethod: 'DEDUCTION', rounding: 'TRUNCATE',
    lines: [{ key: 'l1', label: 'Bônus', amount: '300,00', kind: 'EARNING', inInssBase: false, inIrrfBase: false, inFgtsBase: false }],
  };

  as('MF4 salary simulator: the gross and an item are selected on focus; typing over them replaces, not appends', async () => {
    await mount(B.createElement(B.SimulatorPanel, { initial: SIM }));
    const gross = document.getElementById('sim-amount');
    assert.equal(gross.value, '5000,00');
    await focusAndType(gross, '650000');
    assert.equal(gross.value, '6.500,00');
    const item = document.getElementById('sim-line-l1-amount');
    assert.equal(item.value, '300,00');
    await focusAndType(item, '25000');
    assert.equal(item.value, '250,00');
  });

  // P47 #16: the salary simulator has no fixed hint; each one opens with the "i" of its field
  as('P47-16c salary simulator: no fixed hint; the hint of a field opens with its "i"', async () => {
    await mount(B.createElement(B.SimulatorPanel, { initial: SIM }));
    const text = () => document.body.textContent;
    for (const hint of [/Escolhe as tabelas/, /Vazio é o mês inteiro/, /Proventos somam ao bruto/, /Os padrões são os usados/]) {
      assert.doesNotMatch(text(), hint, `fixed hint: ${hint}`);
    }
    const info = document.querySelector('[data-testid="panel-info"][aria-label*="Data"]');
    assert.ok(info, 'the date field has no "i"');
    await click(info);
    assert.match(text(), /Escolhe as tabelas/);
  });
}
