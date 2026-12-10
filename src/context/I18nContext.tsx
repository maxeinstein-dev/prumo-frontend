import React, { Fragment, useCallback, useEffect, useMemo, useState, ReactNode } from 'react';
import { LOCALE_STORAGE_KEY, currentLocale, isAppLocale, setActiveLocale, type AppLocale } from '../utils/locale';
import { queryClient } from '../lib/queryClient';
import { I18nContext, useI18n, type I18nContextType } from './i18nCore';
import { appText } from '../utils/appTexts';
import { useAuth } from './AuthContext';
import { useUpdateUserPreferences, useUser } from '../hooks/api/useUsers';
import { isDemoActive } from '../demo/boot';
import { accountLocaleToApply, persistLocaleChoice } from '../utils/accountLocale';
import ptBR from '../i18n/pt-BR.json';
import enUS from '../i18n/en-US.json';
import esES from '../i18n/es-ES.json';
import jaJP from '../i18n/ja-JP.json';
import ruRU from '../i18n/ru-RU.json';
import zhCN from '../i18n/zh-CN.json';
import frFR from '../i18n/fr-FR.json';
import arSA from '../i18n/ar-SA.json';

export type Locale = 'pt-BR' | 'en-US' | 'es-ES' | 'ja-JP' | 'ru-RU' | 'zh-CN' | 'fr-FR' | 'ar-SA';

