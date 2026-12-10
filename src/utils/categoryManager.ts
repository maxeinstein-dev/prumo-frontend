// Pure rules of the category manager (Settings), the merge dialog and the inline "Criar" option of the category
// combobox. No React here: the logic is tested on its own (tests/t20_categories.mts).

import { peopleTx } from './peopleTexts';

export type CategoryKind = 'INCOME' | 'EXPENSE';

export const MAX_CATEGORY_NAME = 100;
export const DEFAULT_CATEGORY_COLOR = '#64748B';
export const CUSTOM_PREFIX = 'CUSTOM:';

export interface CategoryUsage {
  transactions: number;
  recurringTransactions: number;
  budgets: number;
}

/** One row of GET /categories?includeUsage=true. */
export interface ManagedCategory {
  id: string;
  name: string;
  type: CategoryKind;
  color?: string | null;
  icon?: string | null;
  isSystem: boolean;
  /** P39 L2: an expense category the household marked "essential": left out of "Onde cortar". */
  isEssential?: boolean;
  usage?: CategoryUsage | null;
}

/** Only an expense category takes the "Essencial" switch (never an income one, nor the transfer/allocation markers). */
export function canMarkEssential(category: Pick<ManagedCategory, 'id' | 'type'>): boolean {
  return category.type === 'EXPENSE' && category.id !== 'TRANSFER' && category.id !== 'ALLOCATION';
}

export function isEssentialCategory(category: Pick<ManagedCategory, 'isEssential'>): boolean {
  return category.isEssential === true;
}

/** PUT /categories/:id/essential: the id is the system name or the custom uuid. */
export function essentialRequest(category: Pick<ManagedCategory, 'id'>, essential: boolean, householdId: string | undefined): { path: string; body: { householdId?: string; essential: boolean } } {
  return { path: `/categories/${category.id}/essential`, body: { ...(householdId ? { householdId } : {}), essential } };
}

const NO_USAGE: CategoryUsage = { transactions: 0, recurringTransactions: 0, budgets: 0 };

/** Case, accent and extra-space insensitive form of a name (the server compares names the same way). */
export function normalizeCategoryName(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function usageOf(category: ManagedCategory): CategoryUsage {
  return category.usage ?? NO_USAGE;
}

export function usageTotal(usage: CategoryUsage | null | undefined): number {
  return usage ? usage.transactions + usage.recurringTransactions + usage.budgets : 0;
}

type PluralKeys = readonly [Parameters<typeof peopleTx>[0], Parameters<typeof peopleTx>[0]];
const TX_KEYS: PluralKeys = ['pplCatTxOne', 'pplCatTxOther'];
const REC_KEYS: PluralKeys = ['pplCatRecOne', 'pplCatRecOther'];
const BUD_KEYS: PluralKeys = ['pplCatBudOne', 'pplCatBudOther'];
const plural = (n: number, keys: PluralKeys): string => peopleTx(n === 1 ? keys[0] : keys[1], { count: n });
const joinParts = (parts: string[]): string => `${parts.slice(0, -1).join(', ')}${peopleTx('pplCatAnd')}${parts[parts.length - 1]}`;

/** "12 transações, 2 recorrências e 1 orçamento" (zero parts left out); "nenhum lançamento" when all are zero. */
export function usageLabel(usage: CategoryUsage | null | undefined): string {
  const parts: string[] = [];
  if (usage?.transactions) parts.push(plural(usage.transactions, TX_KEYS));
  if (usage?.recurringTransactions) parts.push(plural(usage.recurringTransactions, REC_KEYS));
  if (usage?.budgets) parts.push(plural(usage.budgets, BUD_KEYS));
  if (parts.length === 0) return peopleTx('pplCatNoUse');
  if (parts.length === 1) return parts[0];
  return joinParts(parts);
}

export interface CategoryGroup {
  type: CategoryKind;
  title: string;
  system: ManagedCategory[];
  custom: ManagedCategory[];
}

/** Receitas first, then Despesas; each with system (by label) and custom (by name) lists. Movement markers are not listed. */
export function groupCategories(
  categories: ManagedCategory[],
  systemLabel: (category: ManagedCategory) => string,
): CategoryGroup[] {
  const byLabel = (a: ManagedCategory, b: ManagedCategory, label: (c: ManagedCategory) => string) =>
    label(a).localeCompare(label(b), 'pt-BR', { sensitivity: 'base' });
  return (['INCOME', 'EXPENSE'] as const).map((type) => ({
    type,
    title: type === 'INCOME' ? peopleTx('pplCatIncomes') : peopleTx('pplCatExpenses'),
    system: categories.filter((c) => c.isSystem && c.type === type && c.id !== 'TRANSFER' && c.id !== 'ALLOCATION').sort((a, b) => byLabel(a, b, systemLabel)),
    custom: categories.filter((c) => !c.isSystem && c.type === type).sort((a, b) => byLabel(a, b, (c) => c.name)),
  }));
}

export interface MergeTargetOption {
  /** Request field: targetCategoryId (custom) or targetSystemName (system). */
  kind: 'custom' | 'system';
  id: string;
  label: string;
}

/** Where a category can be merged into: same type, never itself; custom ones first, then the system ones. */
export function mergeTargets(
  source: ManagedCategory,
  categories: ManagedCategory[],
  systemLabel: (category: ManagedCategory) => string,
): MergeTargetOption[] {
  if (source.isSystem) return [];
  const sameType = categories.filter((c) => c.type === source.type && c.id !== source.id && c.id !== 'TRANSFER' && c.id !== 'ALLOCATION');
  const custom = sameType.filter((c) => !c.isSystem).map((c): MergeTargetOption => ({ kind: 'custom', id: c.id, label: c.name }));
  const system = sameType.filter((c) => c.isSystem).map((c): MergeTargetOption => ({ kind: 'system', id: c.id, label: systemLabel(c) }));
  const sort = (list: MergeTargetOption[]) => list.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { sensitivity: 'base' }));
  return [...sort(custom), ...sort(system)];
}

