/**
 * Texts of the Início, Economias, goals toasts and Ajustes screens (and the pure helpers behind them:
 * utils/homeMobile.ts, savingsScreen.ts, settingsMap.ts). The same keys are in i18n/pt-BR.json and i18n/en-US.json; the
 * other locales fall back to Portuguese here, so a missing key never shows its name. Placeholders are written as {name}
 * and filled by homeText. The pure helpers take an optional text function and default to Portuguese (homeTextPt).
 */
export const HOME_TEXTS_PT = {
  // ---- homeMobile.ts: leftover ----
  homeHintNoIncomeNoExpense: 'Sem receita nem despesa lançadas no mês',
  homeHintNoIncome: 'Sem receita lançada no mês',
  homeHintOver: 'As despesas passam da receita em {amount}',
  homeHintEven: 'Receita e despesas do mês se igualam',
  homeHintFree: '{percent}% da receita do mês fica livre depois das despesas',
  homeTitleForecast: 'Sobra do mês',
  homeTitlePast: 'Sobra do mês',
  homeTitlePosted: 'Sobra lançada',
  homeNoteBeyond: 'A previsão não alcança {month}; o valor mostra só o que já foi lançado.',
  homeNoteIncome: '{amount} de receitas',
  homeNoteExpense: '{amount} de despesas',
  homeNoteJoin: ' e ',
  homeNoteNothingMore: 'Nada mais a vencer em {month} no fluxo de caixa',
  homeNoteIncludes: 'Inclui {parts} que ainda vão vencer em {month}',
  homeForecastUnavailable: 'A previsão não está disponível agora; o valor mostra só o que já foi lançado.',
  homeMonthWithYear: '{month} de {year}',

  // ---- homeMobile.ts: bills ----
  homeBillPaid: 'Paga',
  homeBillOverdue: 'Atrasada',
  homeBillPending: 'Pendente',
  homeBillInvoiceOverdue: 'Fatura {month} · venceu {date}',
  homeBillInvoiceDue: 'Fatura {month} · vence {date}',
  homeBillOverdueDetail: 'Venceu {date}',
  homeBillDueDetail: 'Vence {date}',
  homeBillNoDescription: 'Conta sem descrição',
  homeBillEstimatedAmount: 'valor estimado {amount}',
  homeBillA11y: '{name}, vencimento {date}, {situation}, {amount}',
  homeBillsAllPaidIn: 'Tudo pago em {month}',
  homeBillsLeftIn: 'falta pagar em {month}',
  homeLateOne: '{count} atrasada',
  homeLateOther: '{count} atrasadas',
  homePaidCounter: '{paid} de {total} pagas',
  homeBillCountOne: '{count} conta',
  homeBillCountOther: '{count} contas',
  homeDayPill: 'Dia {day}, {bills}',
  homeOverduePill: 'Atrasadas, {bills}',
  homeInvoiceToday: 'vence hoje',
  homeInvoiceTomorrow: 'vence amanhã',
  homeInvoiceDue: 'vence {date}',
  homeInvoiceOverdue: 'venceu {date}',
  homeBillsNone: 'Nenhuma conta neste mês',
  homeBillsAllPaid: 'Tudo pago, {paid} de {total}',
  homeBillsLeftTitle: 'Faltam {count}',
  homeBillsOf: 'de {total}',

  // ---- homeMobile.ts: notices ----
  homeCapturesOne: '{count} captura a confirmar',
  homeCapturesOther: '{count} capturas a confirmar',
  homeCapturesOut: '{head} · {amount} em saídas',
  homeStripCapturesSubtitle: 'Notificações do banco esperando você',
  homeStripBalanceTitle: '{account}: saldo diferente do banco',
  homeStripBalanceMore: 'O banco tem {amount} a mais que o Prumo{estimate}{pending}',
  homeStripBalanceLess: 'O banco tem {amount} a menos que o Prumo{estimate}{pending}',
  homeStripBalanceEstimate: ' (com estimativa do cofrinho)',
  homeStripBalancePending: ' · {amount} em rascunhos na caixa',
  homeStripPortfolioTitle: '{account}: carteira diferente do banco',
  homeStripCardTitle: '{account}: fatura diferente do banco',
  homeStripInstallmentsTitle: '{account}: parcelas diferentes do banco',
  homeStripAndMore: ' · e mais {count}',
  homeStripNegativeTitle: 'A conta fica negativa em {date}',
  homeStripNegativeSubtitle: 'Veja o saldo dia a dia',
  homeNoticeBankDiffs: '{count} diferenças com o banco',
  homeNoticeWarnings: '{count} avisos',
  homeNoticeSubtitle: '{title} · e mais {count}',

  // ---- homeMobile.ts: savings and watch ----
  homeSavingsAccumulated: 'Acumulado {amount}',
  homeSavingsNoGoal: 'Sem meta: o teto do orçamento Investimentos vira a meta do mês',
  homeSavingsGoalHit: 'Meta do mês batida',
  homeSavingsOfPlanned: 'guardados de {amount} planejados',
  homeWatchDuplicate: 'Possível cobrança em dobro',
  homeWatchNew: 'Lugar novo',
  homeWatchEntriesOne: '{count} lançamento',
  homeWatchEntriesOther: '{count} lançamentos',
  homeWatchOver: 'Passou {amount}',
  homeWatchOverForecast: ' · com as previsões, passa {amount}',
  homeWatchWillExceed: 'Vai passar {amount} com as previsões',
  homeWatchPaceNoFixed: '{pace}% do teto sem as fixas com {elapsed}% do mês',
  homeWatchPaceOfCap: '{percent}% do teto com {elapsed}% do mês',
  homeWatchAmounts: 'Hoje {paid} de {limit}',

  // ---- MobileHome.tsx ----
  homeScreenTitle: 'Início',
  homeLoading: 'Carregando…',
  homeMonthLoadError: 'Não foi possível carregar o mês.',
  homeRetry: 'Tentar de novo',
  homeBalancesGroup: 'Saldos por conta',
  homeMoreAccountsOne: 'Mais {count} conta',
  homeMoreAccountsOther: 'Mais {count} contas',
  homeConfirm: 'Confirmar',
  homeBillsQuestion: 'Paguei todas as contas?',
  homeSeeAll: 'Ver todas',
  homeToPay: '{amount} a pagar',
  homeAndMore: 'e mais {count}',
  homeSavingsQuestion: 'Consegui economizar?',
  homeSavingsLoadError: 'Não foi possível carregar as economias e o que olhar.',
  homeSavingsLink: 'Economias',
  homeWatchTitle: 'Para olhar',
  homeWatchLink: 'Gastos',
  homeSheetBills: 'Contas do mês',
  homeSheetNotices: 'Avisos',
  homeClose: 'Fechar',
  homeBillsCardTitle: 'Contas a pagar',
  homeDueDaysGroup: 'Dias de vencimento',
  homeAllBillsAria: 'Todas as contas',
  homeFilterAll: 'Todas',
  homeFilterOverdue: 'Atrasadas · {count}',
  homePayNowAria: 'Pagar agora {name}',
  homePayNow: 'Pagar agora',
  homePaying: 'Pagando…',
  homePayInvoiceAria: 'Pagar fatura {name}',
  homePayInvoice: 'Pagar fatura',

  // ---- MobileCreditShare.tsx ----
  homeCreditTitle: 'No cartão de crédito',
  homeCreditOfSpent: 'do que você gastou em {month}',
  homeCreditLess: 'Menos que em {month} ({percent})',
  homeCreditMore: 'Mais que em {month} ({percent})',

  // ---- savingsScreen.ts and Savings.tsx ----
  savingsTitle: 'Economias',
  savingsLoadError: 'Não foi possível carregar as economias.',
  savingsUnavailable: 'Não deu para calcular',
  savingsSavedIn: 'Guardado em {month}',
  savingsInvestments: 'Investimentos',
  savingsAccumulated: 'Acumulado',
  savingsIncomeOf: 'Renda de {month}',
  savingsReceived: 'recebidos',
  savingsConfirmedTitle: 'Economia confirmada',
  savingsReview: 'Revisão',
  savingsRowGoals: 'Metas e cofrinhos',
  savingsGoalsOne: '{count} meta',
  savingsGoalsOther: '{count} metas',
  savingsRowOther: 'Outros bens',
  savingsOtherEstimated: 'FGTS, valor estimado',
  savingsRowDebt: 'Débito a quitar',
  savingsWarnPortfolio: 'Carteira diferente do banco',
  savingsDetailEstimated: 'Valor estimado',
  savingsProfit: 'rendeu {amount}',
  savingsAssetsOne: '{count} ativo',
  savingsAssetsOther: '{count} ativos',
  savingsNote: 'Metas e cofrinhos mais investimentos. Outros bens e débito ficam de fora.',
  savingsDebtLeftOne: 'Falta 1 parcela',
  savingsDebtLeftOther: 'Faltam {count} parcelas',
  homeCardDebtLine: 'Fatura de {month} {invoice} · dívida total {total}',
  homeCardDebtTotal: 'Dívida total {total}',
  homeCardDebtToday: 'Dívida dos cartões hoje',
  homeInAccounts: 'Total nas contas',
  homeLeftoverSeeMath: 'Ver a conta',
  homeLeftoverHideMath: 'Esconder a conta',
  homeWorkIncome: 'Receitas do mês',
  homeWorkExpense: 'Despesas do mês',
  homeWorkIncomeComing: 'Receitas que ainda vão vencer',
  homeWorkExpenseComing: 'Despesas que ainda vão vencer',
  homeWorkResult: 'Sobra do mês',
  savingsRowNetWorth: 'Patrimônio',
  savingsNetWorthDetail: 'O que você tem menos o que deve, mês a mês',
  cardsDebtTitle: 'Dívida dos cartões',
  savingsExpected: 'de {amount} previstos',
  savingsLinkLinks: 'Vínculos',
  savingsLinkSimulator: 'Simulador',
  savingsLinkCalendar: 'Calendário',
  savingsCanceledIn: 'Cancelado em {month}',
  savingsCanceled: 'Cancelado',
  savingsNoChargeOne: ', {count} mês sem cobrança',
  savingsNoChargeOther: ', {count} meses sem cobrança',

  // ---- SavingsGoals.tsx ----
  savingsGoalsSaveError: 'Erro ao salvar meta',
  savingsGoalsSyncedFallback: 'Sincronizado com o saldo da conta',
  savingsGoalsLinkedFallback: 'Vinculado a uma conta de investimento. O valor atual é sincronizado automaticamente com o saldo da conta.',

  // ---- settingsMap.ts ----
  settingsEntryAccountsTitle: 'Contas e cartões',
  settingsEntryAccountsDescription: 'Contas, cartões, metas e cofrinhos',
  settingsItemAccounts: 'Contas',
  settingsItemAdjustBalance: 'Ajustar saldo',
  settingsItemCards: 'Cartões: limite, datas e janela da fatura',
  settingsItemGoals: 'Metas e cofrinhos',
  settingsEntryRecurringTitle: 'Recorrentes e tetos',
  settingsEntryRecurringDescription: 'O que se repete e quanto pode gastar',
  settingsItemRecurring: 'Recorrentes',
  settingsItemDetect: 'Detectar recorrentes',
  settingsItemCategories: 'Categorias',
  settingsItemCeilings: 'Tetos por categoria',
  settingsItemSpendingGroups: 'Grupos de gasto',
  settingsEntryConnectionsTitle: 'Conexões',
  settingsEntryConnectionsDescription: 'Bancos, leitor e importação',
  settingsItemOpenFinance: 'Open Finance',
  settingsItemReader: 'Leitor de notificações',
  settingsItemCaptureRules: 'Regras de conta das capturas',
  settingsItemDevices: 'Aparelhos vinculados',
  settingsItemImport: 'Importar planilha, OFX ou CSV',
  settingsItemCaptures: 'Capturas descartadas e em estudo',
  settingsEntryAppearanceTitle: 'Aparência e conta',
  settingsEntryAppearanceDescription: 'Tema e perfil',
  settingsItemTheme: 'Tema',
  settingsItemProfile: 'Perfil',
  settingsEntryAdvancedTitle: 'Avançado',
  settingsEntryAdvancedDescription: 'Diagnóstico e ações sem volta',
  settingsItemDiagnostics: 'Diagnóstico do leitor',
  settingsItemReset: 'Resetar a conta',
  settingsItemDelete: 'Excluir a conta',
  settingsItemAbout: 'Sobre o app',
  settingsPendBankOne: 'O banco pediu nova autorização',
  settingsPendBanksOther: '{count} bancos pedem nova autorização',
  settingsPendReader: 'O leitor de notificações não está funcionando',

  // ---- Settings.tsx ----
  settingsIncomeBaseNone: 'sem renda-base neste mês',
  settingsIncomeBase: 'renda-base {amount}',
  settingsPendingDot: 'tem pendência',
  settingsProfileUpdated: 'Perfil atualizado com sucesso',
  settingsProfileError: 'Erro ao atualizar perfil',
  settingsNotSignedIn: 'Usuário não está autenticado',
  settingsEmailMismatch: 'O e-mail digitado não corresponde ao seu e-mail.',
  settingsRequiresRecentLoginLong: 'Por favor, faça logout e login novamente antes de deletar sua conta. Isso é necessário por segurança do Firebase.',
  settingsRequiresRecentLogin: 'Por favor, faça login novamente antes de deletar sua conta',
  settingsAuthError: 'Erro de autenticação. Por favor, faça logout e login novamente.',
  settingsCancelled: 'Operação cancelada',
  settingsDeleteError: 'Erro ao deletar conta. Tente novamente.',
  settingsResetError: 'Erro ao resetar conta. Tente novamente.',
} as const;

