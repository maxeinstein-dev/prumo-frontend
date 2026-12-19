import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 08: the import runs every 3 hours and the bank may update only once a day, so Ajustes > Open Finance shows,
// per connection and on the tap (P47), when the bank data was last updated: "Dado do banco de hoje, 09:12". It comes from
// `bankUpdatedAt` of GET /open-finance/links; an older server does not send it, and then nothing is shown. Invented
// data only.
const linksPath = process.env.OPEN_FINANCE_LINKS_MODULE || frontSrc('utils/openFinanceLinks.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(linksPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const en = JSON.parse(read('i18n/en-US.json')) as Record<string, unknown>;
const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, unknown>;
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };

console.log('\n[hora do dado do banco] utils/openFinanceLinks.ts, OpenFinanceCard, demo');

// Local times of the device, as the screen shows them.
const NOW = new Date(2026, 11, 19, 15, 0);
const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).toISOString();

check('the time of the bank data: today, yesterday, or the day; in Portuguese and in English', () => {
  L.setActiveLocale('pt-BR');
  assert.equal(M.bankDataText(at(19, 9, 12), NOW), 'Dado do banco de hoje, 09:12');
  assert.equal(M.bankDataText(at(18, 21, 5), NOW), 'Dado do banco de ontem, 21:05');
  assert.equal(M.bankDataText(at(16, 8, 0), NOW), 'Dado do banco de 16/12, 08:00');
  assert.equal(inEn(() => M.bankDataText(at(19, 9, 12), NOW)), 'Bank data from today, 09:12');
  assert.equal(inEn(() => M.bankDataText(at(18, 21, 5), NOW)), 'Bank data from yesterday, 21:05');
  assert.equal(inEn(() => M.bankDataText(at(16, 8, 0), NOW)), 'Bank data from 12/16, 08:00');
});

check('nothing when the server does not send it (an older server, or a bank that sends no date)', () => {
  assert.equal(M.bankDataText(undefined, NOW), null);
  assert.equal(M.bankDataText(null, NOW), null);
  assert.equal(M.bankDataText('not a date', NOW), null);
});

check('texts in Portuguese and English; the "not read yet" line no longer says the import is daily', () => {
  for (const key of ['invOfBankDataToday', 'invOfBankDataYesterday', 'invOfBankDataOn', 'invOfBankDataHint']) {
    assert.equal(typeof pt[key], 'string', `pt-BR.json without ${key}`);
    assert.equal(typeof en[key], 'string', `en-US.json without ${key}`);
    assert.notEqual(pt[key], en[key], `${key} is not translated`);
  }
  assert.ok(!String(pt.invNotReadYet).includes('diária'), String(pt.invNotReadYet));
  assert.ok(!String(en.invNotReadYet).includes('daily'), String(en.invNotReadYet));
});

check('the card shows it on the tap of the sync line of each connection', () => {
  const card = read('components/openFinance/OpenFinanceCard.tsx');
  assert.match(card, /bankDataText\(item\.bankUpdatedAt/);
  assert.match(card, /aria-expanded/);
});

check('the demo has one invented connection, read today, with the time of the bank data', () => {
  const now = new Date('2026-12-19T15:00:00.000Z');
  const res = A.handleDemoRequest({ method: 'get', url: '/open-finance/links', params: { householdId: A.DEMO_HOUSEHOLD_ID } }, now);
  assert.equal(res.status, 200);
  const items = res.body.data.items;
  assert.equal(items.length, 1);
  assert.equal(items[0].error, null);
  assert.equal(items[0].lastError, null);
  assert.ok(items[0].accounts.length > 0);
  assert.ok(items[0].bankUpdatedAt.startsWith('2026-12-19T'), items[0].bankUpdatedAt);
  assert.ok(items[0].lastSyncAt >= items[0].bankUpdatedAt, 'read after the bank updated');
});
