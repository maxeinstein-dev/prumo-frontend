// usage: node build.mjs <variant> <srcRoot>   (srcRoot = absolute path of a `src` dir: the repo's or a mutated copy)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// FRONTEND_DIR overrides the default sibling checkout (e.g. a git worktree).
const FRONT = process.env.FRONTEND_DIR ? path.resolve(process.env.FRONTEND_DIR) : path.resolve(here, '../..');
const req = createRequire(path.join(FRONT, 'package.json'));
const esbuild = req('esbuild');

const [variant, srcRootArg] = process.argv.slice(2);
if (!variant || !srcRootArg) throw new Error('usage: node build.mjs <variant> <srcRoot>');
const srcRoot = path.resolve(srcRootArg);
const posix = (p) => p.split(path.sep).join('/');

const STUBS = {
  'hooks/api/useAccounts': 'useAccounts.ts',
  'hooks/api/useCaptures': 'useCaptures.ts',
  'hooks/api/useCategories': 'useCategories.ts',
  'hooks/api/useTransactions': 'useTransactions.ts',
  'hooks/api/useBudgets': 'useBudgets.ts',
  'hooks/api/useRecurringTransactions': 'useRecurringTransactions.ts',
  'hooks/api/useSavingsGoals': 'useSavingsGoals.ts',
  'hooks/useDefaultHousehold': 'useDefaultHousehold.ts',
  'context/ToastContext': 'ToastContext.ts',
  'context/CurrencyContext': 'CurrencyContext.ts',
  'context/I18nContext': 'I18nContext.ts',
  'context/i18nCore': 'I18nContext.ts',
  'utils/format': 'format.ts',
  'utils/api': 'api.ts',
  'components/SelectCombobox': 'SelectCombobox.tsx',
  'context/AuthContext': 'AuthContext.ts',
  'hooks/api/useAuth': 'useAuth.ts',
  'hooks/api/useHouseholds': 'useHouseholds.ts',
  'context/CommandMenuContext': 'CommandMenuContext.ts',
};

// A srcRoot (e.g. a worktree of another branch) may lack some of the files the entry imports: those imports and their
// exports are dropped, and the scenarios of that part check `B.<Export>` before registering.
function dropMissingImports(source) {
  const dropped = [];
  const kept = source.split('\n').filter((line) => {
    const m = /^import (?:\* as )?(\w+) from "([^"]+)";$/.exec(line);
    if (m && m[2].startsWith(posix(srcRoot)) && !fs.existsSync(m[2])) {
      dropped.push(m[1]);
      return false;
    }
    return true;
  });
  return kept
    .map((line) => line.replace(/^export \{(.*)\};$/, (_all, names) =>
      `export { ${names.split(',').map((n) => n.trim()).filter((n) => !dropped.includes(n)).join(', ')} };`))
    .join('\n');
}

const entryPath = path.join(here, `entry.${variant}.tsx`);
fs.writeFileSync(entryPath, dropMissingImports(`
import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Dialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/ImportMaxFinDialog.tsx')))};
import * as Hook from ${JSON.stringify(posix(path.join(srcRoot, 'hooks/api/useImportMaxFin.ts')))};
import * as Payload from ${JSON.stringify(posix(path.join(srcRoot, 'utils/maxfinPayload.ts')))};
import CardDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/ImportCardOfxDialog.tsx')))};
import StatementDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/ImportTransactionsDialog.tsx')))};
import * as CardLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/cardOfx.ts')))};
import DivideDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/people/DivideTransactionDialog.tsx')))};
import SettlementDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/people/SettlementDialog.tsx')))};
import OrganizeDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/people/OrganizeSharesDialog.tsx')))};
import PeoplePage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/People.tsx')))};
import PersonDetail from ${JSON.stringify(posix(path.join(srcRoot, 'components/people/PersonDetail.tsx')))};
import PersonFormDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/people/PersonFormDialog.tsx')))};
import { SelectedMonthProvider as PeopleMonthProvider, useSelectedMonth as usePeopleMonth } from ${JSON.stringify(posix(path.join(srcRoot, 'context/SelectedMonthContext.tsx')))};
import * as PeopleHook from ${JSON.stringify(posix(path.join(srcRoot, 'hooks/api/usePeople.ts')))};
import * as PeopleLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/people.ts')))};
import * as OrganizeLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/organizeShares.ts')))};
export { createElement, StrictMode, createRoot, act, QueryClient, QueryClientProvider, Dialog, Hook, Payload, CardDialog, StatementDialog, CardLogic, DivideDialog, SettlementDialog, OrganizeDialog, PeoplePage, PeopleMonthProvider, usePeopleMonth, PersonDetail, PersonFormDialog, PeopleHook, PeopleLogic, OrganizeLogic };
`));

