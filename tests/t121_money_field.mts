import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P33 L3: the shared money field (utils/moneyField.ts). Its mask fills from the right like a bank terminal, and the field
// selects everything on focus, so typing over "1.214,80" replaces it instead of landing in the middle.
// MONEY_FIELD_MODULE points at a mutated copy for the bite-checks.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const M: Any = await import(pathToFileURL(process.env.MONEY_FIELD_MODULE || frontSrc('utils/moneyField.ts')).href);

console.log('\n[MF] campo de dinheiro');

check('MF-a: the mask fills from the right in cents ("50000" is 500,00) and groups the thousands', () => {
  assert.equal(M.maskMoneyText('50000'), '500,00');
  assert.equal(M.maskMoneyText('5'), '0,05');
  assert.equal(M.maskMoneyText('121480'), '1.214,80');
  assert.equal(M.maskMoneyText('123456789'), '1.234.567,89');
});

check('MF-b: its own output parses back to the same text, and the symbol or spaces around it are ignored', () => {
  assert.equal(M.maskMoneyText('1.214,80'), '1.214,80');
  assert.equal(M.maskMoneyText('R$ 1.214,80'), '1.214,80');
  assert.equal(M.maskMoneyText('R$ 1.214,80'), '1.214,80');
});

check('MF-c: no digit, or only zeros, is an empty field (so the placeholder shows and backspace can clear it)', () => {
  assert.equal(M.maskMoneyText(''), '');
  assert.equal(M.maskMoneyText('abc'), '');
  assert.equal(M.maskMoneyText('0'), '');
  assert.equal(M.maskMoneyText('0,00'), '');
  assert.equal(M.maskMoneyText('0,0'), '', 'backspace on "0,05"');
  assert.equal(M.maskMoneyText('0,005'), '0,05', 'a digit after the leading zeros keeps them out');
});

check('MF-d: backspace removes the last digit, shifting the rest to the right', () => {
  assert.equal(M.maskMoneyText('1.214,8'), '121,48');
  assert.equal(M.maskMoneyText('1,0'), '0,10');
});

check('MF-e: more than 11 digits are cut, so the integer part never passes the 9 digits every screen parses', () => {
  assert.equal(M.maskMoneyText('1234567890123'), '123.456.789,01');
});

check('MF-f: what the mask shows is what each screen already parses: dots dropped, comma as the decimal', () => {
  const toNumber = (text: string) => Number(text.replace(/\./g, '').replace(',', '.'));
  assert.equal(toNumber(M.maskMoneyText('121480')), 1214.8);
  assert.equal(toNumber(M.maskMoneyText('50000')), 500);
  assert.equal(toNumber(M.maskMoneyText('99999999999')), 999999999.99);
});

// What a keystroke does in a browser: the typed text replaces the selected range of the field.
const typeOver = (text: string, start: number, end: number, typed: string) => text.slice(0, start) + typed + text.slice(end);

check('MF-g: a digit typed after the old text is the concatenation bug (120,00 + 5 is 1.200,05); typed over a full selection it replaces', () => {
  assert.equal(M.maskMoneyText(typeOver('120,00', 6, 6, '5')), '1.200,05');
  assert.equal(M.maskMoneyText(typeOver('120,00', 0, 6, '5')), '0,05');
  let text = M.maskMoneyText(typeOver('1.214,80', 0, 8, '5'));
  for (const key of ['0', '0', '0', '0']) text = M.maskMoneyText(typeOver(text, text.length, text.length, key));
  assert.equal(text, '500,00');
});

check('MF-h: a pasted text is read as money with the parser the screens already used, not as keystrokes', () => {
  assert.equal(M.maskPastedMoney('1.214'), '1.214,00', 'dot thousands, an integer');
  assert.equal(M.maskPastedMoney('1.214,80'), '1.214,80');
  assert.equal(M.maskPastedMoney('1214,8'), '1.214,80', 'one decimal digit');
  assert.equal(M.maskPastedMoney('R$ 50'), '50,00', 'symbol and space');
  assert.equal(M.maskPastedMoney('1214.8'), '1.214,80', 'dot decimal');
  assert.equal(M.maskPastedMoney('50'), '50,00');
  assert.equal(M.maskPastedMoney('0,00'), '');
  assert.equal(M.maskPastedMoney('abc'), '');
});