export type HomeTextKey = keyof typeof HOME_TEXTS_PT;
export type HomeTextVars = Record<string, string | number>;
/** A text function: the screen builds one from `t`, the pure helpers default to Portuguese. */
export type HomeTx = (key: HomeTextKey, vars?: HomeTextVars) => string;

export function homeText(translations: unknown, key: HomeTextKey, vars?: HomeTextVars): string {
  const value = (translations as Record<string, unknown> | null | undefined)?.[key];
  const template: string = typeof value === 'string' && value ? value : HOME_TEXTS_PT[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** The Portuguese text function: what the pure helpers use when the caller passes none. */
export const homeTextPt: HomeTx = (key, vars) => homeText(null, key, vars);

/** Builds the text function of a screen from the translations (`t` of useI18n). */
export const homeTx = (translations: unknown): HomeTx => (key, vars) => homeText(translations, key, vars);

type CountBase = 'homeLate' | 'homeBillCount' | 'savingsGoals' | 'savingsAssets' | 'homeWatchEntries' | 'homeMoreAccounts' | 'homeCaptures' | 'savingsNoCharge';

/** "1 conta" / "2 contas": picks the `...One` or `...Other` key of a count. */
export function homeCount(tx: HomeTx, base: CountBase, count: number): string {
  return tx(`${base}${count === 1 ? 'One' : 'Other'}` as HomeTextKey, { count });
}
