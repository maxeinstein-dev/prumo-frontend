import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Inglês, fase 4: o valor digitado segue o idioma (decisão do usuário, 08/12/2026). Em português 1.000,50; em inglês
// 1,000.50. Uma função central lê os dois; os leitores de valor das telas passam por ela em vez de cada um assumir o
// formato brasileiro (em inglês, "1,000.50" era recusado ou lido como 1).

console.log('\n[idioma] valor digitado no formato do idioma');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
const p = (text: string, locale: string) => L.parseDecimalInput(text, locale);

check('português: vírgula decimal, ponto de milhar (como sempre foi)', () => {
  assert.equal(p('1.000,50', 'pt-BR'), 1000.5);
  assert.equal(p('1000,5', 'pt-BR'), 1000.5);
  assert.equal(p('13,7', 'pt-BR'), 13.7);
  assert.equal(p('1.000', 'pt-BR'), 1000);
  assert.equal(p('1.234.567', 'pt-BR'), 1234567);
  assert.equal(p('1000', 'pt-BR'), 1000);
  assert.equal(p('R$ 1.234,56', 'pt-BR'), 1234.56);
  assert.equal(p('-10,00', 'pt-BR'), -10);
});

check('inglês: ponto decimal, vírgula de milhar', () => {
  assert.equal(p('1,000.50', 'en-US'), 1000.5);
  assert.equal(p('1000.5', 'en-US'), 1000.5);
  assert.equal(p('13.7', 'en-US'), 13.7);
  assert.equal(p('1,000', 'en-US'), 1000);
  assert.equal(p('1,234,567', 'en-US'), 1234567);
  assert.equal(p('R$1,234.56', 'en-US'), 1234.56);
  assert.equal(p('-10.00', 'en-US'), -10);
});

check('inglês aceita o hábito brasileiro quando não há ambiguidade', () => {
  assert.equal(p('13,7', 'en-US'), 13.7); // vírgula sem grupo de três dígitos: decimal
  assert.equal(p('1.000,50', 'en-US'), 1000.5); // os dois separadores na ordem do português
});

check('vazio ou inválido não vira número', () => {
  for (const locale of ['pt-BR', 'en-US']) {
    assert.equal(p('', locale), null);
    assert.equal(p('   ', locale), null);
    assert.equal(p('abc', locale), null);
    assert.equal(p('1,2,3.4.5', locale), null);
  }
});

check('sem idioma informado, segue o idioma em vigor', () => {
  L.setActiveLocale('en-US');
  assert.equal(L.parseDecimalInput('1,000.50'), 1000.5);
  L.setActiveLocale('pt-BR');
  assert.equal(L.parseDecimalInput('1.000,50'), 1000.5);
});