export interface MergeRequest {
  url: string;
  body: { targetCategoryId: string } | { targetSystemName: string };
}

export function buildMergeRequest(sourceId: string, target: MergeTargetOption, preview: boolean): MergeRequest {
  return {
    url: `/categories/${sourceId}/merge${preview ? '?preview=true' : ''}`,
    body: target.kind === 'custom' ? { targetCategoryId: target.id } : { targetSystemName: target.id },
  };
}

export interface MergeCounts {
  transactions: number;
  recurringTransactions: number;
  budgets: number;
  budgetsCombined: number;
}

/** "Vão para Investimentos: 12 transações, 2 recorrências e 1 orçamento." (no verb to agree in number and gender) */
export function mergePreviewSentence(counts: MergeCounts, targetLabel: string): string {
  const budgets = counts.budgets + counts.budgetsCombined;
  const parts: string[] = [];
  if (counts.transactions) parts.push(plural(counts.transactions, TX_KEYS));
  if (counts.recurringTransactions) parts.push(plural(counts.recurringTransactions, REC_KEYS));
  if (budgets) parts.push(plural(budgets, BUD_KEYS));
  if (parts.length === 0) return peopleTx('pplCatMergeNothing', { target: targetLabel });
  const list = parts.length === 1 ? parts[0] : joinParts(parts);
  return peopleTx('pplCatMergeGoes', { target: targetLabel, list });
}

/** Extra line when two monthly budgets meet in the target: their limits are added. */
export function mergeBudgetNote(counts: MergeCounts): string | null {
  if (!counts.budgetsCombined) return null;
  return counts.budgetsCombined === 1
    ? peopleTx('pplCatBudgetCombinedOne')
    : peopleTx('pplCatBudgetCombinedOther', { count: counts.budgetsCombined });
}

export interface ValidatedName {
  ok: boolean;
  name: string;
  message?: string;
}

/**
 * Checks a new or renamed name against the categories already listed (same type): empty, too long, or the same as another
 * category once case, accents and spaces are ignored. `ignoreId` is the category being renamed.
 */
