import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 13: six small points found while checking the screens of P48 and P50 on /demo (375 px and 1280 px, pt and
// en). One check per point. Invented values only.
const load = async (rel: string) => import(pathToFileURL(frontSrc(rel)).href);
/* eslint-disable @typescript-eslint/no-explicit-any */
const H: any = await load('utils/homeMobile.ts');
const HT: any = await load('utils/homeTexts.ts');
const DS: any = await load('utils/desktopShell.ts');
const ST: any = await load('utils/shellTexts.ts');
const P: any = await load('utils/installmentPlan.ts');
const STM: any = await load('utils/statementTexts.ts');
const R: any = await load('utils/captureReading.ts');
const CT: any = await load('utils/captureTexts.ts');
const L: any = await load('utils/locale.ts');
/* eslint-enable @typescript-eslint/no-explicit-any */

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const en = JSON.parse(read('i18n/en-US.json')) as Record<string, unknown>;
const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, unknown>;
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };

console.log('\n[acabamento P48/P50] Início, menu, parcelas, Caixa');

check('1. Início: with the Caixa over the limit the count shows once (the line on top); the leftover block drops its line', () => {
  const money = (cents: number) => `R$ ${(cents / 100).toFixed(2)}`;
  const items = [{ type: 'EXPENSE', amount: 10 }, { type: 'EXPENSE', amount: 5 }];
  const over = { pending: 2, oldestWaitingDays: 3, overLimit: true };
  assert.ok(H.captureBacklogStrip(over), 'the line on top stays');
  assert.equal(H.capturesLine(2, items, money, HT.homeTx(null), over), null, 'no second count in the leftover block');
  // under the limit, or an older server without the backlog: the leftover block keeps its line, as before
  assert.match(H.capturesLine(2, items, money, HT.homeTx(null), { pending: 2, oldestWaitingDays: 1, overLimit: false }), /^2 capturas a confirmar/);
  assert.match(H.capturesLine(2, items, money, HT.homeTx(null), null), /^2 capturas a confirmar/);
  assert.match(H.capturesLine(2, items, money), /^2 capturas a confirmar/);
});

check('2. the installments field: the label "Parcelas" names the input (htmlFor/id), so a screen reader reads it', () => {
  const src = read('components/transactions/InstallmentsField.tsx');
  const label = /<label[^>]*htmlFor=\{(\w+)\}/.exec(src);
  assert.ok(label, '<label> has htmlFor');
  assert.match(src, new RegExp(`<input[\\s\\S]*?id=\\{${label![1]}\\}`), 'the <input> carries the same id');
  assert.match(src, /useId\(\)/, 'the id is unique per field (useId)');
});

check('3. the badge of the menu in English: "1 capture waiting for confirmation" (singular), plural from 2', () => {
  const sx = ST.shellTx(en);
  const tabOf = (n: number) => DS.desktopNav('/app', n).tabs.find((t: { id: string }) => t.id === 'transactions');
  assert.equal(sx(tabOf(1).badgeAriaKey, { count: tabOf(1).badge }), '1 capture waiting for confirmation');
  assert.equal(sx(tabOf(3).badgeAriaKey, { count: tabOf(3).badge }), '3 captures waiting for confirmation');
  assert.equal(ST.shellTx(pt)(tabOf(1).badgeAriaKey, { count: '1' }), '1 captura esperando confirmação');
  assert.equal(ST.shellTx(null)(tabOf(1).badgeAriaKey, { count: '1' }), '1 captura esperando confirmação');
  assert.equal(pt.shellBadgeAriaOne, ST.SHELL_TEXTS_PT.shellBadgeAriaOne, 'pt-BR has the singular too');
  assert.match(read('components/DesktopNav.tsx'), /sx\(tab\.badgeAriaKey/, 'the menu reads the key of the tab');
});

check('4. the preview of the installments: day/month in Portuguese, month/day in English', () => {
  const plan = { installments: 3, rows: [{ number: 1, amount: 83, date: '2026-12-13', invoiceMonth: '2026-12', invoiceState: 'open' }] };
  const money = (n: number) => `R$${n.toFixed(2)}`;
  assert.equal(P.installmentPlanLines(plan, money, STM.statementTextPt)[0], '1/3 · R$83.00 em 13/12 · fatura de dezembro');
  const line = inEn(() => P.installmentPlanLines(plan, money, (k: string, v: Record<string, string | number>) => STM.statementText(en, k, v))[0]);
  assert.equal(line, '1/3 · R$83.00 on 12/13 · December invoice');
});

check('5. the text block of a capture only the bank saw is "Texto do banco"; a notification keeps "Texto da notificação"', () => {
  assert.equal(R.rawTextTitleKey('open-finance'), 'captureRawTextBank');
  assert.equal(R.rawTextTitleKey('com.nu.production'), 'captureRawText');
  assert.equal(CT.captureText(pt, 'captureRawTextBank'), 'Texto do banco');
  assert.equal(CT.captureText(en, 'captureRawTextBank'), 'Bank text');
  assert.equal(CT.captureText(pt, 'captureRawText'), 'Texto da notificação');
  assert.match(read('components/captures/CaptureCard.tsx'), /tx\(rawTextTitleKey\(item\.package\)\)/, 'the card asks the title by the package');
});

check('6. a capture whose bank value differs never goes in one tap ("Completar" opens the form with both values)', () => {
  const suggestion = { type: 'EXPENSE', accountId: 'acc-card', categoryName: 'FOOD', amount: 61.4, description: 'Padaria inventada', date: '2026-12-07T15:05:00.000Z', warning: 'BANK_VALUE_DIFFERS' };
  assert.equal(R.oneTapConfirmBody(suggestion, '2026-12-08').ok, false);
  assert.equal(R.canConfirmInOneTap(suggestion), false);
  assert.equal(R.canConfirmInOneTap({ ...suggestion, warning: null }), true, 'the same value from the bank still goes in one tap');
});
