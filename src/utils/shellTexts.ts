/**
 * Texts of the app shell (tab bar, "Mais" menu, desktop menu, command menu, month selector) and the network messages.
 * The same keys are in i18n/pt-BR.json and i18n/en-US.json; the other locales fall back to Portuguese here, so a missing
 * key never shows its name. Placeholders are written as {name} and filled by shellText.
 */
export const SHELL_TEXTS_PT = {
  // tabs and "Mais" items
  shellTabHome: 'Início',
  shellTabCashFlow: 'Fluxo',
  shellTabCreditCards: 'Cartões',
  shellTabTransactions: 'Extrato',
  shellTabSavings: 'Economias',
  shellMoreSpending: 'Gastos',
  shellMoreMonthClose: 'Fechamento',
  shellMorePeople: 'Pessoas',
  shellMoreSettings: 'Ajustes',

  // screen names (fallbacks when the translations carry no name of their own)
  shellScreenAccounts: 'Contas',
  shellScreenRecurring: 'Recorrências',
  shellScreenGoals: 'Metas',
  shellScreenNetWorth: 'Patrimônio',
  shellScreenInvestments: 'Investimentos',
  shellAppName: 'Prumo',

  // tab names and badges
  shellExtratoWaitingOne: 'Extrato, {count} captura esperando confirmação',
  shellExtratoWaitingOther: 'Extrato, {count} capturas esperando confirmação',
  shellBadgeAria: '{count} capturas esperando confirmação',
  shellBadgeAriaOne: '{count} captura esperando confirmação',

  // header, menus and buttons
  shellOpenMore: 'Abrir menu Mais',
  shellMainNav: 'Navegação principal',
  shellAddTransaction: 'Adicionar lançamento',
  shellMore: 'Mais',
  shellCloseMenu: 'Fechar menu',
  shellOtherScreens: 'Outras telas',
  shellLogout: 'Sair',
  shellPrevMonth: 'Mês anterior',
  shellNextMonth: 'Próximo mês',
  shellExpandMenu: 'Expandir menu',
  shellCollapseMenu: 'Colapsar menu',
  shellMonthlyRecap: 'Resumo do mês',
  shellCardImport: 'Importar a fatura deste cartão',

  // network messages (utils/networkMessages.ts)
  networkTimeout: 'O servidor demorou a responder. Ele pode estar acordando; tente de novo em instantes.',
  networkUnreachable: 'Sem conexão com o servidor.',
  networkNoResponse: 'O servidor não respondeu. Tente de novo em instantes.',
  networkServerError: 'Erro no servidor ({status}).',
  networkActionError: 'Não foi possível concluir a ação (erro {status}).',
} as const;

export type ShellTextKey = keyof typeof SHELL_TEXTS_PT;
export type ShellTextVars = Record<string, string | number>;
/** A text function: components build one from `t`, the pure helpers default to Portuguese. */
export type ShellTx = (key: ShellTextKey, vars?: ShellTextVars) => string;

export function shellText(translations: unknown, key: ShellTextKey, vars?: ShellTextVars): string {
  const value = (translations as Record<string, unknown> | null | undefined)?.[key];
  const template: string = typeof value === 'string' && value ? value : SHELL_TEXTS_PT[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** The Portuguese text function: what the pure helpers use when the caller passes none. */
export const shellTextPt: ShellTx = (key, vars) => shellText(null, key, vars);

/** Builds the text function of a component from the translations (`t` of useI18n). */
export const shellTx = (translations: unknown): ShellTx => (key, vars) => shellText(translations, key, vars);

/** The month names in Portuguese, lowercase (the English names come from Intl in utils/mobileShell). */
export const SHELL_MONTHS_PT: readonly string[] = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