// Unified import (hub, queues, onboarding step): appended as its own block.
fs.appendFileSync(entryPath, dropMissingImports(`
import HubDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/ImportHubDialog.tsx')))};
import * as HubLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/importHub.ts')))};
import * as QueueLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/importQueue.ts')))};
import { OnboardingStep5Accounts as OnboardingStep5 } from ${JSON.stringify(posix(path.join(srcRoot, 'components/onboarding/steps/OnboardingStep5Accounts.tsx')))};
import { OnboardingStep6Recurring as OnboardingStep6 } from ${JSON.stringify(posix(path.join(srcRoot, 'components/onboarding/steps/OnboardingStep6Recurring.tsx')))};
import * as OnboardingSalary from ${JSON.stringify(posix(path.join(srcRoot, 'utils/onboardingSalary.ts')))};
import { createSchemas } from ${JSON.stringify(posix(path.join(srcRoot, 'schemas/index.ts')))};
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
export { HubDialog, HubLogic, QueueLogic, OnboardingStep5, OnboardingStep6, OnboardingSalary, createSchemas, useForm, zodResolver };
`));


// Phase 5 (recurring detection): appended as its own block.
fs.appendFileSync(entryPath, dropMissingImports(`
import DetectDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/DetectRecurringDialog.tsx')))};
import * as DetectLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/recurringDetect.ts')))};
import * as FollowLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/recurringFollow.ts')))};
export { DetectDialog, DetectLogic, FollowLogic };
`));

// Gaps A/B/C of the card OFX import (closing, merges, review queue): appended as its own block.
fs.appendFileSync(entryPath, dropMissingImports(`
import ReviewDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/CardOfxReviewDialog.tsx')))};
import * as ReviewLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/cardOfxReview.ts')))};
import * as ClosingLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/cardOfxClosing.ts')))};
export { ReviewDialog, ReviewLogic, ClosingLogic };
`));

// Ajustar saldo (opening-balance adjustment dialog): appended as its own block.
fs.appendFileSync(entryPath, dropMissingImports(`
import AdjustDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/accounts/AdjustBalanceDialog.tsx')))};
import * as AdjustLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/adjustBalance.ts')))};
export { AdjustDialog, AdjustLogic };
`));

// P30 L2 (pay-invoice and undo-payment dialogs): appended as its own block.
fs.appendFileSync(entryPath, dropMissingImports(`
import PayInvoiceDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/credit-cards/PayInvoiceDialog.tsx')))};
import UndoPaymentDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/credit-cards/UndoPaymentDialog.tsx')))};
import PayingAccountField from ${JSON.stringify(posix(path.join(srcRoot, 'components/credit-cards/PayingAccountField.tsx')))};
import PayerChoice from ${JSON.stringify(posix(path.join(srcRoot, 'components/cashflow/PayerChoice.tsx')))};
export { PayInvoiceDialog, UndoPaymentDialog, PayingAccountField, PayerChoice };
`));

// P42 L1 (Sobre o app / atualização pelo ar): appended as its own block.
fs.appendFileSync(entryPath, dropMissingImports(`
import LiveUpdateAbout from ${JSON.stringify(posix(path.join(srcRoot, 'components/liveUpdate/LiveUpdateAbout.tsx')))};
export { LiveUpdateAbout };
`));

// P49 ticket 01: the real error of the API client (utils/apiError.ts), so a fake server answers like the interceptor does.
fs.appendFileSync(entryPath, dropMissingImports(`
import * as ApiErrorLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/apiError.ts')))};
export { ApiErrorLogic };
`));

// P49 ticket 20: the REAL Ajustes > Conexões card (Open Finance) with its savings part, against the fake of stubs/api.ts;
// the scenarios switch the language with the app's own setActiveLocale.
fs.appendFileSync(entryPath, dropMissingImports(`
import OpenFinanceCard from ${JSON.stringify(posix(path.join(srcRoot, 'components/openFinance/OpenFinanceCard.tsx')))};
import * as LocaleLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/locale.ts')))};
export { OpenFinanceCard, LocaleLogic };
`));

