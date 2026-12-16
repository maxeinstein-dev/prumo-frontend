/**
 * Texts of the Cards screen (mobile and desktop), the pay-invoice dialog and the card form. The same keys are in
 * i18n/pt-BR.json and i18n/en-US.json; the other locales fall back to Portuguese here, so a missing key never shows
 * its name. Placeholders are written as {name} and filled by cardsText.
 */
export const CARDS_TEXTS_PT = {
  // screen
  cardsTitle: 'Cartões',
  cardsEmpty: 'Nenhum cartão cadastrado ainda.',
  cardsRegister: 'Cadastrar cartão',
  cardsLoading: 'Carregando cartões…',
  cardsMoreOptionsAria: 'Mais opções do cartão',
  cardsCarouselAria: 'Seus cartões',
  cardsLimitFree: 'Limite livre',
  cardsLimit: 'Limite',
  cardsCardAria: ', limite livre {available} de {limit}',
  cardsUsageAria: 'Uso do limite: {percent}',
  cardsUsageDanger: ', acima de 90%',
  cardsUsageWarn: ', acima de 70%',
  cardsOfCount: 'Cartão {n} de {total}',

  // invoice block
  cardsInvoiceAria: 'Fatura de {month}',
  cardsInvoiceLoading: 'Carregando a fatura…',
  cardsInvoiceError: 'Não foi possível carregar a fatura deste mês.',
  cardsRetry: 'Tentar de novo',
  cardsNoInvoice: 'Sem fatura neste mês para este cartão.',
  cardsPaidCaptionLine: '{caption}; esta fatura ({amount}) está paga',
  cardsPaidWith: 'Paga com {name}',
  cardsUndoPayment: 'Desfazer pagamento',
  cardsPostedSoFar: 'Lançado até agora',
  cardsPostedAria: 'Lançado {posted}, previsto {expected}',
  cardsPostedLine: 'Lançado {amount}',
  cardsForecastWord: 'Previsto',
  cardsPurchasesAria: 'Compras da fatura',
  cardsViewPurchases: 'Ver compras',
  cardsPurchaseOne: '{count} compra',
  cardsPurchaseOther: '{count} compras',
  cardsLoadingPurchases: 'Carregando compras…',
  cardsNoPurchases: 'Nenhuma compra nesta fatura.',
  cardsLoadingShort: 'Carregando…',
  cardsLoadMorePurchases: 'Carregar mais compras',

  // next invoices
  cardsNextInvoices: 'Próximas faturas',
  cardsNextInvoicesDesc: 'Quanto as próximas faturas já comprometem.',
  cardsHowManyMonths: 'Quantos meses',
  cardsNextLoading: 'Carregando as próximas faturas…',
  cardsNextError: 'Não foi possível carregar as próximas faturas.',
  cardsNextEmpty: 'Nenhuma fatura comprometida nos próximos meses.',
  cardsMonthsGroupAria: 'Meses das próximas faturas',
  cardsInvoiceOf: 'Fatura de {month}',
  cardsInvoicesChart: 'Faturas',
  cardsCompareBelow: '{percent}% abaixo de {month}',
  cardsCompareAbove: '{percent}% acima de {month}',
  cardsCompareSame: 'Igual a {month}',
  cardsForecastExtra: '+ {amount} previstos',
  cardsDebtTotalLine: 'Dívida total {amount}',
  cardsDatesLine: 'fecha {closing} · vence {due}',
  cardsTapMonth: 'Toque num mês para ver o detalhe.',

  // options sheet
  cardsOptionsTitle: 'Opções do cartão',
  cardsNewPurchase: 'Nova compra neste cartão',
  cardsImportInvoice: 'Importar a fatura deste cartão',
  cardsReviewNoReceipt: 'Revisar lançamentos sem comprovante',
  cardsEditCard: 'Editar cartão',
  cardsNewCard: 'Novo cartão',
  cardsDeleteCard: 'Excluir cartão',
  cardsClose: 'Fechar',
  cardsLimitAndDates: 'Limite e datas',
  cardsDueDate: 'Vencimento',
  cardsClosing: 'Fechamento',
  cardsTotalLimit: 'Limite total',
  cardsLimitUsage: 'Uso do limite',
  cardsBestDay: 'Melhor dia para comprar',
  cardsNotInformed: 'Não informado',
  cardsDayN: 'dia {day}',

  // card situation (cardsMobile)
  cardsSitPaid: 'Paga',
  cardsSitClosedDue: 'Fechada · vence {date}',
  cardsSitClosed: 'Fechada',
  cardsSitOpenCloses: 'Aberta · fecha {date}',
  cardsSitOpen: 'Aberta',
  cardsSitUnknown: 'Situação indisponível',

  // invoice payment (invoicePayment)
  cardsPrevOpen: 'Faturas anteriores em aberto',
  cardsCoveredBy: 'Paga pelo pagamento da fatura de {months}',
  cardsCoveredOther: 'Paga por um pagamento de outra fatura',
  cardsAndWord: 'e',
  cardsExcess: 'Você está pagando R$ {amount} a mais do que falta. Esse valor vira crédito no cartão.',
  cardsPayInvoice: 'Pagar fatura',
  cardsDebtTotal: 'Dívida total do cartão',

  // pay dialog
  cardsPayDescription: 'Selecione a conta de onde sairá o dinheiro para pagar esta fatura de',
  cardsPaymentAccount: 'Conta de pagamento',
  cardsSelectAccount: 'Selecione uma conta',
  cardsAmount: 'Valor',
  cardsAmountHint: 'Insira o valor pago (deixe como está para pagamento total)',
  // P47 #19: the total of the invoice under the field, once another amount is typed
  cardsInvoiceTotalLine: 'Total da fatura: {amount}',
  cardsConfirmPayment: 'Confirmar pagamento',
  cardsPayAnyway: 'Pagar mesmo assim',
  cardsCancel: 'Cancelar',

  // card form
  cardsEditCreditCard: 'Editar Cartão de Crédito',
  cardsNewCreditCard: 'Novo Cartão de Crédito',
  cardsFormName: 'Nome do Cartão',
  cardsFormNamePlaceholder: 'Ex: Nubank, Inter...',
  cardsFormClosingDay: 'Dia de Fechamento',
  cardsFormClosingHint: 'Normalmente 7 dias antes do vencimento',

  // bank check
  cardsBankCheckTitle: 'Conferência com o banco',
  cardsBankCheckDesc: 'As faturas fechadas que o banco mostra pelo Open Finance ao lado da fatura do Prumo com o mesmo vencimento. Diferença acima de R$ 1 indica compra, estorno ou pagamento fora da fatura certa.',
  cardsBankDiffOne: '1 fatura diferente do banco.',
  cardsBankDiffMany: '{count} faturas diferentes do banco.',
  cardsColBill: 'Fatura',
  cardsColBank: 'Banco',
  cardsColPrumo: 'Prumo',
  cardsBankLimit: 'No banco: limite {amount}',
  cardsBankAvailable: ', disponível {amount}',
  cardsBankLimitNote: '. O banco muda o limite com o tempo; fica só como informação.',
  cardsInstallments: 'Parcelas',
  cardsInstallmentsDesc: 'Cada parcela do Prumo ao lado da mesma parcela no banco, da última fatura fechada em diante. Diferença é parcela em outro mês, cancelada no banco ou que falta no Prumo.',
  cardsEach: 'cada',
  cardsIgnore: 'Ignorar',
  cardsIgnoreConfirm: 'Ignorar esta diferença? Ela volta se o valor ou o total de parcelas do banco mudar.',
  cardsIgnoreYes: 'Ignorar',
  cardsIgnoreNo: 'Cancelar',
  cardsIgnoreFailed: 'Não foi possível ignorar agora. Tente de novo.',

  // page
  cardsPaymentNotFound: 'Não encontramos o pagamento desta fatura.',
  cardsConfirmDeleteTransaction: 'Tem certeza que deseja excluir esta transação?',
  cardsConfirmDeleteAccount: 'Tem certeza que deseja excluir esta conta?',
  cardsAddCard: 'Adicionar Cartão',
  cardsReviewShort: 'Revisar',
  cardsReviewNoReceiptButton: 'Revisar sem comprovante',
  cardsImportShort: 'Importar',
  cardsLoadMore: 'Carregar mais',
} as const;

/** Month names in Portuguese (lower case), for the 'novembro/2026' label when the language is Portuguese. */
export const CARDS_MONTH_NAMES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export type CardsTextKey = keyof typeof CARDS_TEXTS_PT;
export type CardsTextFn = (key: CardsTextKey, vars?: Record<string, string | number>) => string;

export function cardsText(translations: unknown, key: CardsTextKey, vars?: Record<string, string | number>): string {
  const value = (translations as Record<string, unknown> | null | undefined)?.[key];
  const template = typeof value === 'string' && value ? value : CARDS_TEXTS_PT[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** The text function of a translations object (the `t` of useI18n); with none, the Portuguese. */
export function makeCardsTx(translations?: unknown): CardsTextFn {
  return (key, vars) => cardsText(translations, key, vars);
}

/** The Portuguese text function, the default of the pure utilities. */
export const cardsTextPt: CardsTextFn = makeCardsTx(undefined);