export interface Translations {
  // Language selector, presentation page and demo strip (English phase 1)
  languageLabel: string;
  languagePortuguese: string;
  languageEnglish: string;
  presentationSignIn: string;
  presentationHeadline: string;
  presentationIntro: string;
  presentationSeeDemo: string;
  presentationDemoNote: string;
  presentationFeaturesLabel: string;
  presentationOpenInDemo: string;
  presentationHomeTitle: string;
  presentationHomeText: string;
  presentationHomeAlt: string;
  presentationStatementTitle: string;
  presentationStatementText: string;
  presentationStatementAlt: string;
  presentationCardsTitle: string;
  presentationCardsText: string;
  presentationCardsAlt: string;
  presentationFlowTitle: string;
  presentationFlowText: string;
  presentationFlowAlt: string;
  presentationHowBuilt: string;
  presentationStackFrontend: string;
  presentationStackAndroid: string;
  presentationStackKotlin: string;
  presentationStackApi: string;
  presentationStackOpenFinance: string;
  presentationStackTests: string;
  presentationFooter: string;
  demoNoticeText: string;
  demoNoticeLeave: string;
  // Navigation
  dashboard: string;
  transactions: string;
  budgets: string;
  recurring: string;
  accounts: string;
  goals: string;
  reports: string;
  settings: string;
  /** Sidebar label of the people page (phase 4); other locales fall back to Portuguese. */
  peoplePage?: string;
  /** Reference month (competencia) and "Confirmar recebimento / pagamento"; other locales fall back to Portuguese. */
  cashDateNote?: string;
  cashDateNoteTitle?: string;
  confirmReceiptTitle?: string;
  confirmPaymentTitle?: string;
  confirmReceiptAction?: string;
  confirmPaymentAction?: string;
  confirmShort?: string;
  receivedAmountLabel?: string;
  paidAmountLabel?: string;
  receivedDateLabel?: string;
  paymentDateLabel?: string;
  confirmNoteLabel?: string;
  confirming?: string;
  toConfirmTitle?: string;
  toConfirmHint?: string;
  referenceMonthToggle?: string;
  refundToggle?: string;
  refundHelp?: string;
  recurringAliasesLabel?: string;
  recurringAliasesPlaceholder?: string;
  recurringAliasesHelp?: string;
  recurringAliasAdd?: string;
  recurringAliasRemove?: string;
  recurringAliasDuplicate?: string;
  recurringAliasLimit?: string;
  recurringAliasEmpty?: string;
  referenceMonthLabel?: string;
  referenceMonthHelp?: string;
  referenceMonthChipTitle?: string;
  referenceToLabel?: string;
  referenceSameMonth?: string;
  referenceNextMonth?: string;
  referenceInMonths?: string;
  logout: string;
  community: string;
  /** Projected cash flow page (fluxo de caixa); other locales fall back to Portuguese. */
  cashFlowNavLabel?: string;
  /** Card commitment panel (credit card page); other locales fall back to Portuguese. */
  cardCommitTitle?: string;
  cardCommitDescription?: string;
  cardCommitMonthsLabel?: string;
  cardCommitMonthsOption?: string;
  cardCommitTotal?: string;
  cardCommitShareOfIncome?: string;
  cardCommitNoIncome?: string;
  cardCommitHeaviestMonth?: string;
  cardCommitInstallments?: string;
  cardCommitRecurrences?: string;
  cardCommitPurchases?: string;
  cardCommitForecast?: string;
  cardCommitHeaviest?: string;
  cardCommitOverIncome?: string;
  cardCommitRiseWarning?: string;
  cardCommitNotIncluded?: string;
  cardCommitLoading?: string;
  cardCommitLoadError?: string;
  cardCommitRetry?: string;
  cardCommitEmpty?: string;
  /** MaxFin importer: shifted rows and realignment proposals; other locales fall back to Portuguese. */
  maxfinRealignTitle?: string;
  maxfinRealignNote?: string;
  maxfinRealignApply?: string;
  maxfinRealignApplyLabel?: string;
  maxfinRealignLinesOne?: string;
  maxfinRealignLinesMany?: string;
  maxfinRealignRange?: string;
  maxfinRealignInsertionOne?: string;
  maxfinRealignInsertionMany?: string;
  maxfinRealignRemovalOne?: string;
  maxfinRealignRemovalMany?: string;
  maxfinRealignRemovedOne?: string;
  maxfinRealignRemovedMany?: string;
  maxfinRealignInsertedOne?: string;
  maxfinRealignInsertedMany?: string;
  maxfinRealignAmbiguous?: string;
  maxfinRealignAmbiguousReason?: string;
  maxfinRealignRequires?: string;
  maxfinRealignTickFirst?: string;
  maxfinRealignMissingRequirement?: string;
  maxfinRealignUnsupported?: string;
  maxfinRealignRequiresItem?: string;
  maxfinRealignRowShifted?: string;
  maxfinRealignRowShiftedHint?: string;
  maxfinRealignShiftedCountOne?: string;
  maxfinRealignShiftedCountMany?: string;
  maxfinRealignRowBlocked?: string;
  maxfinRealignFooterApplyOne?: string;
  maxfinRealignFooterApplyMany?: string;
  maxfinRealignFooterMovesOne?: string;
  maxfinRealignFooterMovesMany?: string;
  maxfinRealignFooterPendingOne?: string;
  maxfinRealignFooterPendingMany?: string;
  maxfinRealignNoneSelected?: string;
  maxfinRealignTooMany?: string;
  maxfinRealignResultTitle?: string;
  maxfinRealignRealignedOne?: string;
  maxfinRealignRealignedMany?: string;
  maxfinRealignOutcomeApplied?: string;
  maxfinRealignOutcomeAlreadyApplied?: string;
  maxfinRealignOutcomeDeclined?: string;
  maxfinRealignOutcomeSkipped?: string;
  maxfinRealignOutcomeUnknown?: string;
  maxfinRealignOutcomeLine?: string;
  maxfinRealignOutcomeLineReason?: string;
  maxfinRealignOutcomeLabel?: string;
  maxfinRealignOutcomeLabelUnknown?: string;
  maxfinRealignRowShiftedDetail?: string;
  maxfinRealignBlocksOne?: string;
  maxfinRealignBlocksMany?: string;
  maxfinRealignShowMoves?: string;
  maxfinRealignMoveLine?: string;
  cashFlowTitle?: string;
  cashFlowDescription?: string;
  cashFlowPeriodLabel?: string;
  cashFlowDaysUnit?: string;
  cashFlowAccountLabel?: string;
  cashFlowAllAccounts?: string;
  cashFlowTodayBalance?: string;
  cashFlowLowestBalance?: string;
  cashFlowOnDate?: string;
  cashFlowFirstNegative?: string;
  cashFlowNoNegativeDay?: string;
  cashFlowNegativeWarning?: string;
  cashFlowEndBalance?: string;
  cashFlowSpendableTitle?: string;
  cashFlowSpendableTitleNoIncome?: string;
  cashFlowSpendableDetail?: string;
  cashFlowSpendableZero?: string;
  cashFlowSpendableNoIncome?: string;
  cashFlowSpendableToday?: string;
  cashFlowSpendableNote?: string;
  cashFlowChartTitle?: string;
  cashFlowChartLabel?: string;
  cashFlowZeroLine?: string;
  cashFlowEventsTitle?: string;
  cashFlowNoEvents?: string;
  cashFlowEndOfDay?: string;
  cashFlowDayInflow?: string;
  cashFlowDayOutflow?: string;
  cashFlowNoDescription?: string;
  cashFlowSourcePending?: string;
  cashFlowSourceRecurrence?: string;
  cashFlowSourceInvoice?: string;
  cashFlowCertaintyConfirmed?: string;
  cashFlowCertaintyExpected?: string;
  cashFlowCertaintyEstimated?: string;
  cashFlowBadgeEstimated?: string;
  cashFlowBadgeOverdue?: string;
  cashFlowOverdueFrom?: string;
  cashFlowEstimatedOne?: string;
  cashFlowEstimatedMany?: string;
  cashFlowNotIncluded?: string;
  cashFlowUnassignedTitle?: string;
  cashFlowUnassignedIntro?: string;
  cashFlowUnassignedLine?: string;
  cashFlowUnassignedNoDue?: string;
  cashFlowUnassignedNoPayer?: string;
  cashFlowUnassignedDue?: string;
  cashFlowLoading?: string;
  cashFlowLoadError?: string;
  cashFlowRetry?: string;
  cashFlowCurrencyMismatch?: string;
  /** "Contas a pagar" checklist (see utils/billsChecklistTexts.ts); other locales fall back to Portuguese. */
  billsTitle?: string;
  billsTotalCaption?: string;
  billsPaidCounter?: string;
  billsFilterLabel?: string;
  billsFilterAll?: string;
  billsFilterOverdue?: string;
  billsPillLabel?: string;
  billsNounOne?: string;
  billsNounMany?: string;
  billsOverdueLabel?: string;
  billsLoading?: string;
  billsLoadError?: string;
  billsRetry?: string;
  billsEmpty?: string;
  billsEmptyAllPaid?: string;
  billsSourcePending?: string;
  billsSourceRecurrence?: string;
  billsSourceInvoice?: string;
  billsSourceOther?: string;
  billsBadgeEstimated?: string;
  billsBadgeOverdue?: string;
  billsOverdueFrom?: string;
  billsDueOn?: string;
  billsMarkPaid?: string;
  billsPayInvoice?: string;
  billsPayInvoiceFor?: string;
  billsRecurrenceLater?: string;
  billsNoAction?: string;
  billsMarking?: string;
  billsPaidToast?: string;
  billsConfirmValueToast?: string;
  billsAlreadyGenerated?: string;
  billsMarkError?: string;
  billsNoDescription?: string;
  
