import { useMemo, useState } from 'react';
import { Merge, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { useCategories, useDeleteCategory, useSetCategoryEssential } from '../../hooks/api/useCategories';
import { useToastContext } from '../../context/ToastContext';
import { useI18n } from '../../context/I18nContext';
import { getCategoryDisplayName } from '../../lib/enums';
import ConfirmModal from '../ConfirmModal';
import {
  DEFAULT_CATEGORY_COLOR,
  canMarkEssential,
  categoryFailureMessage,
  essentialRequest,
  groupCategories,
  isEssentialCategory,
  normalizeColor,
  usageLabel,
  usageOf,
  usageTotal,
} from '../../utils/categoryManager';
import type { CategoryKind, ManagedCategory } from '../../utils/categoryManager';
import { usePeopleTx } from '../../utils/peopleTexts';
import { BTN_PRIMARY, BTN_SECONDARY_SM, MUTED_CLS } from '../people/ui';
import CategoryFormDialog from './CategoryFormDialog';
import CategoryMergeDialog from './CategoryMergeDialog';

interface CategoryManagerProps {
  householdId: string | undefined;
  /** EDITOR or more; a viewer only reads. */
  canEdit: boolean;
}

const Dot = ({ color }: { color?: string | null }) => (
  <span className="inline-block h-3 w-3 rounded-full flex-shrink-0" style={{ backgroundColor: normalizeColor(color) ?? DEFAULT_CATEGORY_COLOR }} aria-hidden="true" />
);

/** The "Essencial" switch of an expense category (P39 L2): on = not a place to cut. */
const EssentialSwitch = ({ checked, label, disabled, onToggle }: { checked: boolean; label: string; disabled: boolean; onToggle: () => void }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onToggle}
    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center disabled:opacity-50"
  >
    <span className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 ${checked ? 'bg-primary-600' : 'bg-gray-200 dark:bg-gray-700'}`}>
      <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
    </span>
  </button>
);

const BADGE_CLS = 'text-xs px-2 py-0.5 rounded-full border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 font-light whitespace-nowrap';

/**
 * Settings section: system categories (read-only) and the user's own, by Receitas / Despesas, with how much each one is
 * used. Create, rename, recolour, merge into another category of the same type, delete when unused.
 */
const CategoryManager = ({ householdId, canEdit }: CategoryManagerProps) => {
  const { t } = useI18n();
  const tx = usePeopleTx();
  const { success, error: showError } = useToastContext();
  const { data: list = [], isLoading, isError } = useCategories({ householdId, includeUsage: true });
  const deleteMutation = useDeleteCategory();
  const essentialMutation = useSetCategoryEssential();
  const categories = list as ManagedCategory[];
  const systemLabel = useMemo(() => (c: ManagedCategory) => getCategoryDisplayName(c.id, t as unknown as Record<string, string>), [t]);
  const groups = useMemo(() => groupCategories(categories, systemLabel), [categories, systemLabel]);

  const [form, setForm] = useState<{ category: ManagedCategory | null; type: CategoryKind } | null>(null);
  const [mergeSource, setMergeSource] = useState<ManagedCategory | null>(null);
  const [deleting, setDeleting] = useState<ManagedCategory | null>(null);

  const toggleEssential = async (c: ManagedCategory) => {
    if (essentialMutation.isPending) return;
    try {
      await essentialMutation.mutateAsync(essentialRequest(c, !isEssentialCategory(c), householdId));
    } catch {
      showError(tx('pplCmgEssentialErr'));
    }
  };

  /** The switch of an expense category, with the label the screen reader reads (its name). */
  const essentialSwitch = (c: ManagedCategory, name: string) =>
    canMarkEssential(c) && (
      <span className="flex items-center gap-1">
        <span className={`text-xs font-light ${MUTED_CLS}`} aria-hidden="true">{tx('pplCmgEssential')}</span>
        <EssentialSwitch checked={isEssentialCategory(c)} label={tx('pplCmgEssentialOf', { name })} disabled={!canEdit || essentialMutation.isPending} onToggle={() => void toggleEssential(c)} />
      </span>
    );

  const confirmDelete = async () => {
    if (!deleting || deleteMutation.isPending) return;
    try {
      await deleteMutation.mutateAsync(deleting.id);
      success(tx('pplCmgDeleted'));
      setDeleting(null);
    } catch (err: unknown) {
      showError(categoryFailureMessage(err));
      setDeleting(null);
    }
  };

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
      <div className="flex items-start justify-between gap-3 mb-4">
        <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white flex items-center">
          <Tag className="h-5 w-5 mr-2" />
          {t.manageCategories}
        </h2>
        {canEdit && (
          <button type="button" onClick={() => setForm({ category: null, type: 'EXPENSE' })} className={`${BTN_PRIMARY} gap-2 !px-3 !py-2`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t.addCategory}
          </button>
        )}
      </div>
      <p className={`text-sm font-light mb-4 ${MUTED_CLS}`}>
        {tx('pplCmgIntro')}
      </p>

      {isLoading && <p className={`text-sm ${MUTED_CLS}`} role="status">{tx('pplCmgLoading')}</p>}
      {isError && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{tx('pplCmgErrLoad')}</p>}

      {groups.map((group) => (
        <section key={group.type} className="mb-6 last:mb-0" aria-label={group.title}>
          <h3 className={`text-sm font-medium mb-2 ${group.type === 'INCOME' ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>{group.title}</h3>
          {group.type === 'EXPENSE' && <p className={`text-xs font-light mb-2 ${MUTED_CLS}`} data-testid="category-essential-help">{tx('pplCmgEssentialHelp')}</p>}
          <ul className="space-y-2">
            {group.custom.map((c) => {
              const used = usageTotal(c.usage) > 0;
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 px-3 rounded-md border border-gray-100 dark:border-gray-800">
                  <span className="flex items-center gap-2 min-w-0">
                    <Dot color={c.color} />
                    <span className="font-light text-gray-900 dark:text-white truncate">{c.name}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`text-xs font-light ${MUTED_CLS}`}>{usageLabel(usageOf(c))}</span>
                    {essentialSwitch(c, c.name)}
                    {canEdit && (
                      <>
                        <button type="button" onClick={() => setForm({ category: c, type: c.type })} className="p-1.5 text-gray-500 hover:text-primary-600 dark:hover:text-primary-400" aria-label={tx('pplCmgEditOf', { name: c.name })} title={tx('pplCmgEdit')}>
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => setMergeSource(c)} className="p-1.5 text-gray-500 hover:text-primary-600 dark:hover:text-primary-400" aria-label={tx('pplCmgMergeOf', { name: c.name })} title={tx('pplCmgMerge')}>
                          <Merge className="h-4 w-4" />
                        </button>
                        {used ? (
                          <span className="text-xs text-gray-400 dark:text-gray-500" title={tx('pplCmgInUseTitle')}>{tx('pplCmgInUse')}</span>
                        ) : (
                          <button type="button" onClick={() => setDeleting(c)} className="p-1.5 text-gray-500 hover:text-red-600 dark:hover:text-red-400" aria-label={tx('pplCmgDeleteOf', { name: c.name })} title={tx('pplCmgDelete')}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    )}
                  </span>
                </li>
              );
            })}
            {group.custom.length === 0 && !isLoading && (
              <li className={`text-sm font-light ${MUTED_CLS}`}>{group.type === 'INCOME' ? tx('pplCmgNoneIncome') : tx('pplCmgNoneExpense')}</li>
            )}
            {group.system.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 px-3 rounded-md border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30">
                <span className="flex items-center gap-2 min-w-0">
                  <Dot color={c.color} />
                  <span className="font-light text-gray-900 dark:text-white truncate">{systemLabel(c)}</span>
                  <span className={BADGE_CLS}>{tx('pplCmgDefaultBadge')}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`text-xs font-light ${MUTED_CLS}`}>{usageLabel(usageOf(c))}</span>
                  {essentialSwitch(c, systemLabel(c))}
                </span>
              </li>
            ))}
          </ul>
          {canEdit && (
            <button type="button" onClick={() => setForm({ category: null, type: group.type })} className={`${BTN_SECONDARY_SM} mt-2 gap-1`}>
              <Plus className="h-3 w-3" aria-hidden="true" />
              {group.type === 'INCOME' ? tx('pplCmgNewIncome') : tx('pplCmgNewExpense')}
            </button>
          )}
        </section>
      ))}

      <CategoryFormDialog open={!!form} onClose={() => setForm(null)} householdId={householdId} category={form?.category ?? null}
        defaultType={form?.type ?? 'EXPENSE'} categories={categories} />
      <CategoryMergeDialog open={!!mergeSource} onClose={() => setMergeSource(null)} source={mergeSource} categories={categories} />
      <ConfirmModal
        isOpen={!!deleting}
        onClose={() => { if (!deleteMutation.isPending) setDeleting(null); }}
        onConfirm={() => void confirmDelete()}
        title={tx('pplCmgDeleteTitle')}
        message={tx('pplCmgDeleteMessage', { name: deleting?.name ?? '' })}
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
};

export default CategoryManager;