// P40 L1 (the job form: owner "you", salary recurrence and the similar-recurrence offer): own block.
fs.appendFileSync(entryPath, dropMissingImports(`
import EmploymentFormDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/income/EmploymentFormDialog.tsx')))};
export { EmploymentFormDialog };
`));

// Economias offline (the real tab, the background prefetch, the app's QueryClient and the saved copy): own block.
fs.appendFileSync(entryPath, dropMissingImports(`
import SavingsPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/Savings.tsx')))};
import OfflineEconomiasPrefetch from ${JSON.stringify(posix(path.join(srcRoot, 'components/OfflineEconomiasPrefetch.tsx')))};
import * as OfflineLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/offlineCache.ts')))};
import * as EconomiasKeys from ${JSON.stringify(posix(path.join(srcRoot, 'utils/economiasKeys.ts')))};
import { queryClient as appQueryClient, staleTracker } from ${JSON.stringify(posix(path.join(srcRoot, 'lib/queryClient.ts')))};
import { onlineManager } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
export { SavingsPage, OfflineEconomiasPrefetch, OfflineLogic, EconomiasKeys, appQueryClient, staleTracker, onlineManager, MemoryRouter };
`));

// P31 L4 (screens of an installment): appended as its own block.
fs.appendFileSync(entryPath, dropMissingImports(`
import InstallmentDeleteModal from ${JSON.stringify(posix(path.join(srcRoot, 'components/InstallmentDeleteModal.tsx')))};
import InstallmentPreviewNote from ${JSON.stringify(posix(path.join(srcRoot, 'components/transactions/InstallmentPreviewNote.tsx')))};
import { InstallmentsField } from ${JSON.stringify(posix(path.join(srcRoot, 'components/transactions/InstallmentsField.tsx')))};
export { InstallmentDeleteModal, InstallmentPreviewNote, InstallmentsField };
`));

// P31 L2: the confirmation of a captured purchase (Parcelada em opens with the installments the reading found).
fs.appendFileSync(entryPath, dropMissingImports(`
import CaptureConfirmModal from ${JSON.stringify(posix(path.join(srcRoot, 'components/captures/CaptureConfirmModal.tsx')))};
export { CaptureConfirmModal };
import CaptureCard from ${JSON.stringify(posix(path.join(srcRoot, 'components/captures/CaptureCard.tsx')))};
export { CaptureCard };
import BankAdjustDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/captures/BankAdjustDialog.tsx')))};
export { BankAdjustDialog };
import SavingsDismissDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/captures/SavingsDismissDialog.tsx')))};
export { SavingsDismissDialog };
import CaptureRulesCard from ${JSON.stringify(posix(path.join(srcRoot, 'components/capture/CaptureRulesCard.tsx')))};
export { CaptureRulesCard };
import IncomePage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/Income.tsx')))};
import { demoEmployments, demoPayrollEvents } from ${JSON.stringify(posix(path.join(srcRoot, 'demo/demoInner.ts')))};
import { demoPeople } from ${JSON.stringify(posix(path.join(srcRoot, 'demo/demoMore.ts')))};
export { IncomePage, demoEmployments, demoPayrollEvents, demoPeople };
import AccountsPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/Accounts.tsx')))};
export { AccountsPage };
import IncomeDetailPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/IncomeDetail.tsx')))};
export { IncomeDetailPage };
import InvestmentsPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/Investments.tsx')))};
export { InvestmentsPage };
`));

// P33 L1: the transactions context with the add-transaction request simulated (what the forms hand to addTransaction).
fs.appendFileSync(entryPath, dropMissingImports(`
import { TransactionsProvider, useTransactions as useTransactionsContext } from ${JSON.stringify(posix(path.join(srcRoot, 'context/TransactionsContext.tsx')))};
export { TransactionsProvider, useTransactionsContext };
`));

// P33 L2: the full lançamento form (paid mark follows the date, refund categories).
fs.appendFileSync(entryPath, dropMissingImports(`
import TransactionModal from ${JSON.stringify(posix(path.join(srcRoot, 'components/TransactionModal.tsx')))};
export { TransactionModal };
`));

