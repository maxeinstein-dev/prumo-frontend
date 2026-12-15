/**
 * The map of Ajustes (P27 L7, specs/redesign-enxuto.md section 10): five entries, each with its items, and where each
 * item goes (a screen that already exists, blocks that pages/Settings.tsx already draws, or an action). Pure: no React,
 * so tests/t83_settings_entries.mts runs it under tsx (SETTINGS_MAP_MODULE points it at a changed copy).
 *
 * Nothing is deleted (rule of the plan): every block Settings.tsx showed before the lote has a place here, in exactly
 * one entry; the test reads the page and fails when a block has no entry or sits in two.
 */

import { HOME_TEXTS_PT, homeTextPt, type HomeTextKey, type HomeTx } from './homeTexts';

/** The label of an item: its Portuguese text and the key the screen translates it by. */
const L = (key: HomeTextKey) => ({ label: HOME_TEXTS_PT[key], labelKey: key });
/** The title and the description of an entry. */
const E = (title: HomeTextKey, description: HomeTextKey) => ({ title: HOME_TEXTS_PT[title], description: HOME_TEXTS_PT[description], titleKey: title, descriptionKey: description });

/** The blocks of Settings.tsx, by stable id (renderBlock in the page draws each one). */
export type SettingsBlockId =
  | 'incomeBase'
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
  /** Key of the label in utils/homeTexts.ts. */
  labelKey: HomeTextKey;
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
  /** Keys of the title and the description in utils/homeTexts.ts. */
  titleKey: HomeTextKey;
  descriptionKey: HomeTextKey;
  items: SettingsItem[];
}

export const SETTINGS_ENTRIES: readonly SettingsEntry[] = [
  {
    id: 'accounts',
    ...E('settingsEntryAccountsTitle', 'settingsEntryAccountsDescription'),
    items: [
      { id: 'accounts', ...L('settingsItemAccounts'), to: '/app/accounts' },
      { id: 'adjust-balance', ...L('settingsItemAdjustBalance'), to: '/app/accounts' },
      { id: 'cards', ...L('settingsItemCards'), to: '/app/credit-cards' },
      { id: 'goals', ...L('settingsItemGoals'), to: '/app/goals' },
    ],
  },
  {
    id: 'recurring',
    ...E('settingsEntryRecurringTitle', 'settingsEntryRecurringDescription'),
    items: [
      { id: 'recurring', ...L('settingsItemRecurring'), to: '/app/recurring' },
      { id: 'detect', ...L('settingsItemDetect'), to: '/app/recurring' },
      { id: 'categories', ...L('settingsItemCategories'), blocks: ['categories'] },
      { id: 'ceilings', ...L('settingsItemCeilings'), to: '/app/spending' },
      { id: 'income-base', ...L('settingsItemIncomeBase'), blocks: ['incomeBase'] },
      { id: 'spending-groups', ...L('settingsItemSpendingGroups'), blocks: ['spendingGroups'] },
    ],
  },
  {
    id: 'connections',
    ...E('settingsEntryConnectionsTitle', 'settingsEntryConnectionsDescription'),
    items: [
      { id: 'open-finance', ...L('settingsItemOpenFinance'), blocks: ['openFinance'] },
      { id: 'reader', ...L('settingsItemReader'), blocks: ['captureReader'] },
      { id: 'capture-rules', ...L('settingsItemCaptureRules'), blocks: ['captureRules'] },
      { id: 'devices', ...L('settingsItemDevices'), blocks: ['captureDevices'] },
      { id: 'import', ...L('settingsItemImport'), action: 'import' },
      { id: 'captures', ...L('settingsItemCaptures'), to: '/app/captures' },
    ],
  },
  {
    id: 'appearance',
    ...E('settingsEntryAppearanceTitle', 'settingsEntryAppearanceDescription'),
    items: [
      { id: 'theme', ...L('settingsItemTheme'), blocks: ['theme'] },
      { id: 'profile', ...L('settingsItemProfile'), blocks: ['profile'] },
    ],
  },
  {
    id: 'advanced',
    ...E('settingsEntryAdvancedTitle', 'settingsEntryAdvancedDescription'),
    items: [
      { id: 'diagnostics', ...L('settingsItemDiagnostics'), blocks: ['captureDiagnostics'] },
      { id: 'reset', ...L('settingsItemReset'), blocks: ['resetAccount'] },
      { id: 'delete', ...L('settingsItemDelete'), blocks: ['deleteAccount'] },
      { id: 'about', ...L('settingsItemAbout'), blocks: ['appInfo'] },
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
export function settingsPendency(input: SettingsPendingInput, tx: HomeTx = homeTextPt): Record<SettingsEntryId, string | null> {
  const banks = Number.isFinite(input.openFinanceProblems) ? Math.floor(input.openFinanceProblems) : 0;
  let connections: string | null = null;
  if (banks === 1) connections = tx('settingsPendBankOne');
  else if (banks > 1) connections = tx('settingsPendBanksOther', { count: banks });
  else if (input.readerStatus === 'error') connections = tx('settingsPendReader');
  return {
    accounts: null,
    recurring: null,
    connections,
    appearance: null,
    advanced: null,
  };
}

/** The text under the entry's title: the reason while there is a problem, the description otherwise. */
export function entryDescription(entry: Pick<SettingsEntry, 'description'> & { descriptionKey?: HomeTextKey }, reason: string | null, tx?: HomeTx): string {
  if (reason !== null) return reason;
  return tx && entry.descriptionKey ? tx(entry.descriptionKey) : entry.description;
}

/** Connections of Open Finance with a problem: the connection could not be read, or the last import lost the authorization. */
export function openFinanceProblems(items: ReadonlyArray<{ error?: string | null; lastError?: string | null }>): number {
  return items.filter((i) => !!i.error || !!i.lastError).length;
}
