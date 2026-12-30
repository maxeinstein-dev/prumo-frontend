import { useState, type ReactNode } from 'react';
import { useCurrency } from '../../context/CurrencyContext';
import { useI18n } from '../../context/I18nContext';
import type { SavingsGoal } from '../../types';
import { formatCurrency } from '../../utils/format';
import { maskMoneyText, moneyPlaceholder } from '../../utils/moneyField';
import { decimalText, parseMoneyInput } from '../../utils/locale';
import {
  changeText,
  headline,
  monthLabel,
  rateOf,
  retirementTargetCents,
  simulateExtra,
  simulateMonthly,
  type GoalRetirement,
  type RetirementDraft,
  type RetirementError,
} from '../../utils/retirement';
import { goalsText, type GoalsTextKey } from '../../utils/savingsGoalsTexts';
import MoneyInput from '../MoneyInput';

/**
 * The retirement goal defined by a monthly income: the sentence of the card, what opens with a tap (the amount needed, the
 * number of the month before and why it changed, the income at the current pace, the simulation) and the fields of the form.
 * The numbers come from the server; only the simulation and the form preview are computed here (utils/retirement.ts).
 */

const LABEL_CLS = 'block text-sm font-light text-gray-500 dark:text-gray-400 mb-2';
const HINT_CLS = 'mt-1 text-xs font-light text-gray-500 dark:text-gray-400';
const inputCls = (invalid = false) =>
  `block w-full px-3 py-2.5 border rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 sm:text-sm font-light tracking-tight ${
    invalid ? 'border-red-300 dark:border-red-600' : 'border-gray-200 dark:border-gray-800'
  }`;

const toCents = (amount: number): number => Math.round(amount * 100);
const centsOf = (text: string): number => toCents(parseMoneyInput(text) ?? 0);

/** 'MM/yyyy' of the goal's date (a local calendar day). */
const dateLabel = (date: Date | undefined): string => (date ? `${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}` : '');

function useGoalTexts() {
  const { t } = useI18n();
  const { baseCurrency } = useCurrency();
  return {
    gx: (key: GoalsTextKey, vars?: Record<string, string | number>) => goalsText(t, key, vars),
    money: (amount: number) => formatCurrency(amount, baseCurrency),
  };
}

/** The one sentence on the front of the card. */
export function RetirementHeadline({ goal, view }: { goal: SavingsGoal; view: GoalRetirement }) {
  const { gx, money } = useGoalTexts();
  return <span className="block text-base font-light text-gray-900 dark:text-white">{gx(...headline(view, dateLabel(goal.targetDate), money))}</span>;
}

/** What comes first: another goal, on the retirement card; or itself, on the card of the emergency reserve. */
export function GoalPriorityNote({ goal, reached }: { goal: SavingsGoal; reached: boolean }) {
  const { gx } = useGoalTexts();
  const first = goal.retirement?.priorityGoal;
  const text = goal.kind === 'EMERGENCY' && !reached ? gx('goalsEmergencyFirst') : first && !reached ? gx('goalsRetPriority', { name: first.name }) : null;
  return text && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400" data-testid="goal-priority">{text}</p>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="font-medium text-gray-500 dark:text-gray-300">{label}</dt>
      <dd className="text-right font-light text-gray-900 dark:text-white">{children}</dd>
    </div>
  );
}

export function RetirementDetail({ goal, view }: { goal: SavingsGoal; view: GoalRetirement }) {
  const { gx, money } = useGoalTexts();
  const { previous, pace } = view;
  return (
    <div className="space-y-3 text-sm" data-testid="retirement-detail">
      <dl className="space-y-2">
        <Row label={gx('goalsRetNeeded')}>{money(goal.targetAmount)}</Row>
        <Row label={gx('goalsRetHave')}>{money(goal.currentAmount)}</Row>
        {previous && <Row label={gx('goalsRetPrevious', { month: monthLabel(previous.month) })}>{money(previous.requiredMonthly)}</Row>}
      </dl>
      {previous && <p className="font-light text-gray-600 dark:text-gray-300">{gx(...changeText(previous, money))}</p>}
      {pace && (
        <div>
          <dl><Row label={gx('goalsRetPaceLabel')}>{money(pace.incomeAtDate)}</Row></dl>
          <p className={HINT_CLS}>{gx(pace.months === 1 ? 'goalsRetPaceHintOne' : 'goalsRetPaceHint', { average: money(pace.average), months: pace.months })}</p>
        </div>
      )}
      {view.monthsLeft > 0 && view.status !== 'reached' && <Simulation goal={goal} view={view} />}
      <p className={HINT_CLS}>{gx('goalsRetPremise', { rate: `${decimalText(view.realRatePct)}%` })}</p>
    </div>
  );
}