// P33 L3 (money fields): the amount block of the full transaction form (edit mode) and the simulator panel, as the form wires them.
fs.appendFileSync(entryPath, dropMissingImports(`
import { TransactionBasicFields } from ${JSON.stringify(posix(path.join(srcRoot, 'components/transactions/TransactionBasicFields.tsx')))};
import { useCurrencyMask } from ${JSON.stringify(posix(path.join(srcRoot, 'hooks/useCurrencyMask.ts')))};
import { useForm as useMoneyForm } from 'react-hook-form';
import SimulatorPanel from ${JSON.stringify(posix(path.join(srcRoot, 'components/income/SimulatorPanel.tsx')))};
/** The amount field of the full form in edit mode: the form holds 120 and the mask shows it; the number the form would send is printed. */
function MoneyFieldHarness({ initial }: { initial: number }) {
  const { control, register, watch, setValue, formState: { errors } } = useMoneyForm<any>({ defaultValues: { amount: initial, type: 'EXPENSE', category: '', accountId: '', date: '2026-12-08' } });
  const currencyMask = useCurrencyMask(initial);
  return createElement('div', null,
    createElement(TransactionBasicFields as any, { control, register, watch, setValue, errors, transactionType: 'EXPENSE', accounts: [], currencyMask }),
    createElement('output', { id: 'form-amount' }, String(watch('amount'))));
}
export { MoneyFieldHarness, SimulatorPanel };
`));

// P33 L4: the mobile add sheet (suggested account, footer, confirm before closing); the full form is imported above.
fs.appendFileSync(entryPath, dropMissingImports(`
import AddTransactionSheet from ${JSON.stringify(posix(path.join(srcRoot, 'components/mobile/AddTransactionSheet.tsx')))};
import AddTransactionLauncher from ${JSON.stringify(posix(path.join(srcRoot, 'components/AddTransactionLauncher.tsx')))};
import RecurringTransactionsPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/RecurringTransactions.tsx')))};
import OccurrenceActionDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/recurring/OccurrenceActionDialog.tsx')))};
export { AddTransactionSheet, AddTransactionLauncher, RecurringTransactionsPage, OccurrenceActionDialog };
`));

// P44 L7: the baixa of an occurrence that has a payer (who paid this month).
fs.appendFileSync(entryPath, dropMissingImports(`
import SettlePayerDialog from ${JSON.stringify(posix(path.join(srcRoot, 'components/SettlePayerDialog.tsx')))};
export { SettlePayerDialog };
`));

// P35 L3: the real login page (details of the form, page asked for, expired-session notice).
fs.appendFileSync(entryPath, dropMissingImports(`
import LoginPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/Login.tsx')))};
import { Routes as LoginRoutes, Route as LoginRoute, useLocation as useLoginLocation } from 'react-router-dom';
export { LoginPage, LoginRoutes, LoginRoute, useLoginLocation };
`));

// P36 L4: the Início, Cartões (mobile) and Patrimônio screens with the one definition of money (total in accounts, card debt).
fs.appendFileSync(entryPath, dropMissingImports(`
import MobileHome from ${JSON.stringify(posix(path.join(srcRoot, 'components/home/MobileHome.tsx')))};
import MobileCreditCards from ${JSON.stringify(posix(path.join(srcRoot, 'components/credit-cards/MobileCreditCards.tsx')))};
import NetWorthPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/NetWorth.tsx')))};
import { Routes as MoneyRoutes, Route as MoneyRoute, useLocation as useMoneyLocation } from 'react-router-dom';
import { SelectedMonthProvider } from ${JSON.stringify(posix(path.join(srcRoot, 'context/SelectedMonthContext.tsx')))};
import { TransactionItem } from ${JSON.stringify(posix(path.join(srcRoot, 'components/transactions/TransactionItem.tsx')))};
import { AccountModal } from ${JSON.stringify(posix(path.join(srcRoot, 'components/AccountModal.tsx')))};
export { TransactionItem, AccountModal, MobileHome, MobileCreditCards, NetWorthPage, MoneyRoutes, MoneyRoute, useMoneyLocation, SelectedMonthProvider };
`));

// P50 ticket 01: the line of the Caixa over the limit (Início and Extrato).
fs.appendFileSync(entryPath, dropMissingImports(`
import { CaptureBacklogStrip } from ${JSON.stringify(posix(path.join(srcRoot, 'components/BankNoticeStrip.tsx')))};
export { CaptureBacklogStrip };
`));