  // Common
  save: string;
  saveAndCreateNew: string;
  cancel: string;
  resetAccount: string;
  resetPrumoAccount: string;
  resetPrumoAccountDescription: string;
  resetAccountConfirmationPhrase: string;
  resetAccountWarning: string;
  resetAccountWarningMessage: string;
  resetAccountConfirmationLabel: string;
  resetAccountConfirmationMismatch: string;
  edit: string;
  delete: string;
  create: string;
  update: string;
  close: string;
  loading: string;
  search: string;
  filter: string;
  all: string;
  allTypes: string;
  allCategories: string;
  allStatus: string;
  none: string;
  optional: string;
  clearFilters: string;
  exportCSV: string;
  noResults: string;
  noDescription: string;
  noCategory: string;
  select: string;
  selectAll: string;
  deselectAll: string;
  selected: string;
  transaction: string;
  upcomingScheduled: string;
  
  // Transaction types
  income: string;
  expense: string;
  operation: string;
  
  // Transaction form
  newTransaction: string;
  editTransaction: string;
  description: string;
  amount: string;
  category: string;
  date: string;
  account: string;
  installments: string;
  type: string;
  paid: string;
  paidDescription: string;
  pending: string;
  overdue: string;
  paymentStatus: string;
  markAsPaid: string;
  markAsPending: string;
  
  // Dashboard
  overview: string;
  totalIncome: string;
  totalExpense: string;
  balance: string;
  monthlyComparison: string;
  trends: string;
  forecast: string;
  predictedIncome: string;
  predictedExpense: string;
  predictedBalance: string;
  creditCards: string;
  creditCardsDescription: string;
  allCreditCards: string;
  invoice: string;
  invoicePeriod: string;
  dueDay: string;
  closingDay: string;
  closingDayHint: string;
  bestDayToBuy: string;
  closingDayFromDueHint: string;
  closingDayDerivedNotice: string;
  payInvoice: string;
  payInvoiceDescription: string;
  paymentAccount: string;
  invoicePaymentDescription: string;
  paymentAmountHint: string;
  confirmInvoicePayment: string;
  invoicePaymentRecorded: string;
  undoInvoicePayment: string;
  undoInvoicePaymentDescription: string;
  invoicePaymentUndone: string;
  newCreditCard: string;
  previousBalance: string;
  previousBalanceTooltip: string;
  cardStmtTitle: string;
  cardStmtOpen: string;
  cardStmtClosed: string;
  cardStmtPaid: string;
  cardStmtCloses: string;
  cardStmtClosedOn: string;
  cardStmtDue: string;
  cardStmtAmount: string;
  cardStmtOutstanding: string;
  cardStmtPayments: string;
  cardStmtDebt: string;
  cardStmtForecast: string;
  cardStmtRecurrenceOne: string;
  cardStmtRecurrenceMany: string;
  cardStmtEstimated: string;
  cardStmtEstimatedHint: string;
  cardStmtPosted: string;
  cardStmtExpected: string;
  cardStmtAtClosing: string;
  cardStmtDebtTile: string;
  deleteAllSubsequentInstallments: string;
  deleteAllSubsequentHint: string;
  deleteAllInstallments: string;
  deleteAllInstallmentsHint: string;
  installmentDeleteTitle: string;
  installmentDeleteMessage: string;
  installmentClosedInvoiceOne: string;
  installmentClosedInvoiceMany: string;
  deleteOnlyThisInstallment: string;
  deleteOnlyThisHint: string;
  confirmDeleteTransaction: string;
  noCreditCards: string;
  creditCardTransactions: string;
  items: string;
  deleteTransaction: string;
  errorDeletingTransaction: string;
  errorDeletingAccount: string;
  errorDeletingTransactions: string;
  errorPayingInvoice: string;
  errorUndoingPayment: string;
  noInvoiceTransactions: string;
  comingSoon: string;
  person: string;
  people: string;
  user: string;
  limitUsage: string;
  totalLimit: string;
  currentDebt: string;
  availableLimit: string;
  usedLimit: string;
  of: string;
  used: string;
  savingsGoals: string;
  totalAccountsBalance: string;
  availableBalance: string;
  availableBalanceDescription: string;
  projectedBalance: string;
  projectedBalanceDescription: string;
  difference: string;
  expensesByCategory: string;
  incomeByCategory: string;
  budgetAlerts: string;
  budgetExceeded: string;
  selectMonth: string;
  previousMonths: string;
  nextMonths: string;
  currentMonth: string;
  thisMonth: string;
  lastMonth: string;
  last3Months: string;
  last6Months: string;
  thisQuarter: string;
  thisYear: string;
  lastYear: string;
  allPeriods: string;
  selectPeriod: string;
  fromDate: string;
  toDate: string;
  custom: string;
  personalized: string;
  noChange: string;
  insights: string;
  moreOptions: string;
  showValues: string;
  hideValues: string;
  showValuesBlur: string;
  hideValuesBlur: string;
  configureWidgets: string;
  widgetConfigTitle: string;
  widgetConfigSubtitle: string;
  widgetConfigDescription: string;
  searchWidgets: string;
  noWidgetsFound: string;
  moveToTop: string;
  moveToBottom: string;
  resetToDefault: string;
  resetToDefaultConfirm: string;
  moveUp: string;
  moveDown: string;
  hideWidget: string;
  showWidget: string;
  saveChanges: string;
  periodFilters: string;
  quickPeriods: string;
  healthExcellent: string;
  healthGood: string;
  healthAttention: string;
  healthCritical: string;
  balanceVsLastMonth: string;
  savingsRate: string;
  savingsSavedThisMonth: string;
  savingsOverspentThisMonth: string;
  thisMonthSuffix: string;
  viewAllIncome: string;
  viewAllExpenses: string;
  alert: string;
  alerts: string;
  projectionIncrease: string;
  projectionDecrease: string;
  projectionNegative: string;
  projectedDifference: string;
  currentBalanceLabel: string;
  projectedBalanceInfo: string;
  comparedToLastMonth: string;
  trendGreat: string;
  trendAttention: string;
  monthLabel: string;
  spendingHeatmapTitle: string;
  spendingHeatmapTotal: string;
  spendingByDayOfMonth: string;
  spendingByDayOfWeek: string;
  previousMonth: string;
  nextMonth: string;
  less: string;
  more: string;
  monthlyTotal: string;
  financialSummary: string;
  dashboardWidgets: string;
  dailyCashFlow: string;
  daysRemaining: string;
  maxBalance: string;
  minBalance: string;
  projectedEnd: string;
  negativeProjectionWarning: string;
  negativeProjectionMessage: string;
  fixedExpenses: string;
  variableExpenses: string;
  fixedVsVariable: string;
  noExpensesThisMonth: string;
  ofTotal: string;
  fixedExpensesInsight: string;
  noBudgetForMonth: string;
  budgetsVsRealized: string;
  budgeted: string;
  historicalAverageComparison: string;
  averageIncome: string;
  averageExpense: string;
  averageBalance: string;
  vsAverage: string;
  basedOnLastMonths: string;
  categoryTrends: string;
  recentAverage: string;
  comparisonLastMonths: string;
  exportReport: string;
  daySunday: string;
  dayMonday: string;
  dayTuesday: string;
  dayWednesday: string;
  dayThursday: string;
  dayFriday: string;
  daySaturday: string;
  reportInsightDominantCategoryTitle: string;
  reportInsightDominantCategoryDescription: string;
  insightsIncomeUp: string;
  insightsIncomeDown: string;
  insightsExpenseUp: string;
  insightsExpenseDown: string;
  insightsBalanceUp: string;
  insightsBalanceDown: string;
  insightsVsLastMonth: string;
  insightsHighestExpense: string;
  insightsPositiveBalance: string;
  insightsNegativeBalance: string;
  insightsIncomeHigh: string;
  insightsIncomeAttention: string;
  insightsExpensesIncreasing: string;
  insightsGreatSavings: string;
  insightsBalanceImproving: string;
  insightsTopExpenseCategory: string;
  insightsLowSavingsMargin: string;
  insightsNegativeBalanceTitle: string;
  dueDate: string;
  balanceEvolution: string;
  balanceEvolutionDescription: string;
  accumulatedBalance: string;
  projectedYearEnd: string;
  noSavingsGoals: string;
  noExpensesByCategory: string;
  noIncomeByCategory: string;
  
