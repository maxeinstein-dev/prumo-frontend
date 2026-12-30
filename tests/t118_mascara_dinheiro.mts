import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Máscara de dinheiro (decisão de 09/12/2026): todo campo de dinheiro é a máscara do caixa eletrônico (os dígitos
// enchem os centavos da direita: 100050 é 1.000,50), e a máscara escreve no formato do idioma: R$ 1.000,50 em
// português, 1,000.50 em inglês. Assim não há separador ambíguo para digitar, em nenhum dos dois idiomas.

console.log('\n[idioma] máscara de dinheiro');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(frontSrc('utils/moneyField.ts')).href);
const inEnglish = (fn: () => void) => {
  L.setActiveLocale('en-US');
  try {
    fn();
  } finally {
    L.setActiveLocale('pt-BR');
  }
};

check('a máscara escreve no formato do idioma: 1.000,50 em português, 1,000.50 em inglês', () => {
  assert.equal(M.maskMoneyText('100050'), '1.000,50');
  assert.equal(M.maskMoneyText('5'), '0,05');
  inEnglish(() => {
    assert.equal(M.maskMoneyText('100050'), '1,000.50');
    assert.equal(M.maskMoneyText('5'), '0.05');
    assert.equal(M.maskMoneyText('98765432101'), '987,654,321.01');
  });
});

check('o que a máscara escreve volta ao mesmo valor pela leitura de dinheiro, nos dois idiomas', () => {
  for (const digits of ['5', '1234', '100050', '98765432101']) {
    assert.equal(L.parseMoneyInput(M.maskMoneyText(digits)), Number(digits) / 100, `pt ${digits}`);
    inEnglish(() => assert.equal(L.parseMoneyInput(M.maskMoneyText(digits)), Number(digits) / 100, `en ${digits}`));
  }
});

check('colar um valor lê o formato do idioma e devolve a máscara do idioma', () => {
  assert.equal(M.maskPastedMoney('1.234,56'), '1.234,56');
  inEnglish(() => {
    assert.equal(M.maskPastedMoney('1,234.56'), '1,234.56');
    assert.equal(M.maskPastedMoney('R$ 50'), '50.00');
  });
});

check('um valor guardado vira o texto da máscara (para abrir um formulário de edição)', () => {
  assert.equal(M.moneyFieldText(123456), '1.234,56');
  assert.equal(M.moneyFieldText(0), '');
  inEnglish(() => assert.equal(M.moneyFieldText(123456), '1,234.56'));
});