/** Nothing typed here is saved. */
function Simulation({ goal, view }: { goal: SavingsGoal; view: GoalRetirement }) {
  const { gx, money } = useGoalTexts();
  const [extra, setExtra] = useState('');
  const [monthly, setMonthly] = useState('');
  const balanceCents = toCents(goal.currentAmount);
  const withExtra = simulateExtra({ view, balanceCents, extraCents: centsOf(extra) });
  const incomeCents = simulateMonthly({ view, balanceCents, monthlyCents: centsOf(monthly) });
  const extraText =
    withExtra &&
    (withExtra.status === 'reached'
      ? gx('goalsRetSimReached')
      : withExtra.status === 'on_track'
        ? gx('goalsRetSimOnTrack')
        : gx('goalsRetSimExtraResult', { amount: money(withExtra.requiredCents / 100), less: money(withExtra.lessCents / 100) }));
  const field = (id: string, label: string, value: string, onValueChange: (text: string) => void, result: string | null) => (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-light text-gray-500 dark:text-gray-400">{label}</label>
      <MoneyInput id={id} value={value} onValueChange={onValueChange} placeholder={moneyPlaceholder()} className={inputCls()} />
      <p role="status" className="mt-1 text-sm text-gray-900 empty:hidden dark:text-white">{result}</p>
    </div>
  );
  return (
    <section aria-labelledby={`ret-sim-${goal.id}`} className="space-y-3 rounded-md bg-gray-50 p-3 dark:bg-gray-800/60">
      <div>
        <h4 id={`ret-sim-${goal.id}`} className="font-medium text-gray-700 dark:text-gray-200">{gx('goalsRetSimTitle')}</h4>
        <p className="text-xs font-light text-gray-500 dark:text-gray-400">{gx('goalsRetSimHint')}</p>
      </div>
      {field(`ret-extra-${goal.id}`, gx('goalsRetSimExtraLabel'), extra, setExtra, extraText)}
      {field(`ret-monthly-${goal.id}`, gx('goalsRetSimMonthlyLabel'), monthly, setMonthly, incomeCents === null ? null : gx('goalsRetSimMonthlyResult', { income: money(incomeCents / 100) }))}
    </section>
  );
}

const ERROR_KEY: Record<RetirementError, GoalsTextKey> = { income: 'goalsRetErrIncome', date: 'goalsRetErrDate', age: 'goalsRetErrAge', rate: 'goalsRetErrRate' };

/** The fields that replace the target, the date and the planned contribution in the form. */
export function RetirementFields({ draft, onChange, errors }: { draft: RetirementDraft; onChange: (patch: Partial<RetirementDraft>) => void; errors: RetirementError[] }) {
  const { gx, money } = useGoalTexts();
  const [incomeText, setIncomeText] = useState(() => (draft.income ? maskMoneyText(String(toCents(draft.income))) : ''));
  const rate = rateOf(draft);
  const field = (error: RetirementError, id: string, label: string, input: (props: { id: string; className: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode) => {
    const invalid = errors.includes(error);
    return (
      <div className="min-w-0">
        <label htmlFor={id} className={LABEL_CLS}>{label}</label>
        {input({ id, className: inputCls(invalid), 'aria-invalid': invalid, 'aria-describedby': invalid ? `${id}-error` : undefined })}
        {invalid && <p id={`${id}-error`} className="mt-1 text-sm text-red-600 dark:text-red-400">{gx(ERROR_KEY[error])}</p>}
      </div>
    );
  };
  return (
    <>
      {field('income', 'goal-ret-income', gx('goalsRetIncomeLabel'), (props) => (
        <MoneyInput {...props} value={incomeText} placeholder={moneyPlaceholder()} onValueChange={(text) => { setIncomeText(text); onChange({ income: parseMoneyInput(text) }); }} />
      ))}
      {field('date', 'goal-ret-month', gx('goalsRetMonthLabel'), (props) => (
        <input {...props} className={`${props.className} dark:[color-scheme:dark]`} type="month" value={draft.month ?? ''} onChange={(e) => onChange({ month: e.target.value || null })} />
      ))}
      <div className="grid grid-cols-2 items-end gap-3">
        {field('age', 'goal-ret-age', gx('goalsRetAgeLabel'), (props) => (
          <input {...props} type="text" inputMode="numeric" value={draft.ageText} onChange={(e) => onChange({ ageText: e.target.value })} />
        ))}
        {field('rate', 'goal-ret-rate', gx('goalsRetRateLabel'), (props) => (
          <input {...props} type="text" inputMode="decimal" value={draft.rateText} onChange={(e) => onChange({ rateText: e.target.value })} />
        ))}
      </div>
      <p className={HINT_CLS}>{gx('goalsRetRateHint')}</p>
      {!!draft.income && rate !== null && (
        <p className="text-xs font-light text-blue-600 dark:text-blue-400" role="status">
          {gx('goalsRetTargetPreview', { amount: money(retirementTargetCents(toCents(draft.income), rate) / 100) })}
        </p>
      )}
    </>
  );
}