  // Accounts
  newAccount: string;
  editAccount: string;
  accountName: string;
  accountType: string;
  initialBalance: string;
  creditLimit: string;
  noDebt: string;
  noAccounts: string;
  totalAvailableBalance: string;
  excludesCreditDebt: string;
  currentBalance: string;
  balanceEditHint: string;
  balanceAndTypeEditHint: string;
  checkingAccount: string;
  savingsAccount: string;
  creditCard: string;
  editCreditCard: string;
  selectCreditCard: string;
  noCreditCardsRegistered: string;
  cash: string;
  investment: string;
  color: string;
  initialDebt: string;
  cardLimit: string;
  dayOfMonth: string;
  
  // Budgets
  newBudget: string;
  editBudget: string;
  budgetAmount: string;
  spent: string;
  budgetOwnShare: string;
  budgetOwnShareOfLimit: string;
  budgetRealizedFailed: string;
  budgetRealizedRetry: string;
  budgetSince: string;
  budgetEnd: string;
  confirmEndBudget: string;
  budgetEnded: string;
  budgetEndConfirm: string;
  budgetMeasureLabel: string;
  budgetMeasureWhole: string;
  budgetMeasureOwn: string;
  budgetMeasureHint: string;
  budgetMeasuredWhole: string;
  budgetMeasuredOwn: string;
  budgetOwnShareMeasured: string;
  remaining: string;
  exceeded: string;
  reached: string;
  general: string;
  month: string;
  
  // Goals
  newGoal: string;
  editGoal: string;
  goalName: string;
  targetAmount: string;
  currentAmount: string;
  targetDate: string;
  completed: string;
  remainingAmount: string;
  deadline: string;
  day: string;
  days: string;
  monthlySavingsNeeded: string;
  perMonth: string;
  toReachGoal: string;
  goalSyncedWithAccount: string;
  synced: string;
  filters: string;
  
  // Recurring
  newRecurring: string;
  editRecurring: string;
  recurringHelperTitle: string;
  recurringHelperText: string;
  frequency: string;
  daily: string;
  weekly: string;
  biweekly: string;
  monthly: string;
  yearly: string;
  startDate: string;
  endDate: string;
  nextDueDate: string;
  pause: string;
  activate: string;
  next: string;
  nextStep: string;
  step: string;
  preferences: string;
  language: string;
  
