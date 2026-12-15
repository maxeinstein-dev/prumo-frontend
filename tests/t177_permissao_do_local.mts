import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P46 ticket 05: o pedido de permissão do local da captura e o controle em Ajustes. src/utils/captureLocationPermission.ts
// lê o estado do plugin (APK antigo: sem estado, nada aparece) e decide o aviso único. CAPTURE_LOCATION_PERMISSION_MODULE
// aponta para uma cópia mutada.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(process.env.CAPTURE_LOCATION_PERMISSION_MODULE || frontSrc('utils/captureLocationPermission.ts')).href);

console.log('\n[P46] permissão do local da captura');

const answer = (state: string, enabled = state !== 'off') => ({ state, enabled, precise: state === 'on', background: state === 'on' });

await checkAsync('P46-05a o estado vem do plugin; APK antigo (método que não existe) ou resposta estranha dão null', async () => {
  assert.deepEqual(await P.readLocationState({ getLocationState: async () => answer('no-permission') }), answer('no-permission'));
  assert.equal(await P.readLocationState({ getLocationState: async () => { throw Object.assign(new Error('not implemented'), { code: 'UNIMPLEMENTED' }); } }), null);
  assert.equal(await P.readLocationState({}), null);
  for (const raw of [null, {}, { state: 'talvez', enabled: true }, { state: 'on' }, 'on']) {
    assert.equal(await P.readLocationState({ getLocationState: async () => raw }), null, JSON.stringify(raw));
  }
});

check('P46-05b o aviso aparece uma vez: sem permissão, com o leitor de avisos ligado e ainda não respondido', () => {
  const offer = (over: Record<string, unknown>) => P.shouldOfferLocation({ state: answer('no-permission'), accessEnabled: true, answered: false, ...over });
  assert.equal(offer({}), true);
  assert.equal(offer({ answered: true }), false, 'respondido não volta');
  assert.equal(offer({ accessEnabled: false }), false, 'leitor de avisos desligado');
  assert.equal(offer({ accessEnabled: null }), false, 'leitor ainda desconhecido');
  assert.equal(offer({ state: null }), false, 'APK antigo');
  assert.equal(offer({ state: answer('on') }), false, 'já concedida');
  assert.equal(offer({ state: answer('off') }), false, 'desligada em Ajustes');
});

check('P46-05c a resposta ao aviso fica guardada neste aparelho', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(P.offerAnswered(storage), false);
  P.markOfferAnswered(storage);
  assert.equal(P.offerAnswered(storage), true);
  // Sem armazenamento (navegador bloqueando), o aviso não insiste nem quebra
  assert.equal(P.offerAnswered(null), true);
  assert.doesNotThrow(() => P.markOfferAnswered(null));
});

check('P46-05d textos do local da captura em português e em inglês', () => {
  const pt = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
  const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
  for (const key of ['captureLocationTitle', 'captureLocationOn', 'captureLocationOff', 'captureLocationNoPermission', 'captureLocationHint',
    'captureLocationSwitch', 'captureLocationAllow', 'captureLocationOfferTitle', 'captureLocationOfferBody', 'captureLocationOfferAllow',
    'captureLocationOfferLater']) {
    assert.ok(typeof pt[key] === 'string' && pt[key], `pt ${key}`);
    assert.ok(typeof en[key] === 'string' && en[key] && en[key] !== pt[key], `en ${key}`);
  }
  assert.equal(pt.captureLocationNoPermission, 'Sem permissão');
  assert.equal(pt.captureLocationOfferLater, 'Agora não');
});

check('P46-05e quem já tem a permissão nunca vê o aviso, nem se a retirar depois', () => {
  assert.equal(P.offerSettledBy(answer('on')), true);
  assert.equal(P.offerSettledBy(answer('no-permission')), false);
  assert.equal(P.offerSettledBy(answer('off')), false);
  assert.equal(P.offerSettledBy(null), false);
});

check('P46-05f em Ajustes, o pedido sem permissão de volta só mostra a dica de abrir os ajustes do app (sem abrir sozinho)', () => {
  assert.equal(P.showSettingsHintAfterAsking(answer('no-permission')), true);
  assert.equal(P.showSettingsHintAfterAsking(answer('on')), false);
  assert.equal(P.showSettingsHintAfterAsking(null), false);
});

check('P46-05g a dica dos ajustes e o erro do interruptor têm texto próprio', () => {
  const pt = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
  const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
  for (const key of ['captureLocationSettingsHint', 'captureLocationSwitchFailed']) {
    assert.ok(typeof pt[key] === 'string' && pt[key], `pt ${key}`);
    assert.ok(typeof en[key] === 'string' && en[key] && en[key] !== pt[key], `en ${key}`);
  }
});
