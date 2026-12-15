import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P47 #06: no Início, o aviso vermelho no topo é só o urgente (saldo diferente do banco, ou um aviso que não é do banco);
// a diferença de um cartão, das parcelas ou da carteira vira uma linha discreta no fim. HOME_MOBILE_MODULE aponta para
// uma cópia mutada.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(process.env.HOME_MOBILE_MODULE || frontSrc('utils/homeMobile.ts')).href);

console.log('\n[P47] aviso do Início');

const strip = (id: string) => ({ id, title: 't', subtitle: 's', to: null });

check('P47-6e saldo diferente do banco continua urgente, no topo', () => {
  assert.equal(H.homeNoticeUrgent({ items: [strip('balance:conta-1')] }), true);
  assert.equal(H.homeNoticeUrgent({ items: [strip('card:cartao-1'), strip('balance:conta-1')] }), true);
});

check('P47-6f diferença de cartão, parcelas ou carteira não é urgente: vai para o fim', () => {
  assert.equal(H.homeNoticeUrgent({ items: [strip('card:cartao-1')] }), false);
  assert.equal(H.homeNoticeUrgent({ items: [strip('installments:cartao-1'), strip('portfolio:corretora')] }), false);
});

check('P47-6g um aviso que não é do banco continua no topo', () => {
  assert.equal(H.homeNoticeUrgent({ items: [strip('overdue:conta')] }), true);
});
