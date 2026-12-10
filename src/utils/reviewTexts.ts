/**
 * Texts of the spending review page ("Revisão de gastos", P26). The other locales fall back to Portuguese here (like the
 * month close page), so a missing key never shows its name. Placeholders are written as {name} and filled by reviewText.
 */
export const REVIEW_TEXTS_PT = {
  reviewNavLabel: 'Revisão',
  reviewTitle: 'Revisão de gastos',
  reviewDescription: 'Onde dá para cortar neste mês, com quanto cada corte economiza. Dispense o que não serve; marque "Cancelei" no que você cortou e o app confere, mês a mês, se a cobrança sumiu mesmo.',
  reviewPrevious: 'Mês anterior',
  reviewNext: 'Próximo mês',
  reviewLoading: 'Revisando o mês…',
  reviewLoadError: 'Não foi possível revisar o mês.',
  reviewRetry: 'Tentar de novo',
  reviewPartial: 'Mês em andamento: os números ainda crescem.',
  reviewNothing: 'Nenhuma sugestão neste mês.',
  reviewHiddenCount: '{count} sugestão(ões) dispensada(s) ou já cancelada(s) não aparecem.',

  reviewYearTotal: 'Dá para economizar até {amount} por ano',
  reviewOneOffTotal: 'e conferir {amount} em cobranças avulsas',
  reviewRealizedTotal: 'Economia confirmada até agora: {amount}',

  reviewKindINCREASE: 'Categorias acima do normal',
  reviewKindFIXED: 'Fixas e assinaturas',
  reviewKindANT: 'Gasto formiga',
  reviewKindDUPLICATE: 'Possíveis cobranças em dobro',
  reviewKindNEW: 'Lugares novos',

  reviewPerYear: '{amount}/ano',
  reviewPerMonth: '{amount}/mês',
  reviewRenegotiateTitle: 'Para renegociar',
  reviewRenegotiateHint: 'Gastos essenciais, como moradia e saúde: não entram na economia, mas vale pedir um preço melhor.',
  reviewOnce: '{amount}',

  reviewDetailIncrease: '{current} no mês; média de {baseline} nos {months} meses anteriores',
  reviewDetailFixedRecurrence: '{monthly} por mês · recorrência em {account}',
  reviewDetailFixedDetected: '{monthly} por mês · cobrada em {months} meses, sem recorrência cadastrada',
  reviewDetailAnt: '{count} compras somando {total} no mês',
  reviewDetailDuplicate: '{amount} em {dates}',
  reviewDetailNew: 'Primeira vez neste lugar ({count} lançamentos)',
  reviewDetailNewOne: 'Primeira vez neste lugar',
  reviewDatesJoin: ' e ',

  reviewDismiss: 'Dispensar',
  reviewDismissed: 'Sugestão "{name}" dispensada.',
  reviewUndoDismissLabel: 'Desfazer: mostrar "{name}" de novo',
  reviewUndo: 'Desfazer',
  reviewCancelled: 'Cancelei',
  reviewDecideTitle: 'Você cancelou "{name}"?',
  reviewDecideBody: 'A partir do próximo mês fechado o app confere se a cobrança sumiu e soma a economia.',
  reviewDecideEnd: 'Encerrar também a recorrência cadastrada (para de gerar o lançamento todo mês)',
  reviewDecideConfirm: 'Sim, cancelei',
  reviewDecideCancel: 'Voltar',
  reviewDecideTooOld: 'Para marcar "Cancelei", abra um dos últimos 12 meses.',
  reviewActionError: 'Não foi possível salvar. Tente de novo.',

  reviewDecisionsTitle: 'O que você cancelou',
  reviewStatusPending: 'Aguardando o primeiro mês fechado',
  reviewStatusConfirmed: 'Confirmado: {months} meses sem a cobrança, {amount} economizados',
  reviewStatusConfirmedOne: 'Confirmado: 1 mês sem a cobrança, {amount} economizados',
  reviewStatusReturned: 'Voltou em {month} ({amount} economizados antes)',
  reviewStatusReturnedNoMonth: 'Voltou ({amount} economizados antes)',
  reviewUndoDecision: 'Desfazer',
  reviewUndoDecisionLabel: 'Desfazer o Cancelei de "{name}"',
  reviewUndoDecisionHint: 'A recorrência encerrada continua encerrada; reative em Recorrências, se precisar.',

  reviewMonthCloseLink: 'Revisar os gastos do mês',

  reviewReduce: 'Reduzir',
  reviewReduceTitle: 'Reduzir "{name}"',
  reviewReduceBody: 'Cria um orçamento para a categoria com teto abaixo da média recente. O Prumo avisa quando o gasto chegar perto.',
  reviewReducePercentLabel: 'Quanto abaixo da média',
  reviewReducePercentOption: '{percent}%',
  reviewReducePercentZero: 'Na média',
  reviewReduceLoading: 'Calculando…',
  reviewReduceSummary: 'Teto de {limit} por mês a partir de {start}: {percent}% abaixo da média de {baseline} ({months}).',
  reviewReduceSummaryZero: 'Teto de {limit} por mês a partir de {start}: a média de {baseline} ({months}).',
  reviewReduceCurrent: 'Hoje o teto é {current}; passa a ser {limit}.',
  reviewReduceHigher: 'Seu orçamento atual já é menor: {current}. Reduzir assim subiria o teto para {limit}.',
  reviewReduceLater: 'Já existe um orçamento desta categoria a partir de {month}, que passaria a valer por cima. Ajuste aquele em Orçamentos.',
  reviewReduceNoBaseline: 'Esta categoria não teve gasto nos meses anteriores, então não há média para calcular o teto. Use "Definir teto" e digite o valor.',
  reviewReduceCreate: 'Criar o orçamento',
  reviewReduceReplace: 'Trocar o teto',
  reviewReduceRaise: 'Subir o teto mesmo assim',
  reviewReduceDone: 'Orçamento de "{name}" com teto de {limit} a partir de {start}.',
  reviewReduceGoBudgets: 'Ver em Gastos',
  reviewReferenceBelow: '{percent}% abaixo do que era ({amount})',
  reviewReferenceAbove: '{percent}% acima do que era ({amount})',
  reviewReferenceSame: 'Na média do que era ({amount})',
} as const;

export type ReviewTextKey = keyof typeof REVIEW_TEXTS_PT;

export function reviewText(translations: unknown, key: ReviewTextKey, vars?: Record<string, string | number>): string {
  const value = (translations as Record<string, unknown> | null | undefined)?.[key];
  const template = typeof value === 'string' && value ? value : REVIEW_TEXTS_PT[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}
