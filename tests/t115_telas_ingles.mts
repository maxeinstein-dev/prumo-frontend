import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// Inglês, fase 3: as telas principais por completo (Início, Extrato, Cartões, Fluxo, Economias, Metas, Ajustes e a
// casca). Duas guardas:
// - toda chave de texto de um *Texts.ts (o português que fica no código como reserva) tem versão em inglês;
// - os arquivos dessas telas não escrevem texto em português direto no código: o texto vem de um *Texts.ts ou de `t`.
// A segunda é uma heurística (texto com acento); textos sem acento são conferidos na tela.

console.log('\n[idioma] telas principais em inglês');

const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8')) as Record<string, unknown>;

await checkAsync('toda chave dos *Texts.ts tem inglês (sem texto vazio)', async () => {
  const files = readdirSync(frontSrc('utils')).filter((f) => f.endsWith('Texts.ts'));
  const missing: string[] = [];
  for (const file of files) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mod: any = await import(pathToFileURL(frontSrc(`utils/${file}`)).href);
    const tables = Object.entries(mod).filter(([name, v]) => /_TEXTS_PT$/.test(name) && v && typeof v === 'object');
    for (const [, table] of tables) {
      for (const key of Object.keys(table as object)) {
        if (typeof en[key] !== 'string' || (en[key] as string).trim() === '') missing.push(`${file}:${key}`);
      }
    }
  }
  assert.deepEqual(missing.slice(0, 40), [], `${missing.length} chaves sem inglês`);
});

/** The screens of phase 3. Their texts live in a *Texts.ts or in the translations, never written in Portuguese here. */
export const PHASE3_FILES = [
  'components/credit-cards/MobileCreditCards.tsx', 'components/credit-cards/PayInvoiceDialog.tsx', 'components/credit-cards/CreditCardModalHeader.tsx',
  'components/credit-cards/CreditCardFormFields.tsx', 'components/credit-cards/CardBankCheck.tsx', 'pages/CreditCards.tsx', 'utils/cardsMobile.ts', 'utils/invoicePayment.ts',
  'utils/homeMobile.ts', 'components/home/MobileHome.tsx', 'components/home/MobileCreditShare.tsx', 'utils/savingsScreen.ts', 'pages/Savings.tsx', 'pages/SavingsGoals.tsx',
  'utils/settingsMap.ts', 'pages/Settings.tsx', 'components/mobile/MobileShell.tsx', 'components/mobile/MonthSelector.tsx', 'utils/mobileShell.ts', 'utils/desktopShell.ts',
  'components/DesktopNav.tsx', 'components/CommandMenu.tsx', 'components/Layout.tsx', 'utils/networkMessages.ts',
  'components/cashflow/PurchaseSimulator.tsx', 'components/mobile/AddTransactionSheet.tsx', 'components/transactions/MobileExtrato.tsx',
  'components/transactions/MobileCaptureBox.tsx', 'components/transactions/ReferenceMonthField.tsx', 'components/transactions/RecurringAliasesField.tsx',
  'components/transactions/ForecastStrategyField.tsx', 'components/transactions/DefaultSplitField.tsx', 'components/transactions/TransactionItem.tsx',
  'components/transactions/RefundField.tsx', 'components/transactions/MobileRowActions.tsx', 'components/transactions/DueToConfirmPanel.tsx',
  'pages/Transactions.tsx', 'utils/extratoMobile.ts',
];

check('guarda: as telas principais não escrevem texto em português direto no código', () => {
  const accent = /[áàâãéêíóôõúçÁÉÍÓÚÃÕÇ]/;
  const literal = /'[^'\n]*'|"[^"\n]*"|`[^`]*`|>[^<>{}\n]+</g;
  const hits: string[] = [];
  for (const rel of PHASE3_FILES) {
    readFileSync(frontSrc(rel), 'utf8').split('\n').forEach((line, i) => {
      const s = line.trim();
      if (s.startsWith('//') || s.startsWith('*') || s.startsWith('/*') || s.startsWith('import')) return;
      for (const m of line.matchAll(literal)) if (accent.test(m[0])) hits.push(`${rel}:${i + 1}: ${m[0].slice(0, 60)}`);
    });
  }
  assert.deepEqual(hits.slice(0, 40), [], `${hits.length} textos em português no código`);
});

check('Extrato: a conversão das transações não esconde o `t` das traduções (a categoria saía em português no inglês)', () => {
  const src = readFileSync(frontSrc('pages/Transactions.tsx'), 'utf8');
  const shadow = /\.(map|forEach|filter|flatMap)\(\s*\(?\s*t\s*(:\s*[^,)]+)?\)?\s*=>/;
  assert.doesNotMatch(src, shadow, 'um callback chama o parâmetro de t e o dicionário de traduções some lá dentro');
});

check('Fluxo: o botão do simulador vem das traduções (sem acento, a guarda heurística não o pegava)', () => {
  const src = readFileSync(frontSrc('components/cashflow/SpendableCard.tsx'), 'utf8');
  assert.ok(!/>\s*Simular compra\s*</.test(src), 'botão "Simular compra" escrito no código');
  assert.match(src, /statementSimTitle/);
});

// O tsc achou (09/12/2026): depois de renomear o parâmetro do map para raw, o Extrato ainda lia competenceMonth, isSplit
// e splits de t, que é o dicionário de traduções: o mês de referência e a divisão nunca apareciam. Em Contas, o
// parâmetro do map se chama t e o nome da categoria era procurado na própria transação.
check('Extrato: mês de referência e divisão vêm da transação, não do dicionário de traduções', () => {
  const src = readFileSync(frontSrc('pages/Transactions.tsx'), 'utf8');
  assert.doesNotMatch(src, /\(t as [^)]*\)\.(competenceMonth|isSplit|splits)/);
});

check('Contas: o nome da categoria é traduzido pelas traduções, não pela transação do map', () => {
  const src = readFileSync(frontSrc('pages/Accounts.tsx'), 'utf8');
  assert.doesNotMatch(src, /getCategoryDisplayName\([^)]*\bt as Record<string, string>/);
});
