/**
 * The map of Ajustes (P27 L7, specs/redesign-enxuto.md section 10): five entries, each with its items, and where each
 * item goes (a screen that already exists, blocks that pages/Settings.tsx already draws, or an action). Pure: no React,
 * so tests/t83_settings_entries.mts runs it under tsx (SETTINGS_MAP_MODULE points it at a changed copy).
 *
 * Nothing is deleted (rule of the plan): every block Settings.tsx showed before the lote has a place here, in exactly
 * one entry; the test reads the page and fails when a block has no entry or sits in two.
 */

/** The blocks of Settings.tsx, by stable id (renderBlock in the page draws each one). */
export type SettingsBlockId =
  | 'profile'
  | 'theme'
  | 'captureDiagnostics'
  | 'captureRules'
  | 'captureReader'
  | 'captureDevices'
  | 'openFinance'
  | 'categories'
  | 'spendingGroups'
  | 'resetAccount'
  | 'deleteAccount'
  | 'appInfo';

export type SettingsEntryId = 'accounts' | 'recurring' | 'connections' | 'appearance' | 'advanced';

/** What an item does besides opening a screen or blocks: the import dialog. */
export type SettingsAction = 'import';

export interface SettingsItem {
  id: string;
  label: string;
  /** Opens this screen (a route that keeps working). */
  to?: string;
  /** Shows these blocks in place, under the item. */
  blocks?: SettingsBlockId[];
  action?: SettingsAction;
}

export interface SettingsEntry {
  id: SettingsEntryId;
  title: string;
  description: string;
  items: SettingsItem[];
}

export const SETTINGS_ENTRIES: readonly SettingsEntry[] = [
  {
    id: 'accounts',
    title: 'Contas e cartões',
    description: 'Contas, cartões, metas e cofrinhos',
    items: [
      { id: 'accounts', label: 'Contas', to: '/app/accounts' },
      { id: 'adjust-balance', label: 'Ajustar saldo', to: '/app/accounts' },
      { id: 'cards', label: 'Cartões: limite, datas e janela da fatura', to: '/app/credit-cards' },
      { id: 'goals', label: 'Metas e cofrinhos', to: '/app/goals' },
    ],
  },
  {
    id: 'recurring',
    title: 'Recorrentes e tetos',
    description: 'O que se repete e quanto pode gastar',
    items: [
      { id: 'recurring', label: 'Recorrentes', to: '/app/recurring' },
      { id: 'detect', label: 'Detectar recorrentes', to: '/app/recurring' },
      { id: 'categories', label: 'Categorias', blocks: ['categories'] },
      { id: 'ceilings', label: 'Tetos por categoria', to: '/app/spending' },
      { id: 'spending-groups', label: 'Grupos de gasto', blocks: ['spendingGroups'] },
    ],
  },
  {
    id: 'connections',
    title: 'Conexões',
    description: 'Bancos, leitor e importação',
    items: [
      { id: 'open-finance', label: 'Open Finance', blocks: ['openFinance'] },
      { id: 'reader', label: 'Leitor de notificações', blocks: ['captureReader'] },
      { id: 'capture-rules', label: 'Regras de conta das capturas', blocks: ['captureRules'] },
      { id: 'devices', label: 'Aparelhos vinculados', blocks: ['captureDevices'] },
      { id: 'import', label: 'Importar planilha, OFX ou CSV', action: 'import' },
      { id: 'captures', label: 'Capturas descartadas e em estudo', to: '/app/captures' },
    ],
  },
  {
    id: 'appearance',
    title: 'Aparência e conta',
    description: 'Tema e perfil',
    items: [
      { id: 'theme', label: 'Tema', blocks: ['theme'] },
      { id: 'profile', label: 'Perfil', blocks: ['profile'] },
    ],
  },
  {
    id: 'advanced',
    title: 'Avançado',
    description: 'Diagnóstico e ações sem volta',
    items: [
      { id: 'diagnostics', label: 'Diagnóstico do leitor', blocks: ['captureDiagnostics'] },
      { id: 'reset', label: 'Resetar a conta', blocks: ['resetAccount'] },
      { id: 'delete', label: 'Excluir a conta', blocks: ['deleteAccount'] },
      { id: 'about', label: 'Sobre o app', blocks: ['appInfo'] },
    ],
  },
];

/** The entry that holds a block, or null for an id the map does not know. */
export function entryOfBlock(block: string): SettingsEntryId | null {
  const hit = SETTINGS_ENTRIES.find((e) => e.items.some((i) => (i.blocks as readonly string[] | undefined)?.includes(block)));
  return hit ? hit.id : null;
}

/* ---------- ponto de pendência ---------- */

export type ReaderStatus = 'ok' | 'attention' | 'error';

export interface SettingsPendingInput {
  /** Open Finance connections that could not be read or need a new authorization. */
  openFinanceProblems: number;
  /** Health of the notification reader (the Android app only); null when unknown or in the browser. */
  readerStatus: ReaderStatus | null;
}

/** The short reason of each entry that has a problem; null where there is none (no dot, the description stays). */
export function settingsPendency(input: SettingsPendingInput): Record<SettingsEntryId, string | null> {
  const banks = Number.isFinite(input.openFinanceProblems) ? Math.floor(input.openFinanceProblems) : 0;
  let connections: string | null = null;
  if (banks === 1) connections = 'O banco pediu nova autorização';
  else if (banks > 1) connections = `${banks} bancos pedem nova autorização`;
  else if (input.readerStatus === 'error') connections = 'O leitor de notificações não está funcionando';
  return {
    accounts: null,
    recurring: null,
    connections,
    appearance: null,
    advanced: null,
  };
}

/** The text under the entry's title: the reason while there is a problem, the description otherwise. */
export function entryDescription(entry: Pick<SettingsEntry, 'description'>, reason: string | null): string {
  return reason ?? entry.description;
}

/** Connections of Open Finance with a problem: the connection could not be read, or the last import lost the authorization. */
export function openFinanceProblems(items: ReadonlyArray<{ error?: string | null; lastError?: string | null }>): number {
  return items.filter((i) => !!i.error || !!i.lastError).length;
}
