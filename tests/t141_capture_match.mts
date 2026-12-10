import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P38 L1: a capture that looks like a transaction already in the books ("parece com Pizzaria de 01/12") and the card
// ending the user can teach. The pure parts: what the search asks, when a one-tap confirm must open the form instead
// (a match exists; a failed search never blocks), and when "lembrar o final 4321 neste cartão" is offered. CAPTURE_MATCH_MODULE
// points at a mutated copy. Invented data only.
const modPath = process.env.CAPTURE_MATCH_MODULE || frontSrc('utils/captureMatches.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(modPath).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');

console.log('\n[capture match] utils/captureMatches.ts');

const draft = (over: Record<string, unknown> = {}) => ({ type: 'EXPENSE', accountId: 'acc-main', categoryName: 'FOOD', amount: 95, description: '', date: '2026-12-01', ...over });
const match = (over: Record<string, unknown> = {}) => ({ id: 'tx-1', description: 'Pizzaria Teste', date: '2026-12-01', amount: 95, type: 'EXPENSE', accountId: 'acc-main', categoryName: 'FOOD', ...over });

check('matchQueryOfDraft: asks for the account, amount, day and type the form is about to write', () => {
  assert.deepEqual(M.matchQueryOfDraft(draft(), 95), { accountId: 'acc-main', amount: 95, date: '2026-12-01', type: 'EXPENSE' });
});

check('matchQueryOfDraft: no account yet, no amount, no type or a date that is not a day: no search (it runs when the account is chosen)', () => {
  assert.equal(M.matchQueryOfDraft(draft({ accountId: '' }), 95), null);
  assert.equal(M.matchQueryOfDraft(draft(), null), null);
  assert.equal(M.matchQueryOfDraft(draft(), 0), null);
  assert.equal(M.matchQueryOfDraft(draft({ type: null }), 95), null);
  assert.equal(M.matchQueryOfDraft(draft({ date: '01/12/2026' }), 95), null);
});

check('matchQueryOfBody: the one-tap body gives the same question', () => {
  assert.deepEqual(M.matchQueryOfBody({ type: 'EXPENSE', accountId: 'acc-main', categoryName: 'FOOD', amount: 95, date: '2026-12-01', paid: true }), { accountId: 'acc-main', amount: 95, date: '2026-12-01', type: 'EXPENSE' });
});

check('matchSearchKey: any change of the question changes the key (the hint comes back after an edit)', () => {
  const base = M.matchSearchKey(M.matchQueryOfDraft(draft(), 95));
  assert.notEqual(base, M.matchSearchKey(M.matchQueryOfDraft(draft({ accountId: 'acc-other' }), 95)));
  assert.notEqual(base, M.matchSearchKey(M.matchQueryOfDraft(draft(), 95.5)));
  assert.notEqual(base, M.matchSearchKey(M.matchQueryOfDraft(draft({ date: '2026-12-02' }), 95)));
  assert.equal(base, M.matchSearchKey(M.matchQueryOfDraft(draft(), 95)));
});

await checkAsync('hasPossibleMatch: true when the search finds a transaction, false when it finds none', async () => {
  const q = M.matchQueryOfDraft(draft(), 95);
  assert.equal(await M.hasPossibleMatch(async () => [match()], q), true);
  assert.equal(await M.hasPossibleMatch(async () => [], q), false);
});

await checkAsync('hasPossibleMatch: a search that fails never blocks the confirm (false)', async () => {
  const q = M.matchQueryOfDraft(draft(), 95);
  assert.equal(await M.hasPossibleMatch(async () => { throw new Error('offline'); }, q), false);
});

check('matchTitle: the description, else the category, else nothing', () => {
  assert.equal(M.matchTitle(match()), 'Pizzaria Teste');
  assert.equal(M.matchTitle(match({ description: null })), 'FOOD');
  assert.equal(M.matchTitle(match({ description: '  ', categoryName: null })), '');
});

const item = (over: Record<string, unknown> = {}, suggestion: Record<string, unknown> = {}) => ({
  id: 'cap-1', package: 'com.nu.production', title: null, text: 'x', postedAt: '2026-12-01T15:00:00.000Z', status: 'PENDING', transactionId: null,
  parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', amountCents: 9500 },
  suggestion: { type: 'EXPENSE', accountId: null, categoryName: null, amount: 95, description: null, date: '2026-12-01T15:00:00.000Z', cardLast4: '4321', warning: null, ...suggestion },
  ...over,
});

check('cardToRemember: a card ending read, the account picked by hand (the suggestion had none): offer the ending', () => {
  assert.deepEqual(M.cardToRemember(item(), draft({ accountId: 'acc-card' })), { package: 'com.nu.production', cardLast4: '4321', accountId: 'acc-card' });
});

check('cardToRemember: also offered when the user changed the account the server suggested', () => {
  assert.deepEqual(M.cardToRemember(item({}, { accountId: 'acc-old' }), draft({ accountId: 'acc-card' })), { package: 'com.nu.production', cardLast4: '4321', accountId: 'acc-card' });
});

check('cardToRemember: nothing to offer when the account is the one the server already suggested, none picked, or no ending was read', () => {
  assert.equal(M.cardToRemember(item({}, { accountId: 'acc-card' }), draft({ accountId: 'acc-card' })), null);
  assert.equal(M.cardToRemember(item(), draft({ accountId: '' })), null);
  assert.equal(M.cardToRemember(item({}, { cardLast4: null }), draft({ accountId: 'acc-card' })), null);
  assert.equal(M.cardToRemember(item({}, { cardLast4: '12' }), draft({ accountId: 'acc-card' })), null);
});

check('linkLoses: says what the user chose that linking will not apply (the split, the settlement, another category, another month)', () => {
  const base = { hasSplit: false, hasSettlement: false, categoryName: 'FOOD', date: '2026-12-01' };
  assert.deepEqual(M.linkLoses(base, match()), [], 'nothing differs: nothing to say');
  assert.deepEqual(M.linkLoses({ ...base, hasSplit: true }, match()), ['split']);
  assert.deepEqual(M.linkLoses({ ...base, hasSettlement: true }, match()), ['settlement']);
  assert.deepEqual(M.linkLoses({ ...base, categoryName: 'SHOPPING' }, match()), ['category']);
  assert.deepEqual(M.linkLoses({ ...base, date: '2027-01-01' }, match({ date: '2026-12-30' })), ['month']);
  assert.deepEqual(M.linkLoses({ ...base, hasSplit: true, categoryName: 'SHOPPING', date: '2027-01-01' }, match()), ['split', 'category', 'month']);
});

check('linkLoses: a category the form or the transaction does not have is not a difference', () => {
  assert.deepEqual(M.linkLoses({ hasSplit: false, hasSettlement: false, categoryName: '', date: '2026-12-01' }, match()), []);
  assert.deepEqual(M.linkLoses({ hasSplit: false, hasSettlement: false, categoryName: 'FOOD', date: '2026-12-01' }, match({ categoryName: null })), []);
});

check('the confirm form searches, offers "ligar" and "lembrar o final", and the one-tap paths open the form on a match', () => {
  const modal = read('components/captures/CaptureConfirmModal.tsx');
  assert.match(modal, /usePossibleMatches/);
  assert.match(modal, /useLinkCapture/);
  assert.match(modal, /useRememberCardRule/);
  for (const file of ['pages/Captures.tsx', 'components/transactions/MobileCaptureBox.tsx']) {
    assert.match(read(file), /hasPossibleMatch/, `${file}: a one-tap confirm must look for a match first`);
  }
});