  // Onboarding
  welcome: string;
  onboardingStep2ThemeTitle: string;
  onboardingStep2ThemeDescription: string;
  onboardingStep3Title: string;
  onboardingStep3Description: string;
  onboardingStep4Title: string;
  onboardingStep4Description: string;
  onboardingStep5Title: string;
  onboardingStep5Description: string;
  onboardingStep6Title: string;
  onboardingStep6Description: string;
  /** Pay day field of the salary step (P40 L3); other locales fall back to Portuguese. */
  onboardingPayDayLabel?: string;
  onboardingPayDayHint?: string;
  onboardingStep7Title: string;
  onboardingStep7Description: string;
  displayName: string;
  displayNameLabel: string;
  displayNameDescription: string;
  displayNamePlaceholder: string;
  back: string;
  skip: string;
  finish: string;
  addMore: string;
  selectTheme: string;
  selectCountry: string;
  selectAccountType: string;
  selectAccount: string;
  accountNameLabel: string;
  accountNamePlaceholder: string;
  accountTypeLabel: string;
  initialBalanceLabel: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  amountLabel: string;
  accountOptionalLabel: string;
  categoryLabel: string;
  categoryPlaceholder: string;
  budgetAmountLabel: string;
  countryLabel: string;
  country: string;
  youAlreadyHaveAccounts: string;
  youCanAddMoreAccounts: string;
  youAlreadyHaveRecurring: string;
  andMoreRecurring: string;
  youCanAddMoreRecurring: string;
  noAccountsForRecurring: string;
  noAccountsForRecurringHint: string;
  youAlreadyHaveBudgets: string;
  andMoreBudgets: string;
  youCanAddMoreBudgets: string;
  errorSavingTheme: string;
  errorSavingCountry: string;
  errorSavingName: string;
  errorCreatingAccount: string;
  errorCreatingRecurring: string;
  errorCreatingBudget: string;
  accountAlreadyExists: string;
  recurringAlreadyExists: string;
  budgetAlreadyExists: string;
  errorFinishingOnboarding: string;
  salary: string;
  generalCategory: string;
  manageCategories: string;
  addCategory: string;
  noCustomCategories: string;

  // Messages
  transactionCreated: string;
  transactionUpdated: string;
  transactionDeleted: string;
  accountCreated: string;
  accountUpdated: string;
  accountDeleted: string;
  budgetCreated: string;
  budgetUpdated: string;
  budgetDeleted: string;
  goalCreated: string;
  goalUpdated: string;
  goalDeleted: string;
  recurringCreated: string;
  recurringUpdated: string;
  recurringDeleted: string;
  recurringProcessed: string;
  recurringAlreadyProcessed: string;
  processRecurringTitle: string;
  processRecurringDescription: string;
  processRecurringPoint1: string;
  processRecurringPoint2: string;
  processRecurringPoint3: string;
  processRecurringPoint4: string;
  processRecurringNote: string;
  processRecurringNoteText: string;
  processRecurringConfirm: string;
  installmentsCreated: string;
  
  // Errors
  required: string;
  invalidEmail: string;
  emailDoesNotMatch: string;
  invalidPassword: string;
  error: string;
  confirmDelete: string;
  confirmDeleteAccount: string;
  deleteBankAccount: string;
  deleteAccountWarning: string;
  deleteAccountTransactionsWarning: string;
  deleteAccountAndTransactionsWarning: string;
  deleteLinkedTransactions: string;
  deleteUserAccount: string;
  deleteUserAccountWarning: string;
  confirmPassword: string;
  confirmPasswordHint: string;
  googleAccountDeleteInfo: string;
  confirmEmailHint: string;
  requiresRecentLogin: string;
  typeBankAccountNameToConfirm: string;
  nameDoesNotMatch: string;
  bankAccount: string;
  bankAccounts: string;
  confirmDeleteBudget: string;
  confirmDeleteGoal: string;
  confirmDeleteRecurring: string;
  
  // Category
  selectCategory: string;
  searchCategory: string;
  noCategoryFound: string;
  categoryDeleteInUse: string;
  
  // Category translations
  categorySALARY: string;
  categoryFREELANCE: string;
  categoryINVESTMENTS: string;
  categorySALES: string;
  categoryRENTAL_INCOME: string;
  categoryOTHER_INCOME: string;
  categoryFOOD: string;
  categoryTRANSPORTATION: string;
  categoryHOUSING: string;
  categoryHEALTHCARE: string;
  categoryEDUCATION: string;
  categoryENTERTAINMENT: string;
  categoryCLOTHING: string;
  categoryUTILITIES: string;
  categorySUBSCRIPTIONS: string;
  categoryONLINE_SHOPPING: string;
  categoryGROCERIES: string;
  categoryRESTAURANT: string;
  categoryFUEL: string;
  categoryPHARMACY: string;
  categoryOTHER_EXPENSES: string;
  categoryTRANSFER: string;
  categoryALLOCATION: string;
  
  // Accounts
  accountsDescription: string;
  goalsDescription: string;
  budgetsDescription: string;
  creditCardInitialDebtHint: string;
  
  // Recurring
  recurringDescription: string;
  processNow: string;
  
  // App Info
  appInfo: string;
  appVersion: string;
  profile: string;
  name: string;
  appearance: string;
  theme: string;
  lightMode: string;
  darkMode: string;
  themeDescription: string;
  subscription: string;
  premiumPlan: string;
  premiumPlanActive: string;
  premiumPlanDescription: string;
  