export function validateCategoryName(
  raw: string,
  type: CategoryKind,
  categories: ManagedCategory[],
  systemLabel: (category: ManagedCategory) => string,
  ignoreId?: string | null,
): ValidatedName {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, name, message: peopleTx('pplCatNameRequired') };
  if (name.length > MAX_CATEGORY_NAME) return { ok: false, name, message: peopleTx('pplCatNameMax', { max: MAX_CATEGORY_NAME }) };
  const wanted = normalizeCategoryName(name);
  const clash = categories.find(
    (c) => c.type === type && c.id !== ignoreId && normalizeCategoryName(c.isSystem ? systemLabel(c) : c.name) === wanted,
  );
  if (clash) {
    return {
      ok: false,
      name,
      message: clash.isSystem
        ? peopleTx('pplCatClashSystem', { name: systemLabel(clash) })
        : peopleTx('pplCatClashCustom', { name: clash.name }),
    };
  }
  return { ok: true, name };
}

export interface ComboOption {
  value: string;
  display: string;
}

/** The "Criar “texto”" option of the combobox: offered when something was typed and no listed option has that name. */
export function createOptionFor(search: string, options: ComboOption[]): { name: string; label: string } | null {
  const name = search.replace(/\s+/g, ' ').trim();
  if (!name || name.length > MAX_CATEGORY_NAME) return null;
  const wanted = normalizeCategoryName(name);
  if (options.some((o) => o.value !== '' && normalizeCategoryName(o.display) === wanted)) return null;
  return { name, label: peopleTx('pplCatCreateOption', { name }) };
}

/** The value stored in transactions/recurrences for a custom category id. */
export function customValue(id: string): string {
  return `${CUSTOM_PREFIX}${id}`;
}

/** Message for a failed create/rename/merge/delete, by the server's error code (the texts are the user's, never raw slugs). */
export function categoryFailureMessage(error: unknown, fallback: string = peopleTx('pplCatFailDefault')): string {
  const e = error as { code?: string; status?: number; message?: string } | null;
  switch (e?.code) {
    case 'CATEGORY_NAME_TAKEN':
      return peopleTx('pplCatFailNameTaken');
    case 'CATEGORY_IN_USE':
      return peopleTx('pplCatFailInUse');
    case 'CATEGORY_MERGE_SELF':
      return peopleTx('pplCatFailMergeSelf');
    case 'CATEGORY_MERGE_TYPE_MISMATCH':
      return peopleTx('pplCatFailTypeMismatch');
    case 'CATEGORY_MERGE_BUDGET_UNRESOLVABLE':
      return peopleTx('pplCatFailBudgetUnresolvable');
    case 'CATEGORY_MERGE_SHARE_OVER_LIMIT':
      return peopleTx('pplCatFailShareOver');
    case 'CATEGORY_MERGE_TARGET_INVALID':
      return peopleTx('pplCatFailTargetInvalid');
    default:
      break;
  }
  if (e?.status === 404) return peopleTx('pplCatFail404');
  if (e?.status === 403) return peopleTx('pplCatFail403');
  return e?.message && !/^[A-Z_]+$/.test(e.message) ? e.message : fallback;
}

/** Normalizes a color typed or picked to #RRGGBB, or null when it is not one. */
export function normalizeColor(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null;
}

export const CATEGORY_COLORS = ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#14B8A6', '#3B82F6', '#6366F1', '#A855F7', '#EC4899', '#64748B'] as const;

export interface CategoryFormValues {
  name: string;
  type: CategoryKind;
  color: string | null;
}

/** What PATCH carries: only the fields that changed. null when nothing changed. */
export function buildUpdatePatch(
  original: { name: string; color?: string | null },
  next: { name: string; color: string | null },
): { name?: string; color?: string | null } | null {
  const patch: { name?: string; color?: string | null } = {};
  if (next.name !== original.name) patch.name = next.name;
  const before = normalizeColor(original.color) ?? null;
  if ((next.color ?? null) !== before) patch.color = next.color;
  return Object.keys(patch).length > 0 ? patch : null;
}
