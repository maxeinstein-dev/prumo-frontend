/**
 * Texts of the "Simular compra" panel (Fluxo de caixa). Same pattern as cashFlowTexts: the keys are in
 * i18n/pt-BR.json and i18n/en-US.json; a missing key falls back to Portuguese. Placeholders are written as {name}.
 */
export const PURCHASE_SIMULATOR_TEXTS_PT = {
  statementSimCloseSimulator: 'Fechar o simulador',
  statementSimClose: 'Fechar',
  statementSimTitle: 'Simular compra',
  statementSimIntro: 'Veja como os próximos meses ficam antes de comprar. Nada é salvo.',
  statementSimAmountLabel: 'Valor da compra',
  statementSimInstallments: 'Parcelas',
  statementSimInstallmentShortcuts: 'Atalhos de parcelas',
  statementSimAccountLabel: 'Cartão ou conta',
  statementSimAccountNone: 'Não informar',
  statementSimCardSuffix: '{name} (cartão)',
  statementSimAccountHint: 'Num cartão, a primeira parcela cai na fatura que o fechamento define.',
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