  // Command Menu
  commandMenuPlaceholder: string;
  commandMenuDescription: string;
  commandMenuNoResults: string;
  commandMenuTransactionsGroup: string;
  commandMenuManagementGroup: string;
  commandMenuNavigationGroup: string;
  commandMenuFunGroup: string;
  commandMenuMonthlyRecap: string;
  commandMenuNewSavingsGoal: string;
  
  // Reports
  reportType: string;
  year: string;
  totalIncomeLabel: string;
  totalExpenseLabel: string;
  balanceLabel: string;
  annualComparison: string;
  monthlyComparisonOfYear: string;
  topCategories: string;
  categoryDetails: string;
  reportFinancialReport: string;
  reportTypeMonthly: string;
  reportTypeYearly: string;
  reportSummary: string;
  reportTotalIncome: string;
  reportTotalExpense: string;
  reportBalance: string;
  reportSavingsRate: string;
  reportCategories: string;
  reportPreviousMonth: string;
  reportPreviousYear: string;
  reportSavingsRateLabel: string;
  reportMonthlyAverage: string;
  reportDay: string;
  reportTopCategories: string;
  reportCategory: string;
  reportCategoriesPlural: string;
  reportInsightExcellentSavingsRateTitle: string;
  reportInsightExcellentSavingsRateDescription: string;
  reportInsightGoodSavingsRateTitle: string;
  reportInsightGoodSavingsRateDescription: string;
  reportInsightNegativeSavingsRateTitle: string;
  reportInsightNegativeSavingsRateDescription: string;
  reportInsightHealthyGrowthTitle: string;
  reportInsightHealthyGrowthDescription: string;
  
  // Months
  january: string;
  february: string;
  march: string;
  april: string;
  may: string;
  june: string;
  july: string;
  august: string;
  september: string;
  october: string;
  november: string;
  december: string;
  
  // Login
  loginTitle: string;
  signupTitle: string;
  loginOr: string;
  signupAlreadyHaveAccount: string;
  createNewAccount: string;
  doLogin: string;
  emailPlaceholder: string;
  passwordPlaceholder: string;
  showPasswordAriaLabel: string;
  hidePasswordAriaLabel: string;
  loginButton: string;
  signupButton: string;
  continueWith: string;
  google: string;
  loginError: string;
  googleLoginError: string;
  localAuthInvalidCredentials: string;
  localAuthEmailTaken: string;
  localAuthInvalidInput: string;
  localAuthRateLimited: string;
  localAuthRegistrationClosed: string;
  
  // Placeholders
  currencyPlaceholder: string;
  exampleDay: string;
  notAvailable: string;
  
  // Savings Goals
  noGoalsRegistered: string;
  
  // Mobile Banner
  
  // Referrals
  
  // Schema validation
  nameRequired: string;
  typeRequired: string;
  invalidColor: string;
  limitMustBePositive: string;
  cardLimitMustBePositive: string;
  targetAmountMustBePositive: string;
  currentAmountCannotBeNegative: string;
  fieldRequired: string;
  amountMustBePositive: string;
  amountMustBeGreaterThanZero: string;
  balanceCannotBeNegative: string;
  descriptionRequired: string;
  categoryRequired: string;
  countryRequired: string;
  currencyRequired: string;
  displayNameRequired: string;
  displayNameTooLong: string;
  accountNameRequired: string;
  accountNameTooLong: string;
  descriptionTooLong: string;
  categoryTooLong: string;
  nameTooLong: string;
  frequencyRequired: string;
  installmentsMin: string;
  installmentsMax: string;
  dueDayMin: string;
  dueDayMax: string;
  
  // CSV Export
  csvFileName: string;
  
  // Landing Page
  landingNavAriaLabel: string;
  versionUpdateTitle: string;
  versionUpdateDescription: string;
  versionUpdateButton: string;

  // PWA Install
  installAppDescription: string;
  later: string;
  pwaInfoTitle: string;
  pwaInfoBenefit: string;
  dontShowAgain: string;
  gotIt: string;
  pwaInstallNotAvailable: string;

  // Verification
  verifyEmailTitle: string;
  verifyEmailDescription: string;
  resendVerificationEmail: string;
  resendCooldown: string;
  confirmVerification: string;
  verificationEmailSent: string;
  emailVerifiedSuccess: string;
  errorSendingVerification: string;
  emailNotVerified: string;
  obviousFakeEmailError: string;
  
  // Allocation
  accountAndCreditCardRequired: string;
  insufficientAvailableBalance: string;
  maximumAvailable: string;
  processing: string;
  totalBalance: string;
  allocatedBalance: string;
  selectType: string;
  selectFrequency: string;
  notes: string;
  notesOptional: string;
  details: string;
  viewDetails: string;
  attachment: string;
  viewAttachment: string;
  creditCardInParentheses: string;
  transfer: string;
  fromAccount: string;
  toAccount: string;
  fromAccountRequired: string;
  sameAccountError: string;
  transferCreated: string;
  
  // Feedback
  giveFeedback: string;
  feedbackTitle: string;
  feedbackRatingLabel: string;
  feedbackCommentLabel: string;
  feedbackPlaceholder: string;
  feedbackSubmit: string;
  feedbackSubmitting: string;
  feedbackSuccess: string;
  feedbackError: string;
  