// The prefills that open an edit form with a stored amount write the mask text of the language (the fields are masks now).
const people: any = await import(pathToFileURL(frontSrc('utils/people.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
const portfolio: any = await import(pathToFileURL(frontSrc('utils/portfolio.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
const early: any = await import(pathToFileURL(frontSrc('utils/earlyDiscount.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
const incomeForms: any = await import(pathToFileURL(frontSrc('utils/incomeForms.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
const adjust: any = await import(pathToFileURL(frontSrc('utils/adjustBalance.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any

check('os formulários de edição abrem com a máscara do idioma (formatCentsInput, aporte, desconto, renda, ajuste de saldo)', () => {
  assert.equal(people.formatCentsInput(125050), '1.250,50');
  assert.equal(portfolio.amountInput(100050), '1.000,50');
  assert.equal(incomeForms.formatMoneyText(3000), '3.000,00');
  assert.equal(early.draftFromRecurrence({ earlyDiscountDay: 8, earlyDiscountType: 'FIXED', earlyDiscountValue: 1234.5 }).value, '1.234,50');
  assert.equal(adjust.maskMoneyInput('-100050').display, '-R$ 1.000,50');
  inEnglish(() => {
    assert.equal(people.formatCentsInput(125050), '1,250.50');
    assert.equal(people.formatCentsInput(0), '0.00');
    assert.equal(portfolio.amountInput(100050), '1,000.50');
    assert.equal(incomeForms.formatMoneyText(3000), '3,000.00');
    assert.equal(early.draftFromRecurrence({ earlyDiscountDay: 8, earlyDiscountType: 'FIXED', earlyDiscountValue: 1234.5 }).value, '1,234.50');
    assert.equal(early.draftFromRecurrence({ earlyDiscountDay: 8, earlyDiscountType: 'PERCENT', earlyDiscountValue: 13.7 }).value, '13.7');
    assert.equal(adjust.maskMoneyInput('-100050').display, '-R$ 1,000.50');
  });
});

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const rel = (file: string) => file.split(String.fromCharCode(92)).join('/').split('/src/').pop() as string;

/**
 * Fields with a decimal keyboard that are NOT money (a percentage, a quantity of shares, a rate): they keep free text
 * read by parseTypedNumber in the language. Every other decimal field is money and must be the MoneyInput mask.
 * file -> why.
 */
export const DECIMAL_NOT_MONEY: Record<string, string> = {
  // Files that hold ONLY non-money decimal fields.
  'components/investments/AllocationPlanDialog.tsx': 'percentual de cada tipo no plano de alocação (campo de percentual)',
  'components/investments/FixedIncomeCompareDialog.tsx': 'taxa % do título (o valor aplicado do mesmo diálogo já é a máscara)',
  'components/investments/RatingQuestionsDialog.tsx': 'limite de uma regra de indicador (número livre, não é dinheiro)',
  'components/transactions/DefaultSplitField.tsx': 'percentual da divisão padrão (campo de percentual)',
  // Files that hold a money field that must stay free, or other decimal fields next to money fields turned into the mask.
  'components/investments/InvestmentDialogs.tsx': 'taxa %, quantidade de cotas e preço unitário: o preço aceita até 6 casas decimais (parseDecimal) e a máscara só tem 2',
  'components/openFinance/OpenFinanceSavingsSection.tsx': 'saldo aproximado da poupança aceita valor negativo (a máscara não tem sinal)',
  'pages/MonthClose.tsx': 'saldo informado no fechamento do mês aceita valor negativo (a máscara não tem sinal)',
  'components/captures/InvestmentCaptureDialog.tsx': 'quantidade de cotas (o valor do aporte do mesmo diálogo já é a máscara)',
  'components/cashflow/PurchaseSimulator.tsx': 'percentual da minha parte (o valor da compra do mesmo simulador já é a máscara)',
  'components/people/DivideTransactionDialog.tsx': 'percentual de cada pessoa (o valor exato da mesma linha já é a máscara)',
  'components/people/OrganizeSharesDialog.tsx': 'percentual da linha (os valores em reais do mesmo assistente já são a máscara)',
  'components/spending/CeilingDialog.tsx': 'teto como percentual da renda-base (o teto fixo em reais do mesmo diálogo já é a máscara)',
  'components/transactions/EarlyDiscountField.tsx': 'desconto em percentual (o desconto fixo em reais do mesmo campo já é a máscara)',
  'components/investments/AssetAnalysis.tsx': 'pontos de risco e crescimento da conta de Gordon (percentuais, não é dinheiro)',
  'components/goals/RetirementGoal.tsx': 'juro real ao ano da aposentadoria (a renda e a simulação do mesmo arquivo já são a máscara)',
};

check('guarda: campo de dinheiro é a máscara (MoneyInput); teclado decimal livre só para percentual e quantidade', () => {
  const hits: string[] = [];
  for (const file of walk(frontSrc(''))) {
    const r = rel(file);
    if (!r.endsWith('.tsx') || r === 'components/MoneyInput.tsx' || r.startsWith('demo/') || r in DECIMAL_NOT_MONEY) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (/inputMode=["{']*decimal/.test(line)) hits.push(`${r}:${i + 1}`);
    });
  }
  assert.deepEqual(hits.slice(0, 40), [], `${hits.length} campos com teclado decimal livre fora da máscara`);
  for (const [r, why] of Object.entries(DECIMAL_NOT_MONEY)) {
    assert.ok(statSync(frontSrc(r)).isFile(), r);
    assert.ok(why.trim().length > 15, `${r}: motivo curto demais`);
  }
});

// O real tem locale pt-BR no CurrencyContext; formatar a máscara por ele escrevia R$ 1.000,50 também em inglês (o hook
// das telas de conta, orçamento e captura, e a folha rápida). O formato vem do idioma (appLocale), a moeda continua BRL.
check('guarda: máscara e valor digitado formatam pelo idioma, não pelo locale da moeda', () => {
  const hits: string[] = [];
  for (const file of walk(frontSrc(''))) {
    const r = rel(file);
    if (!/\.(ts|tsx)$/.test(r) || r.startsWith('demo/') || r === 'context/CurrencyContext.tsx') continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (/(currencyInfo|currency)\.locale\b/.test(line)) hits.push(`${r}:${i + 1}`);
    });
  }
  assert.deepEqual(hits, []);
});
