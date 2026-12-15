import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P46 ticket 01: o local da captura (onde o celular estava quando o aviso chegou). src/utils/captureLocation.ts monta o
// link do mapa; o diálogo da captura mostra "Ver no mapa" (cenário P46-* do simulador). CAPTURE_LOCATION_MODULE aponta
// para uma cópia mutada. Pontos fictícios (meio do Atlântico).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(process.env.CAPTURE_LOCATION_MODULE || frontSrc('utils/captureLocation.ts')).href);

console.log('\n[P46] local da captura');

const point = { latitude: -10.123456, longitude: -30.654321, accuracyMeters: 12, locatedAt: '2026-12-07T12:00:04.000Z' };

check('P46-a o link abre o mapa exatamente no ponto', () => {
  assert.equal(L.captureMapUrl(point), 'https://www.google.com/maps/search/?api=1&query=-10.123456%2C-30.654321');
});

check('P46-b sem local, ou com um ponto que não existe, não há link', () => {
  for (const value of [null, undefined, {}, { latitude: 1 }, { ...point, latitude: 90.5 }, { ...point, longitude: -180.5 },
    { ...point, latitude: Number.NaN }, { ...point, latitude: '1' }]) {
    assert.equal(L.captureMapUrl(value), null, JSON.stringify(value));
  }
});

check('P46-c o texto "Ver no mapa" existe em português e em inglês, traduzido', () => {
  const pt = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
  const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
  assert.equal(pt.captureFormMap, 'Ver no mapa');
  assert.equal(en.captureFormMap, 'See on the map');
});

// P46 ticket 02: a linha mostra "Perto de: rua, bairro" quando o celular resolveu o endereço e "±N m" quando a precisão é
// pior que 100 m. captureLocationLine decide o que mostrar; o texto fica com a tela.
check('P46-d com endereço, a linha traz o endereço e o mesmo link do mapa', () => {
  const line = L.captureLocationLine({ ...point, address: ' Rua Ficticia, Bairro Inventado ' });
  assert.equal(line.address, 'Rua Ficticia, Bairro Inventado');
  assert.equal(line.url, L.captureMapUrl(point));
});

check('P46-e sem endereço (ausente, vazio ou não texto) a linha não traz endereço', () => {
  for (const address of [undefined, null, '', '   ', 42]) {
    assert.equal(L.captureLocationLine({ ...point, address }).address, null, String(address));
  }
});

check('P46-f a precisão só aparece quando é pior que 100 m, em metros inteiros', () => {
  const accuracy = (accuracyMeters: unknown) => L.captureLocationLine({ ...point, accuracyMeters }).accuracyMeters;
  assert.equal(accuracy(12), null);
  assert.equal(accuracy(100), null);
  assert.equal(accuracy(100.4), null);
  assert.equal(accuracy(101), 101);
  assert.equal(accuracy(250.6), 251);
  assert.equal(accuracy(null), null);
  assert.equal(accuracy('300'), null);
});

check('P46-g sem um ponto válido não há linha', () => {
  for (const value of [null, undefined, {}, { ...point, latitude: 90.5 }]) assert.equal(L.captureLocationLine(value), null);
});

check('P46-h "Perto de" e a precisão existem em português e em inglês', () => {
  const pt = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
  const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
  assert.equal(pt.captureFormNear, 'Perto de: {address}');
  assert.equal(en.captureFormNear, 'Near: {address}');
  assert.equal(pt.captureFormAccuracy, '±{meters} m');
  assert.equal(en.captureFormAccuracy, '±{meters} m');
});