  // What's New Modal
  whatsNewIntro: string;
  whatsNewTransactionsTitle: string;
  whatsNewTransactions1: string;
  whatsNewTransactions2: string;
  whatsNewTransactions3: string;
  whatsNewControlsTitle: string;
  whatsNewControls1: string;
  whatsNewControls2: string;
  whatsNewControls3: string;
  whatsNewCardsTitle: string;
  whatsNewCards1: string;
  whatsNewCards2: string;
  whatsNewCards3: string;
  whatsNewRecurringTitle: string;
  whatsNewRecurring1: string;
  whatsNewRecurring2: string;
  whatsNewRecurring3: string;
  whatsNewPerformanceTitle: string;
  whatsNewPerformance1: string;
  whatsNewPerformance2: string;
  whatsNewPerformance3: string;
  whatsNewCategoriesTitle: string;
  whatsNewCategories1: string;
  whatsNewCategories2: string;
  whatsNewMigrationTitle: string;
  whatsNewMigrationText: string;
  whatsNewMigrationRecommendation: string;
  // What's New - v0.5.0

  // UI Labels
  appNameWithBeta: string;
  openMenu: string;
  closeMenu: string;
  selectMonthDescription: string;
  backToCurrentMonth: string;
  fromAccountDefault: string;
  toAccountDefault: string;
  youLabel: string;
  
  // Validation errors
  accountOrCardRequired: string;
  pleaseSplitExpense: string;
  splitSumMustEqualTotal: string;
  splitExpenseBetweenMembers: string;
  splitBetweenMembers: string;
  divideEqually: string;
  totalSplit: string;
  noAccountsAvailable: string;
  noAccountsAvailableMessage: string;
  personalAccount: string;
  myPersonalAccount: string;
  otherMemberPersonalAccount: string;
  accountToPay: string;
  totalAmount: string;
  splitInsufficientBalance: string;
  youDontHavePersonalAccounts: string;
  currentPlanSupportsUpTo: string;
  youCanInviteAnotherPerson: string;
  selectAccountOrCreateBeforeRecurring: string;
  notifications: string;
  markAllAsRead: string;
  planLimitReached: string;
  sharePersonalAccounts: string;
  sharePersonalAccountsDescription: string;
  selectPersonalAccountsToShare: string;
  inviteNewMember: string;
  inviteMemberHint: string;
  inviteCancelled: string;
  inviteSent: string;
  memberRemoved: string;
  inviteRemoved: string;
  inviteAccepted: string;
  inviteResolved: string;
  sharedHouseholdCreated: string;
  confirmRemoveMember: string;
  owner: string;
  editor: string;
  viewer: string;
  sharedAccountsCount: string;
  allAccountsShared: string;
  householdNameLabel: string;
  householdNamePlaceholder: string;
  errorSavingAccount: string;
  errorSavingBudget: string;
  errorInvitingMember: string;
  cannotInviteYourself: string;
  errorRemovingMember: string;
  errorUpdatingPermission: string;
  errorUpdatingSharedAccounts: string;
  errorCancellingInvite: string;
  errorCreatingSharedHousehold: string;
  errorDeletingHousehold: string;
  formValidationError: string;
  deleteHousehold: string;
  deleteHouseholdConfirm: string;
  deleteHouseholdDescription: string;
  householdDeleted: string;
  leaveHousehold: string;
  leaveHouseholdDescription: string;
  confirmLeaveHousehold: string;
  leftHouseholdSuccess: string;
  errorLeavingHousehold: string;
  personalAccountsSharedSuccess: string;
  personalAccountsRevoked: string;
  sharedAccountsUpdatedSuccess: string;
  noAccountsShared: string;
  permissionUpdatedSuccess: string;
  personalAccounts: string;
  noSharedAccounts: string;

  // Household selector & create
  myFinances: string;
  householdTypeIndividual: string;
  householdTypeShared: string;
  manageMembersAndSharedAccounts: string;
  manageMySharedAccounts: string;
  createSharedHousehold: string;
  creating: string;

  // Invites
  confirmCancelInvite: string;

  // Maintenance
  maintenanceInProgress: string;
  maintenanceMessage1: string;
  maintenanceMessage2: string;
  maintenanceEstimatedEnd: string;
  maintenanceTimeRemaining: string;
  maintenanceTryAgainLater: string;

  // Date picker
  selectDate: string;
  confirm: string;
  closeModal: string;

  // WhatsNew

  destructiveAction: string;
  dangerZone: string;
  typeEmailToConfirm: string;
  emailNotAvailable: string;

  noMembersFound: string;
  noBudgetForThisMonth: string;

  // Monthly Recap
  monthlyRecapTitle: string;
  monthlyRecapWelcome: string;
  monthlyRecapSubtitle: string;
  monthlyRecapSummaryTitle: string;
  monthlyRecapTransactionsCount: string;
  monthlyRecapTopCategoryTitle: string;
  monthlyRecapTransactions: string;
  monthlyRecapLargestExpenseTitle: string;
  monthlyRecapComparisonTitle: string;
  monthlyRecapQuiz: string;
  monthlyRecapQuizResultTitle: string;
  monthlyRecapQuizTopCategoryQuestion: string;
  monthlyRecapQuizOtherCategory: string;
  monthlyRecapQuizCorrect: string;
  monthlyRecapQuizIncorrect: string;
  monthlyRecapQuizTopCategoryExplanation: string;
  monthlyRecapQuizIn: string;
  monthlyRecapQuizLargestExpenseQuestion: string;
  monthlyRecapQuizLargestExpenseExplanation: string;
  monthlyRecapQuizBalanceQuestion: string;
  monthlyRecapQuizBalanceExplanation: string;
  monthlyRecapQuizCompleted: string;
  monthlyRecapQuizPerfect: string;
  monthlyRecapQuizGood: string;
  monthlyRecapQuizKeepGoing: string;
  monthlyRecapNextMonthTitle: string;
  monthlyRecapNextMonthMessage: string;
  monthlyRecapNextMonthSubtitle: string;
  monthlyRecapNavigationHint: string;
  monthlyRecapLoading: string;
  
