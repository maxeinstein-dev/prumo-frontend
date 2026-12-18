import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// "Você" is a person of the household linked to the logged user (PersonDto.isMe). Splits never offer her, the People
// screen keeps her out of the list and the balances, and Renda names her group "Você". The field is optional: the
// server in production may not send it yet, and then nothing changes. SPLIT_MODULE points to a changed copy of
// utils/defaultSplit.ts (bite-checks). Invented names only.
const splitPath = process.env.SPLIT_MODULE || frontSrc('utils/defaultSplit.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const D: any = await import(pathToFileURL(splitPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/people.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const I: any = await import(pathToFileURL(frontSrc('utils/income.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');

const VOCE = { id: 'p-me', name: 'Rui', isActive: true, isMe: true };
const ANA = { id: 'p-ana', name: 'Ana', isActive: true, isMe: false };
const BIA = { id: 'p-bia', name: 'Bia', isActive: true, isMe: false };

console.log('\n[86] the user is never someone to split with');

check('quickSplitPerson skips "you" and offers the next active person', () => {
  assert.equal(D.quickSplitPerson([VOCE, ANA], null)?.id, ANA.id);
  assert.equal(D.quickSplitPerson([ANA, VOCE, BIA], VOCE.id)?.id, ANA.id, 'a saved last person that is "you" is ignored');
  assert.equal(D.quickSplitPerson([VOCE, ANA, BIA], BIA.id)?.id, BIA.id, 'a valid last person still wins');
});

check('quickSplitPerson: only "you" left means no person (the pills hide)', () => {
  assert.equal(D.quickSplitPerson([VOCE], null), null);
  assert.equal(D.quickSplitPerson([VOCE], VOCE.id), null);
  assert.equal(D.quickSplitPerson([VOCE, { ...ANA, isActive: false }], null), null);
});

check('without the isMe field (old server) nothing changes', () => {
  const a = { id: 'a', name: 'Ana', isActive: true };
  const b = { id: 'b', name: 'Bia', isActive: true };
  assert.equal(D.quickSplitPerson([a, b], null)?.id, 'a');
  assert.equal(D.quickSplitPerson([a, b], 'b')?.id, 'b');
  assert.deepEqual(D.withoutMe([a, b]), [a, b]);
});

check('withoutMe drops only the person who is "you"', () => {
  assert.deepEqual(D.withoutMe([VOCE, ANA, BIA]).map((p: { id: string }) => p.id), ['p-ana', 'p-bia']);
  assert.deepEqual(D.withoutMe([]), []);
});

console.log('\n[86] People screen');

check('mergePeopleRows leaves "you" out, even with a balance row', () => {
  const balances = [{ person: VOCE, balance: 0, openShares: 0 }, { person: ANA, balance: 10, openShares: 1 }];
  const rows = P.mergePeopleRows(balances, [VOCE, ANA, BIA], false);
  assert.deepEqual(rows.map((r: { person: { id: string } }) => r.person.id), ['p-ana', 'p-bia']);
});

check('myPerson finds the person who is "you" (undefined without the field)', () => {
  assert.equal(P.myPerson([ANA, VOCE])?.id, VOCE.id);
  assert.equal(P.myPerson([ANA, BIA]), undefined);
  assert.equal(P.myPerson([{ id: 'x', name: 'X', isActive: true }]), undefined);
});

console.log('\n[86] messages');

// P49 ticket 07: the server's refusals reach the screens as the ApiError of utils/apiError.ts (the text of the code)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const AE: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);

check('PERSON_IS_SELF has a readable message; other errors keep theirs', () => {
  const self = AE.toApiError(400, { success: false, error: { code: 'PERSON_IS_SELF', message: 'This person is you' } });
  assert.equal(P.shareFailureMessage(self, 'x'), 'Você não pode dividir um gasto com você mesmo.');
  assert.equal(P.shareFailureMessage(new Error('Algo deu errado'), 'x'), 'Algo deu errado');
  assert.equal(P.shareFailureMessage({}, 'padrão'), 'padrão');
  assert.equal(P.shareFailureMessage(null, 'padrão'), 'padrão');
});

check('linking "you" to a person of another user (PERSON_ALREADY_LINKED) reads in Portuguese; another 409 does not', () => {
  const conflict = AE.toApiError(409, { success: false, error: { code: 'PERSON_ALREADY_LINKED', message: 'This person is linked to another user' } });
  assert.equal(P.personMeFailureMessage(conflict), 'Esta pessoa já está vinculada a outro usuário.');
  const other = AE.toApiError(409, { success: false, error: { code: 'PERSON_NAME_TAKEN_MEANWHILE', message: 'That name or alias is already used by another person' } });
  assert.doesNotMatch(P.personMeFailureMessage(other), /outro usuário/);
  assert.equal(P.personMeFailureMessage(new Error('Falhou')), 'Falhou');
  assert.match(P.personMeFailureMessage(undefined), /Não foi possível/);
});

console.log('\n[86] Renda');

check('the group of "you" is labelled "Você"; others keep the name', () => {
  assert.equal(I.employmentGroupLabel({ personId: 'p-me', person: VOCE, employments: [] }, 'Sem dono'), 'Você');
  assert.equal(I.employmentGroupLabel({ personId: 'p-ana', person: ANA, employments: [] }, 'Sem dono'), 'Ana');
  assert.equal(I.employmentGroupLabel({ personId: null, person: null, employments: [] }, 'Sem dono'), 'Sem dono');
  assert.equal(I.employmentGroupLabel({ personId: 'a', person: { id: 'a', name: 'Ana', userId: null, isActive: true }, employments: [] }, 'Sem dono'), 'Ana');
});

console.log('\n[86] wiring: every split surface uses the filter and the message');

check('the split surfaces filter "you" and show the PERSON_IS_SELF message', () => {
  for (const file of ['components/people/QuickSplitPills.tsx', 'components/people/DivideTransactionDialog.tsx', 'components/transactions/DefaultSplitField.tsx', 'components/people/OrganizeSharesDialog.tsx']) {
    assert.match(read(file), /withoutMe\(/, `${file} filters "you"`);
  }
  for (const file of ['components/people/DivideTransactionDialog.tsx', 'components/people/SettlementDialog.tsx', 'components/captures/CaptureConfirmModal.tsx', 'pages/RecurringTransactions.tsx']) {
    assert.match(read(file), /shareFailureMessage\(/, `${file} tells PERSON_IS_SELF`);
  }
  // the "+" tells why the split of the purchase just posted was refused (PERSON_IS_SELF included), P49 ticket 07
  for (const file of ['components/mobile/AddTransactionSheet.tsx', 'components/TransactionModal.tsx']) {
    assert.match(read(file), /splitAfterLaunchMessage\(/, `${file} tells why the split was refused`);
  }
  assert.match(read('pages/People.tsx'), /pplPageNotMe/); // "Não sou eu", em utils/peopleTexts.ts
  assert.match(read('components/people/PersonDetail.tsx'), /pplDetThisIsMe/); // "Este sou eu"
  assert.match(read('pages/Income.tsx'), /employmentGroupLabel\(/);
});
