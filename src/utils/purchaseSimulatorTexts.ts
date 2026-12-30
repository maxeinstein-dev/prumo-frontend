/**
 * Texts of the "Simular compra" panel (Fluxo de caixa). Same pattern as cashFlowTexts: the keys are in
 * i18n/pt-BR.json and i18n/en-US.json; a missing key falls back to Portuguese. Placeholders are written as {name}.
 */
import { appLocale } from './locale';
import enUS from '../i18n/en-US.json';

export const PURCHASE_SIMULATOR_TEXTS_PT = {
  statementSimCloseSimulator: 'Fechar o simulador',
  statementSimClose: 'Fechar',
  statementSimTitle: 'Simular compra',
  statementSimIntro: 'Compare pagar à vista ou a prazo antes de comprar. Nada é salvo.',
  statementSimInstallments: 'Parcelas',
  statementSimInstallmentShortcuts: 'Atalhos de parcelas',
  statementSimAccountLabel: 'Cartão ou conta',
  statementSimAccountNone: 'Não informar',
  statementSimCardSuffix: '{name} (cartão)',
  statementSimAccountHint: 'No cartão, a primeira parcela vence com a fatura. Sem cartão, em um mês.',
  statementSimCategoryLabel: 'Categoria (opcional)',
  statementSimNoCategory: 'Sem categoria',
  statementSimOwnShareLabel: 'Vai dividir? Sua parte em % (opcional)',
  statementSimOwnShareShortcuts: 'Atalhos da sua parte',
  statementSimJustMe: 'Só eu',
  statementSimHalfHalf: 'Meio a meio',
  statementSimOwnShareHint: 'Se a compra for dividida, só a sua parte conta na parcela, na sobra e nos orçamentos que medem a sua parte.',
  statementSimFirstMonthLabel: 'Mês da primeira parcela (opcional)',
  statementSimServerError: 'Não consegui simular agora. Tente de novo.',
  statementSimSimulating: 'Simulando…',
  statementSimSubmit: 'Simular',
  statementSimResultLabel: 'Resultado da simulação',
  statementSimColMonth: 'Mês',
  statementSimColCommitted: 'Já lançado',
  statementSimColInstallment: 'Parcela',
  statementSimColTotal: 'Total',
  statementSimColLeftover: 'Sobra',
  statementSimAmountsInReais: 'Valores em reais.',
  statementSimCashLabel: 'Preço à vista',
  statementSimInstallmentAmountLabel: 'Valor da parcela',
  statementSimInstallmentAmountHint: 'Em branco, o preço à vista dividido, sem juros.',
  statementSimInstallmentsTotal: 'Total a prazo: {amount}',
  statementSimMore: 'Mais opções',
  statementSimDownPaymentLabel: 'Entrada, além das parcelas',
  statementSimCashbackLabel: 'Cashback das parcelas (%)',
  statementSimYieldLabel: 'Quanto seu dinheiro rende (% do CDI)',
  statementSimYieldHint: 'Em branco, 100% do CDI. O imposto de renda já é descontado.',
  statementSimShowMath: 'Ver a conta',
  statementSimShowMonths: 'Mês a mês',
  statementSimCeilingsTitle: 'Seus tetos de gasto',
  statementSimCeilingGeneral: 'Geral',
  statementSimColCash: 'À vista',
  statementSimColInstallments: 'A prazo',
  statementSimColCeiling: 'Teto',
  statementSimCeilingLeft: 'sobram {amount}',
  statementSimCeilingOver: 'passa {amount}',
  statementSimLeftoverNote: 'A sobra do mês não desconta os gastos do dia a dia.',
  statementSimBestCash: 'À vista é melhor: economiza {amount}.',
  statementSimBestInstallments: 'A prazo é melhor: economiza {amount}.',
  statementSimBestEither: 'Tanto faz: a diferença é de {amount}.',
  statementSimFitsCash: 'À vista é o que cabe.',
  statementSimFitsInstallments: 'A prazo é o que cabe.',
  statementSimFitsNone: 'Nenhuma das duas cabe agora.',
  statementSimWhyCash: 'A prazo custa {extra} a mais, e o rendimento do dinheiro guardado cobre só {gain}.',
  statementSimWhyCashNoYield: 'A prazo custa {extra} a mais.',
  statementSimWhyCovered: 'A prazo custa {extra} a mais, mas o rendimento do dinheiro guardado cobre {gain}.',
  statementSimWhySamePrice: 'O preço é o mesmo, e o dinheiro rende {gain} enquanto você paga.',
  statementSimWhyCheaper: 'A prazo já custa {less} a menos, e o dinheiro ainda rende {gain}.',
  statementSimWhyTie: 'À vista, você não compromete os próximos meses.',
  statementSimMissCash: 'À vista economizaria {savings}, mas faltariam {short} na conta.',
  statementSimMissCashTie: 'O custo é quase o mesmo, e à vista faltariam {short} na conta.',
  statementSimMissInstallments: 'A prazo economizaria {savings}, mas faltariam {short} na conta.',
  statementSimMissInstallmentsTie: 'O custo é quase o mesmo, e a prazo faltariam {short} na conta.',
  statementSimMissBoth: 'Faltariam {short} à vista. A prazo, a conta ficaria negativa em {date}.',
  statementSimAlreadyNegative: 'Sua conta já ficaria negativa em {date}, mesmo sem a compra.',
  statementSimEveryday: 'Já desconta {amount} por mês de gastos do dia a dia, a sua média dos últimos {months} meses. É uma estimativa.',
  statementSimEverydayOne: 'Já desconta {amount} por mês de gastos do dia a dia, a sua média do último mês. É uma estimativa.',
  statementSimEverydayNone: 'Não conta mercado, comida e outros gastos do dia a dia: não há gastos passados para calcular a média.',
  statementSimNoAccount: 'Não encontrei uma conta para conferir se a compra cabe: a resposta compara só o custo.',
  statementSimLineTotal: 'Total a prazo',
  statementSimLineDown: 'Entrada, já no total',
  statementSimLineCashback: 'Cashback',
  statementSimLineYield: 'Rendimento do dinheiro guardado',
  statementSimLineToday: 'A prazo, em dinheiro de hoje',
  statementSimLineInterest: 'Juro embutido nas parcelas',
  statementSimLineMyYield: 'Seu dinheiro rende',
  statementSimLineFirstDue: 'Primeira parcela',
  statementSimLineOwnSavings: 'Sua parte da economia',
  statementSimPerMonth: '{percent}% ao mês',
  statementSimNoteCheck: 'Conferi o saldo da conta até {date}, sem contar o dinheiro guardado em metas e cofrinhos.',
  statementSimNoteYield: 'Rendimento: {percent}% do CDI de hoje, já sem o IR.',
  statementSimNoteNoYield: 'Sem CDI guardado no app, a conta não considera rendimento.',
  statementSimNoteWhole: 'Na compra dividida, o valor inteiro sai da sua conta; nos tetos, conta só a sua parte.',
} as const;

export type PurchaseSimulatorTextKey = keyof typeof PURCHASE_SIMULATOR_TEXTS_PT;

export function purchaseSimulatorText(
  translations: unknown,
  key: PurchaseSimulatorTextKey,
  vars?: Record<string, string | number>,
): string {
  const value = (translations as Record<string, unknown> | null | undefined)?.[key];
  const template = typeof value === 'string' && value ? value : PURCHASE_SIMULATOR_TEXTS_PT[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** For pure utilities with no hook: the text in the language in effect. */
export function simTx(key: PurchaseSimulatorTextKey, vars?: Record<string, string | number>): string {
  return purchaseSimulatorText(appLocale() === 'en-US' ? enUS : null, key, vars);
}