// Os leitores de valor das telas: em inglês leem '1,000.50'; em português seguem como sempre (os testes de cada tela
// cobrem o português). Cada caso volta o idioma para pt-BR no fim, mesmo se falhar.
const inEnglish = (fn: () => void) => {
  L.setActiveLocale('en-US');
  try {
    fn();
  } finally {
    L.setActiveLocale('pt-BR');
  }
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (path: string): Promise<any> => import(pathToFileURL(frontSrc(path)).href);
const capture = await load('utils/captureInvestment.ts');
const defaultSplit = await load('utils/defaultSplit.ts');
const earlyDiscount = await load('utils/earlyDiscount.ts');
const incomeForms = await load('utils/incomeForms.ts');
const investments = await load('utils/investments.ts');
const monthClose = await load('utils/monthClose.ts');
const people = await load('utils/people.ts');
const portfolio = await load('utils/portfolio.ts');
const purchase = await load('utils/purchaseSimulation.ts');
const spending = await load('utils/spendingScreen.ts');
const savings = await load('utils/openFinanceSavings.ts');

check('leitores em inglês: captura de investimento e posição de investimento', () =>
  inEnglish(() => {
    assert.equal(capture.parseMoneyAmount('1,000.50'), 1000.5);
    assert.equal(capture.parseMoneyAmount('7.77'), 7.77);
    assert.equal(capture.parseDecimal('0.123456', 6), 0.123456); // quantidade segue o idioma
    assert.equal(capture.parseDecimal('7.777', 2), null);
    assert.equal(investments.parseDecimal('1,000.50', 2), 1000.5);
    assert.equal(investments.parseDecimal('1,000.555', 2), null);
  }));

check('leitores em inglês: receita, desconto à vista, fechamento do mês e economias', () =>
  inEnglish(() => {
    assert.equal(incomeForms.parseMoneyText('1,000.50'), 1000.5);
    assert.equal(incomeForms.parseMoneyText('1,000.555'), null);
    assert.equal(earlyDiscount.parseDiscountValue('1,000.50', 'FIXED'), 1000.5);
    assert.equal(earlyDiscount.parseDiscountValue('40.5'), 40.5);
    assert.equal(monthClose.parseInformedBalance('1,000.50'), 1000.5);
    assert.equal(monthClose.parseInformedBalance('-1,000.50'), -1000.5);
    const row = { name: 'Conta', balance: '1,000.50', aliases: '', inPrumo: true, asOf: '2026-01-01' };
    assert.equal(savings.savingsError([row]), null);
    assert.notEqual(savings.savingsError([{ ...row, balance: '1,000.555' }]), null);
  }));

check('leitores em inglês: pessoas (valor em centavos e percentual) e divisão padrão', () =>
  inEnglish(() => {
    assert.equal(people.parseMoneyToCents('1,000.50'), 100050);
    assert.equal(people.parseMoneyToCents('R$ 1,000.50'), 100050);
    assert.equal(people.parseMoneyToCents('-5.00'), null);
    assert.equal(people.parsePercentToHundredths('33.33%'), 3333);
    assert.equal(people.parsePercentToHundredths('100.5'), null);
    const draft = { personId: 'p1', percent: '33.5', editable: true };
    assert.deepEqual(defaultSplit.defaultSharesToSend(draft, null, true), { ok: true, value: [{ personId: 'p1', percent: 33.5 }] });
  }));

check('leitores em inglês: carteira (aporte, limite e plano) e simulador de compra e teto de gasto', () =>
  inEnglish(() => {
    assert.equal(portfolio.amountCents('1,000.50'), 100050);
    assert.equal(portfolio.amountCents('1.5'), 150);
    assert.equal(portfolio.amountCents('1,5'), null);
    assert.equal(portfolio.parseLimit('1,000,000'), 1000000);
    assert.equal(portfolio.parseLimit('-2.5'), -2.5);
    assert.equal(portfolio.planTotal({ TREASURY: '20.5', FIXED_INCOME: '35', REAL_ESTATE_FUND: '25', STOCK: '19.5' }), '100%');
    assert.equal(purchase.parseAmountText('1,000.50'), 1000.5);
    assert.equal(purchase.parseAmountText('1,000.555'), null);
    assert.equal(spending.parseDecimal('1,000.50', true), 1000.5);
    assert.equal(spending.parseDecimal('13.7'), 13.7);
  }));

check('dinheiro: um separador e três dígitos é sempre milhar, nos dois idiomas', () => {
  const M = L.parseMoneyInput;
  for (const locale of ['pt-BR', 'en-US']) {
    L.setActiveLocale(locale);
    try {
      assert.equal(M('1.000'), 1000, `${locale} 1.000`);
      assert.equal(M('1,000'), 1000, `${locale} 1,000`);
      assert.equal(M('1,500'), 1500, `${locale} 1,500`);
      assert.equal(M('1.500'), 1500, `${locale} 1.500`);
      assert.equal(M('13,70'), 13.7, `${locale} 13,70`);
      assert.equal(M('13.70'), 13.7, `${locale} 13.70`);
      assert.equal(M('13,7'), 13.7, `${locale} 13,7`);
      assert.equal(M('1.234.567'), 1234567);
      assert.equal(M('1.234,56'), 1234.56);
      assert.equal(M('1,234.56'), 1234.56);
      assert.equal(M('12,5000'), null);
      assert.equal(M('-5'), null);
      assert.equal(M('R$ 1.000'), null);
      assert.equal(M('R$ 1.000', { currency: true }), 1000);
      assert.equal(M('-1,000', { negative: true }), -1000);
    } finally {
      L.setActiveLocale('pt-BR');
    }
  }
  // percentual e quantidade não mudam: '1.000' é 1 em inglês, '1,500' é 1,5 em português
  assert.equal(L.parseDecimalInput('1,500', 'pt-BR'), 1.5);
  assert.equal(L.parseDecimalInput('1.000', 'en-US'), 1);
});

check('leitores de dinheiro: milhar com três dígitos nos dois idiomas', () => {
  inEnglish(() => {
    assert.equal(incomeForms.parseMoneyText('1.000'), 1000);
    assert.equal(capture.parseMoneyAmount('1.000'), 1000);
    assert.equal(people.parseMoneyToCents('1.000'), 100000);
    assert.equal(purchase.parseAmountText('1.500'), 1500);
    assert.equal(monthClose.parseInformedBalance('1.000'), 1000);
    assert.equal(portfolio.amountCents('1.000'), 100000);
    assert.equal(earlyDiscount.parseDiscountValue('1.000', 'FIXED'), 1000);
    assert.equal(earlyDiscount.parseDiscountValue('1.000'), null); // percentual: ponto decimal, 3 casas passam do limite
    assert.equal(spending.parseDecimal('1.000', true), 1000);
    assert.equal(L.parseAmountOrZero('1.000'), 1000);
  });
  assert.equal(incomeForms.parseMoneyText('1,500'), 1500);
  assert.equal(capture.parseMoneyAmount('12,500'), 12500);
  assert.equal(people.parseMoneyToCents('1,500'), 150000);
  assert.equal(purchase.parseAmountText('1,500'), 1500);
  assert.equal(portfolio.amountCents('1,500'), 150000);
  assert.equal(L.parseAmountOrZero('1,500'), 1500);
  assert.equal(L.normalizeDecimalText('1,500', 'pt-BR', true), '1500');
  assert.equal(L.normalizeDecimalText('1,500', 'pt-BR'), '1.500');
});

check('português continua igual nos leitores', () => {
  assert.equal(capture.parseDecimal('1.234,50', 2), 1234.5);
  assert.equal(capture.parseDecimal('12,500', 2), null); // quantidade: três decimais passam do limite
  assert.equal(incomeForms.parseMoneyText('1.234,56'), 1234.56);
  assert.equal(incomeForms.parseMoneyText('.5'), null);
  assert.equal(people.parseMoneyToCents('1.234'), 123400);
  assert.equal(people.parsePercentToHundredths('33,33%'), 3333);
  assert.equal(portfolio.amountCents('1.000,50'), 100050);
  assert.equal(portfolio.amountCents('1.5'), null);
  assert.equal(portfolio.parseLimit('1.000.000.000'), 1000000000);
  assert.equal(purchase.parseAmountText('R$ 100'), 100);
  assert.equal(monthClose.parseInformedBalance('1.000'), 1000);
});

check('leitores soltos em inglês: divisão de transação e busca por valor no Extrato', () => {
  inEnglish(() => {
    assert.equal(L.parseAmountOrZero('R$ 1,000.50'), 1000.5);
    assert.equal(L.parseAmountOrZero('abc'), 0);
    assert.equal(L.normalizeDecimalText('1,000.50'), '1000.50');
    assert.equal(L.normalizeDecimalText('12.'), '12.');
  });
  assert.equal(L.parseAmountOrZero('13,7'), 13.7);
  assert.equal(L.normalizeDecimalText('12,'), '12.');
  assert.equal(L.normalizeDecimalText('13,70'), '13.70');
});

// O texto mostrado segue o idioma também: na prévia em inglês, Pessoas dizia "Julia owes you R$ 85,40".
check('texto de dinheiro e de número mostrado: R$ 9.876,54 em português, R$9,876.54 em inglês', () => {
  assert.equal(L.moneyPlain(987654, 'pt-BR'), 'R$ 9.876,54');
  assert.equal(L.moneyPlain(-987654, 'pt-BR'), '-R$ 9.876,54');
  assert.equal(L.moneyPlain(987654, 'en-US'), 'R$9,876.54');
  assert.equal(L.moneyPlain(5, 'en-US'), 'R$0.05');
  assert.equal(L.decimalText(33.5, 'pt-BR'), '33,5');
  assert.equal(L.decimalText(33.5, 'en-US'), '33.5');
  assert.equal(L.decimalText(40, 'en-US'), '40');
});

check('Pessoas e divisão padrão mostram o valor no idioma', () =>
  inEnglish(() => {
    assert.equal(people.moneyText(8540), 'R$85.40');
    assert.equal(
      defaultSplit.defaultSplitSummary([
        { personId: 'a', personName: 'Ana', percent: 33.5, amount: null },
        { personId: 'b', personName: 'Bia', percent: null, amount: 1234.5 },
      ]),
      'Ana 33.5%, Bia R$1,234.50',
    );
  }));

check('números mostrados em frases seguem o idioma: teto em %, indexador, dias, tamanho de arquivo', () =>
  inEnglish(() => {
    const money = (cents: number) => L.moneyPlain(cents);
    assert.equal(spending.ceilingPreview({ form: 'share', text: '33.5' }, 4000, money), '33.5% of R$4,000.00 = R$1,340.00');
    assert.equal(investments.indexerText('CDI', 105), '105% of CDI');
    assert.equal(investments.indexerText('IPCA', 6.5), 'IPCA + 6.5% p.a.');
    assert.equal(investments.indexerText('PREFIXED', 11.5), 'Fixed rate 11.5% p.a.');
    assert.equal(investments.indexerText('SELIC', 100), '100% of Selic');
  }));

check('português continua igual nos números mostrados', () => {
  const money = (cents: number) => L.moneyPlain(cents);
  assert.equal(spending.ceilingPreview({ form: 'share', text: '33,5' }, 4000, money), '33,5% de R$ 4.000,00 = R$ 1.340,00');
  assert.equal(investments.indexerText('IPCA', 6.5), 'IPCA + 6,5% a.a.');
  assert.equal(investments.indexerText('PREFIXED', 11.5), 'Prefixado 11,5% a.a.');
});

check('português continua igual nas frases de Pessoas', () => {
  assert.equal(people.moneyText(123456), 'R$ 1.234,56');
});

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const q = join(dir, name);
    return statSync(q).isDirectory() ? walk(q) : [q];
  });

check('guarda: ninguém troca vírgula por ponto à mão para ler valor (passa por parseDecimalInput)', () => {
  // O jeito brasileiro escrito à mão: tirar os pontos e trocar a vírgula por ponto.
  const handmade = /\.replace\(\/\\\.\/g,\s*''\)\.replace\(\s*['"],['"]\s*,\s*['"]\.['"]\s*\)|\.replace\(\s*['"],['"]\s*,\s*['"]\.['"]\s*\)/;
  const hits: string[] = [];
  for (const file of walk(frontSrc(''))) {
    const r = file.split(String.fromCharCode(92)).join('/').split('/src/').pop() as string;
    if (!/\.(ts|tsx)$/.test(r) || r === 'utils/locale.ts' || r.startsWith('demo/')) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (handmade.test(line)) hits.push(`${r}:${i + 1}`);
    });
  }
  assert.deepEqual(hits, [], 'leitura de valor à mão no formato brasileiro');
});
