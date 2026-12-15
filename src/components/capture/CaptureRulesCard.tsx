import { useState } from 'react';
import { usePanelInfo } from '../PanelInfo';
import { ChevronDown, Wallet } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { useToastContext } from '../../context/ToastContext';
import { useAccounts } from '../../hooks/api/useAccounts';
import { useCaptureAccountRules, useSaveCaptureAccountRules } from '../../hooks/api/useCaptures';
import { CAPTURE_APPS, CAPTURE_KINDS, captureAccountOptions, type CaptureKind } from '../../utils/captureInbox';
import {
  draftFromRules,
  isRulesDraftChanged,
  ruleKey,
  shownRulePairs,
  type RulesDraft,
} from '../../utils/captureRules';
import { captureText, type CaptureTextKey } from '../../utils/captureTexts';
import SelectCombobox from '../SelectCombobox';
import { BTN_PRIMARY, BTN_SECONDARY, ERROR_CLS, MUTED_CLS } from '../people/ui';

const KIND_TEXT: Record<CaptureKind, CaptureTextKey> = {
  CARD_PURCHASE: 'captureKindCardPurchase',
  PIX_OUT: 'captureKindPixOut',
  PIX_IN: 'captureKindPixIn',
  REFUND: 'captureKindRefund',
  SAVINGS_MOVE: 'captureKindSavingsMove',
};

const TOUCH = 'min-h-[44px]';

interface CaptureRulesCardProps {
  householdId?: string;
  /** EDITOR or more; a viewer sees the accounts and cannot change them. */
  canEdit: boolean;
}

/**
 * Settings > Capturas, accounts part: which account each (app, kind) of notification posts to. The screen edits a draft
 * that starts from the server's rules; saving sends them with PUT /captures/account-rules (see buildRulesBody).
 */
const CaptureRulesCard = ({ householdId, canEdit }: CaptureRulesCardProps) => {
  const { t } = useI18n();
  const tx = (key: CaptureTextKey, vars?: Record<string, string | number>) =>
    Object.entries(vars ?? {}).reduce((text, [name, value]) => text.split(`{${name}}`).join(String(value)), captureText(t, key));
  // P47 #15: each bank starts closed, with a summary; its selectors open with a tap
  const [openApps, setOpenApps] = useState<Set<string>>(() => new Set());
  const toggleApp = (pkg: string) => setOpenApps((prev) => {
    const next = new Set(prev);
    if (next.has(pkg)) next.delete(pkg); else next.add(pkg);
    return next;
  });
  const info = usePanelInfo(tx('captureRulesIntro'), tx('captureRulesTitle'));
  const { success, error: showError } = useToastContext();
  const rules = useCaptureAccountRules(householdId);
  const accounts = useAccounts({ householdId: householdId ?? '' });
  const save = useSaveCaptureAccountRules(householdId);

  // null: nothing edited yet, the screen shows the server's rules.
  const [draft, setDraft] = useState<RulesDraft | null>(null);
  const serverRules = rules.data ?? [];
  const current = draft ?? draftFromRules(serverRules);
  const dirty = draft !== null && isRulesDraftChanged(draft, serverRules);
  const options = captureAccountOptions(accounts.data?.accounts ?? []);

  const choose = (key: string, accountId: string) => {
    setDraft({ ...current, [key]: accountId });
  };

  const handleSave = async () => {
    if (!draft || !dirty || save.isPending) return;
    try {
      await save.mutateAsync({ draft, current: serverRules });
      setDraft(null);
      success(tx('captureRulesSaved'));
    } catch {
      showError(tx('captureRulesFailed'));
    }
  };

  const appPairs = CAPTURE_APPS.map((app) => ({
    app,
    pairs: shownRulePairs().filter((pair) => pair.package === app.package),
  }));

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6">
      <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-2 flex items-center">
        <Wallet className="h-5 w-5 mr-2" aria-hidden="true" />
        {tx('captureRulesTitle')}
        {info.button}
      </h2>
      {info.text}

      {rules.isError && <p role="alert" className={`${ERROR_CLS} mb-3`}>{tx('captureRulesLoadError')}</p>}
      {!canEdit && <p className={`text-xs font-light mb-3 ${MUTED_CLS}`}>{tx('captureRulesReadOnly')}</p>}
      {canEdit && options.length === 0 && !accounts.isPending && (
        <p className={`text-xs font-light mb-3 ${MUTED_CLS}`}>{tx('captureRulesNoAccounts')}</p>
      )}

      <div className="divide-y divide-gray-100 dark:divide-gray-800">
        {appPairs.map(({ app, pairs }) => {
          const open = openApps.has(app.package);
          const set = pairs.filter((pair) => !!current[ruleKey(pair.package, pair.kind)]).length;
          const regionId = `capture-rules-${app.package.replace(/\W/g, '-')}`;
          return (
          <section key={app.package} aria-label={app.label} className="py-1">
            <button
              type="button"
              data-testid="capture-rules-bank"
              aria-expanded={open}
              aria-controls={open ? regionId : undefined}
              onClick={() => toggleApp(app.package)}
              className={`${TOUCH} flex w-full items-center justify-between gap-2 text-left text-sm font-medium text-gray-900 dark:text-white`}
            >
              <span>{tx('captureRulesBankSummary', { app: app.label, set, total: pairs.length })}</span>
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            {open && (
            <div id={regionId} className="grid gap-4 pb-3 pt-1 sm:grid-cols-2">
              {pairs.map((pair) => {
                const key = ruleKey(pair.package, pair.kind);
                const kind = CAPTURE_KINDS.find((k) => k === pair.kind);
                return (
                  <div key={key} className="min-w-0">
                    <span className="block text-sm font-light text-gray-700 dark:text-gray-300 mb-1">
                      {kind ? tx(KIND_TEXT[kind]) : pair.kind}
                    </span>
                    <SelectCombobox
                      value={current[key] ?? ''}
                      onValueChange={(value) => choose(key, value)}
                      options={options}
                      placeholder={tx('captureRulesNoAccount')}
                      disabled={!canEdit || save.isPending || rules.isPending}
                    />
                  </div>
                );
              })}
            </div>
            )}
          </section>
          );
        })}
      </div>

      {canEdit && (
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
          {dirty && (
            <button type="button" onClick={() => setDraft(null)} disabled={save.isPending} className={`${BTN_SECONDARY} ${TOUCH} w-full sm:w-auto`}>
              {tx('captureRulesUndo')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!dirty || save.isPending}
            className={`${BTN_PRIMARY} ${TOUCH} w-full sm:w-auto`}
          >
            {save.isPending ? tx('captureRulesSaving') : tx('captureRulesSave')}
          </button>
        </div>
      )}
    </div>
  );
};

export default CaptureRulesCard;