  // Insights Widget
  insightExcellentSavingsRateTitle: string;
  insightExcellentSavingsRateDescription: string;
  insightGoodSavingsRateTitle: string;
  insightGoodSavingsRateDescription: string;
  insightLowSavingsRateTitle: string;
  insightLowSavingsRateDescription: string;
  insightNegativeSavingsRateTitle: string;
  insightNegativeSavingsRateDescription: string;
  insightIncomeIncreaseTitle: string;
  insightIncomeIncreaseDescription: string;
  insightIncomeDecreaseTitle: string;
  insightIncomeDecreaseDescription: string;
  insightExpenseIncreaseTitle: string;
  insightExpenseIncreaseDescription: string;
  insightExpenseDecreaseTitle: string;
  insightExpenseDecreaseDescription: string;
  insightDominantCategoryTitle: string;
  insightDominantCategoryDescription: string;
  insightMajorCategoryTitle: string;
  insightMajorCategoryDescription: string;
  insightStrongEmergencyFundTitle: string;
  insightStrongEmergencyFundDescription: string;
  insightDecentEmergencyFundTitle: string;
  insightDecentEmergencyFundDescription: string;
  insightCriticalNegativeBalanceTitle: string;
  insightCriticalNegativeBalanceDescription: string;
  insightHealthyGrowthTitle: string;
  insightHealthyGrowthDescription: string;
  
  // Forecast Widget
  forecastNextMonth: string;
  forecastSavingsRate: string;
  forecastExcellentMessage: string;
  forecastGoodMessage: string;
  forecastWarningMessage: string;
  forecastCriticalMessage: string;
  forecastNote: string;
}

// Note: Some language files may have missing translations. We cast through `unknown`
// to allow partial translations. Missing keys will show the key name as fallback.
const translations: Record<Locale, Translations> = {
  'pt-BR': ptBR as unknown as Translations,
  'en-US': enUS as unknown as Translations,
  'es-ES': esES as unknown as Translations,
  'ja-JP': jaJP as unknown as Translations,
  'ru-RU': ruRU as unknown as Translations,
  'zh-CN': zhCN as unknown as Translations,
  'fr-FR': frFR as unknown as Translations,
  'ar-SA': arSA as unknown as Translations,
};


interface I18nProviderProps {
  children: ReactNode;
}

/**
 * The language of the app (specs/estudo-ingles.md, phase 1): the choice saved on this device, else the browser
 * (utils/locale.ts). Only Portuguese and English are offered; the other translation files stay but are not reachable.
 * The choice is saved on the device and mirrored in <html lang>.
 */
export const I18nProvider: React.FC<I18nProviderProps> = ({ children }) => {
  const [locale, setLocaleState] = useState<AppLocale>(() => currentLocale());
  // Money, numbers and dates formatted outside React follow the same language (utils/locale.ts appLocale).
  setActiveLocale(locale);

  useEffect(() => {
    if (typeof document !== 'undefined') document.documentElement.lang = locale;
    // The fixed <title> in index.html is the English one of the link preview; the tab follows the chosen language.
    if (typeof document !== 'undefined') document.title = appText(translations[locale], 'appDocTitle');
  }, [locale]);

  // Phase 5: with a login the choice is also kept in the account (utils/accountLocale.ts), where the API reads it.
  const { currentUser } = useAuth();
  const { data: account } = useUser();
  const { mutateAsync: savePreferences } = useUpdateUserPreferences();
  const accountLocale = account?.locale ?? null;

  const keepOnDevice = useCallback((next: AppLocale) => {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Storage blocked: the choice lasts while the page is open.
    }
    setLocaleState(next);
  }, []);

  // On sign-in the account's language applies when this device has not chosen yet.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      saved = null;
    }
    const fromAccount = accountLocaleToApply({ saved, account: accountLocale, demo: isDemoActive() });
    if (fromAccount && fromAccount !== locale) {
      keepOnDevice(fromAccount);
      void queryClient.invalidateQueries();
    }
    // Only when the account's language arrives or changes, never on a choice made here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountLocale]);

  const setLocale = useCallback((next: Locale) => {
    if (!isAppLocale(next)) return;
    keepOnDevice(next);
    // Data already fetched carries texts of the old language (the demo answers in the chosen one, the API in the
    // account's): keep the choice in the account first, then fetch it again.
    void persistLocaleChoice({
      next,
      signedIn: !!currentUser,
      demo: isDemoActive(),
      account: accountLocale,
      save: (locale) => savePreferences({ locale }),
      refresh: () => queryClient.invalidateQueries(),
    });
  }, [keepOnDevice, currentUser, accountLocale, savePreferences]);

  const value = useMemo<I18nContextType>(() => ({
    locale,
    setLocale,
    t: translations[locale],
  }), [locale, setLocale]);

  return (
    <I18nContext.Provider value={value}>
      {/* Remount the screens when the language changes: texts kept in useMemo/useState are built again in the new one. */}
      <Fragment key={locale}>{children}</Fragment>
    </I18nContext.Provider>
  );
};

export { useI18n };
