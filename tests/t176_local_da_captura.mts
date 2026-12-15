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
