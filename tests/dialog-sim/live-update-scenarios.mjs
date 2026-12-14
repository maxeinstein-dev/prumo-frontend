// P42 L1: the REAL LiveUpdateAbout ("Sobre o app" in Ajustes > Avançado) under jsdom, with a fake controller (the plugin
// and the network never run). Registered by scenarios.mjs, names LU*. Every value is invented.
import assert from 'node:assert/strict';

export function registerLiveUpdateScenarios({ B, scenario, flush, all, btn, bodyText, click }) {
  let current = null;
  async function mount(controllerOver = {}, stateOver = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__toasts = [];
    globalThis.__translations = {};
    const calls = [];
    const state = {
      apkVersion: '1.0.3', apkCode: 3, screenVersion: '0.6.0-b20261207153000', screenRelease: '0.6.0', screenDate: '07/12/2026 15:30', builtin: false, needsApk: false, ...stateOver,
    };
    const controller = {
      getState: async () => ({ ...state }),
      check: async (options) => { calls.push(['check', options]); return { kind: 'up-to-date' }; },
      resetToBuiltin: async () => { calls.push(['reset']); },
      ...controllerOver,
    };
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(B.createElement(B.LiveUpdateAbout, { controller })); });
    await flush(10);
    current = { root };
    return { calls, state };
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });

  as('LU1 "Sobre o app" shows the APK version, the screen version and its date', async () => {
    await mount();
    const t = bodyText();
    assert.match(t, /Versão do app \(APK\)/);
    assert.match(t, /1\.0\.3/);
    assert.match(t, /Versão 0\.6\.0/);
    assert.doesNotMatch(t, /b20261207153000/, 'o carimbo do build não aparece na tela');
    assert.match(t, /Atualizada em/);
    assert.match(t, /07\/12\/2026 15:30/);
  });

  as('LU2 the screen embedded in the APK is said so, with no date and no way back', async () => {
    await mount({}, { builtin: true, screenVersion: 'builtin', screenRelease: '', screenDate: null });
    const t = bodyText();
    assert.match(t, /Tela original do APK/);
    assert.doesNotMatch(t, /Atualizada em/);
    assert.equal(btn(/Voltar para a tela original/), undefined);
  });

  as('LU3 "Procurar atualização" runs the check at once (ignoring the 10-minute interval) and says the result', async () => {
    const { calls } = await mount();
    await click(btn(/^Procurar atualização$/));
    await flush(10);
    assert.deepEqual(calls, [['check', { force: true }]]);
    assert.match(bodyText(), /Você já está com a tela mais recente/);
  });

  as('LU4 a downloaded update says it applies on the next opening', async () => {
    await mount({ check: async () => ({ kind: 'downloaded', version: '0.5.0-b202701010000' }) });
    await click(btn(/^Procurar atualização$/));
    await flush(10);
    assert.match(bodyText(), /Atualização baixada/);
    assert.match(bodyText(), /abrir o app de novo/);
  });

  as('LU5 without network it says so and keeps the button usable', async () => {
    await mount({ check: async () => ({ kind: 'offline' }) });
    await click(btn(/^Procurar atualização$/));
    await flush(10);
    assert.match(bodyText(), /Sem conexão/);
    assert.equal(btn(/^Procurar atualização$/).disabled, false);
  });

  as('LU6 the button is blocked while the check runs', async () => {
    let release;
    await mount({ check: () => new Promise((resolve) => { release = () => resolve({ kind: 'up-to-date' }); }) });
    await click(btn(/^Procurar atualização$|^Procurando/));
    assert.match(btn(/Procurando/)?.textContent ?? '', /Procurando/);
    assert.equal(btn(/Procurando/).disabled, true);
    await B.act(async () => { release(); });
    await flush(10);
    assert.equal(btn(/^Procurar atualização$/).disabled, false);
  });

  as('LU7 an update held back by the APK shows "precisa de um APK novo", from the saved state and from the check', async () => {
    await mount({}, { needsApk: true });
    assert.match(bodyText(), /Há uma atualização que precisa de um APK novo/);
    await unmount();
    await mount({ check: async () => ({ kind: 'needs-apk', minNative: 9 }) });
    assert.doesNotMatch(bodyText(), /precisa de um APK novo/);
    await click(btn(/^Procurar atualização$/));
    await flush(10);
    assert.match(bodyText(), /Há uma atualização que precisa de um APK novo/);
  });

  as('LU8 "Voltar para a tela original" asks first; Cancelar does nothing', async () => {
    const { calls } = await mount();
    await click(btn(/^Voltar para a tela original$/));
    assert.match(bodyText(), /Voltar para a tela original\?/);
    assert.deepEqual(calls, []);
    await click(btn(/^Cancelar$/));
    await flush(5);
    assert.deepEqual(calls, []);
    assert.doesNotMatch(bodyText(), /Voltar para a tela original\?/);
  });

  as('LU9 confirming "Voltar para a tela original" calls reset once', async () => {
    const { calls } = await mount();
    await click(btn(/^Voltar para a tela original$/));
    const confirm = all('button').filter((b) => /^Voltar$/.test((b.textContent ?? '').trim()));
    assert.equal(confirm.length, 1, 'one confirm button named "Voltar"');
    await click(confirm[0]);
    await flush(10);
    assert.deepEqual(calls, [['reset']]);
  });
}