// P39 L1: the Gastos screen (Novo teto, teto abaixo do gasto) and the "Reduzir" dialog (a category with no average).
fs.appendFileSync(entryPath, dropMissingImports(`
import SpendingPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/Spending.tsx')))};
import { ReduceCategoryDialog } from ${JSON.stringify(posix(path.join(srcRoot, 'components/review/ReduceCategoryDialog.tsx')))};
import { reviewText } from ${JSON.stringify(posix(path.join(srcRoot, 'utils/reviewTexts.ts')))};
import { handleDemoRequest } from ${JSON.stringify(posix(path.join(srcRoot, 'demo/demoApi.ts')))};
import CashFlowPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/CashFlow.tsx')))};
import MobileExtrato from ${JSON.stringify(posix(path.join(srcRoot, 'components/transactions/MobileExtrato.tsx')))};
import { DueToConfirmPanel } from ${JSON.stringify(posix(path.join(srcRoot, 'components/transactions/DueToConfirmPanel.tsx')))};
import ConfirmModal from ${JSON.stringify(posix(path.join(srcRoot, 'components/ConfirmModal.tsx')))};
import DiscardConfirm from ${JSON.stringify(posix(path.join(srcRoot, 'components/DiscardConfirm.tsx')))};
import MobileRowActions from ${JSON.stringify(posix(path.join(srcRoot, 'components/transactions/MobileRowActions.tsx')))};
import { DialogShell } from ${JSON.stringify(posix(path.join(srcRoot, 'components/people/ui.tsx')))};
export { SpendingPage, ReduceCategoryDialog, reviewText, handleDemoRequest, CashFlowPage, MobileExtrato, DueToConfirmPanel, ConfirmModal, DiscardConfirm, MobileRowActions, DialogShell };
`));

// P48 ticket 01: "Estornar" a purchase of the Extrato (the row's actions and the prefill of the form).
fs.appendFileSync(entryPath, `
import { canRefund, refundPrefill, refundSeal, refundSealText } from ${JSON.stringify(posix(path.join(srcRoot, 'utils/refundLink.ts')))};
import { rowActions } from ${JSON.stringify(posix(path.join(srcRoot, 'utils/extratoMobile.ts')))};
import RefundsDeleteModal from ${JSON.stringify(posix(path.join(srcRoot, 'components/transactions/RefundsDeleteModal.tsx')))};
export { canRefund, refundPrefill, rowActions, refundSeal, refundSealText, RefundsDeleteModal };
`);

// P47 #12: the page of Metas.
fs.appendFileSync(entryPath, dropMissingImports(`
import SavingsGoalsPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/SavingsGoals.tsx')))};
export { SavingsGoalsPage };
`));

// P47 #08: the common header of the inner screens.
fs.appendFileSync(entryPath, dropMissingImports(`
import { PageHeader } from ${JSON.stringify(posix(path.join(srcRoot, 'components/PageHeader.tsx')))};
export { PageHeader };
`));

// P47 #07: the REAL Fechamento page, served by the demo.
fs.appendFileSync(entryPath, dropMissingImports(`
import MonthClosePage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/MonthClose.tsx')))};
export { MonthClosePage };
`));

// P47 #22: the REAL Cartões page (one screen at every width), served by the demo.
fs.appendFileSync(entryPath, dropMissingImports(`
import CreditCardsPage from ${JSON.stringify(posix(path.join(srcRoot, 'pages/CreditCards.tsx')))};
import { useSelectedMonth } from ${JSON.stringify(posix(path.join(srcRoot, 'context/SelectedMonthContext.tsx')))};
export { CreditCardsPage, useSelectedMonth };
`));

const stubPlugin = {
  name: 'stubs',
  setup(build) {
    build.onResolve({ filter: /^\./ }, (args) => {
      if (!args.importer) return null;
      const abs = posix(path.resolve(path.dirname(args.importer), args.path));
      const rel = posix(path.relative(srcRoot, abs));
      if (rel in STUBS) return { path: path.join(here, 'stubs', STUBS[rel]) };
      return null;
    });
  },
};

fs.mkdirSync(path.join(here, 'out'), { recursive: true });
await esbuild.build({
  entryPoints: [entryPath],
  outfile: path.join(here, 'out', `${variant}.mjs`),
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  nodePaths: [path.join(FRONT, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env': '{}' },
  plugins: [stubPlugin],
  logLevel: 'warning',
  absWorkingDir: here,
});
console.log(`built ${variant} from ${srcRoot}`);
