import { useInvestTx } from '../../utils/investTexts';
import { useEffect, useState } from 'react';
import { useContribution, useContributions, usePortfolio, useRatingQuestions, useStudyList } from '../../hooks/api/usePortfolio';
import { amountCents, amountInput, CLASS_LABEL, contributionHistory, contributionView, studyLinkText, type PlanClass } from '../../utils/portfolio';
import { BTN_PRIMARY, ERROR_CLS, INPUT_CLS, LINK_CLS } from '../people/ui';
import MoneyInput from '../MoneyInput';
import RatingQuestionsDialog from './RatingQuestionsDialog';
import RegisterContributionDialog from './RegisterContributionDialog';
import StudyListDialog from './StudyListDialog';

/** The types whose assets are rated (by a typed rating or by the user's questions). */
const RATED: readonly PlanClass[] = ['REAL_ESTATE_FUND', 'STOCK'];

const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
/** Wait this long after the last key before asking the server for a new split. */
const TYPING_PAUSE_MS = 400;

/**
 * "Quanto comprar" in the "Alocação planejada" sheet (P29 L16a, spec section 7): the contribution of the month, filled in
 * from the Investimentos budget, and how to split it among the types to come closer to the plan. The server computes the
 * split; this only shows it. It follows the user's plan and ratings; it is not advice.
 */
export default function ContributionSection({ householdId, owner, money }: { householdId?: string; owner?: string; money: (cents: number) => string }) {
  const tx = useInvestTx();
  const [text, setText] = useState<string | null>(null);
  const [asked, setAsked] = useState<number | undefined>(undefined);
  const typed = text === null ? undefined : amountCents(text);
  const query = useContribution({ householdId, owner }, asked);
  const portfolio = usePortfolio({ householdId, owner });
  const questions = useRatingQuestions({ householdId, owner });
  const history = useContributions({ householdId, owner });
  const [registering, setRegistering] = useState(false);
  const [asking, setAsking] = useState<PlanClass | null>(null);
  const study = useStudyList({ householdId, owner });
  const [studying, setStudying] = useState(false);

  // The first answer brings the budget: it fills the field once.
  useEffect(() => {
    if (text === null && query.data) setText(amountInput(query.data.amountCents));
  }, [query.data, text]);

  useEffect(() => {
    if (typed === undefined || typed === null) return;
    const id = setTimeout(() => setAsked(typed), TYPING_PAUSE_MS);
    return () => clearTimeout(id);
  }, [typed]);

  const d = query.data;
  const v = d ? contributionView(d, money) : null;
  return (
    <section className="space-y-3" aria-labelledby="pf-contribution">
      <h3 id="pf-contribution" className={BLOCK_TITLE}>{tx('invHowMuchToBuy')}</h3>
      {!v ? (
        <p role="status" className="text-sm text-rc-ink2">{query.isError ? tx('invContribCalcFail') : tx('invContribCalculating')}</p>
      ) : v.empty ? (
        <p className="text-sm text-rc-ink2">{v.empty}</p>
      ) : (
        <>
          <label htmlFor="pf-contribution-amount" className="block text-sm font-medium text-rc-ink">{tx('invContribLabel')}</label>
          <span className="flex items-center gap-2">
            <span className="text-sm text-rc-ink2">R$</span>
            <MoneyInput
              id="pf-contribution-amount"
              autoComplete="off"
              className={`${INPUT_CLS} min-w-0 text-right tabular-nums`}
              value={text ?? ''}
              aria-invalid={typed === null}
              aria-describedby="pf-contribution-budget"
              onValueChange={setText}
            />
          </span>
          {typed === null ? (
            <p role="alert" className={ERROR_CLS}>{tx('invAmountInvalidReais')}</p>
          ) : (
            <p id="pf-contribution-budget" className="text-xs text-rc-ink3">{v.budget}</p>
          )}
          <ul className={`divide-y divide-rc-line ${query.isFetching ? 'opacity-60' : ''}`} aria-busy={query.isFetching}>
            {v.rows.map((r) => (
              <li key={r.key} className="py-2">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-rc-ink">{r.label}</span>
                    <span className="block text-xs tabular-nums text-rc-ink3">{r.line}</span>
                    {r.detail && <span className="block text-xs text-rc-ink2">{r.detail}</span>}
                  </span>
                  <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">{r.amount}</span>
                </div>
                {r.assets.length > 0 && (
                  <ul className="mt-1 space-y-1 border-l border-rc-line pl-3">
                    {r.assets.map((a) => (
                      <li key={a.key} className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block text-sm text-rc-ink">{a.title}{a.industry && <span className="text-xs text-rc-ink3"> · {a.industry}</span>}</span>
                          <span className="block text-xs text-rc-ink3">{a.detail}</span>
                        </span>
                        <span className="flex-none text-sm tabular-nums text-rc-ink">{a.amount}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {r.leftover && <p className="mt-1 text-xs text-rc-ink3">{r.leftover}</p>}
              </li>
            ))}
          </ul>
          {v.pending && <p role="status" className="text-xs font-semibold text-rc-amber">{v.pending}</p>}
          <p className="text-xs text-rc-ink3">{v.note}</p>
          {d && d.amountCents > 0 && (
            <div className="space-y-1">
              <button type="button" className={`${BTN_PRIMARY} w-full`} onClick={() => setRegistering(true)} disabled={query.isFetching || !portfolio.data}>
                Registrar compras
              </button>
              <p className="text-xs text-rc-ink3">{tx('invContribHint')}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-x-4">
            {RATED.map((c) => {
              const n = questions.data?.classes.find((x) => x.assetClass === c)?.questions.length ?? 0;
              return (
                <button key={c} type="button" className={`${LINK_CLS} min-h-[44px]`} onClick={() => setAsking(c)}>
                  {`${tx('invQuestionsOf', { label: CLASS_LABEL[c] })}${n > 0 ? ` (${n})` : ''}`}
                </button>
              );
            })}
            <button type="button" className={`${LINK_CLS} min-h-[44px]`} onClick={() => setStudying(true)}>
              {studyLinkText(study.data?.assets.length ?? 0)}
            </button>
          </div>
          {(history.data?.length ?? 0) > 0 && (
            <div className="space-y-1">
              <h4 className={BLOCK_TITLE}>{tx('invContribCalcTitle')}</h4>
              <ul className="divide-y divide-rc-line">
                {contributionHistory(history.data!, money).map((h) => (
                  <li key={h.key} className="flex items-start justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block text-sm text-rc-ink">{h.title}</span>
                      <span className="block text-xs text-rc-ink3">{h.detail}</span>
                    </span>
                    <span className="flex-none text-sm tabular-nums text-rc-ink">{h.amount}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {registering && d && portfolio.data && (
        <RegisterContributionDialog
          householdId={householdId}
          owner={owner}
          contribution={d}
          positions={portfolio.data.groups.flatMap((g) => g.classes).flatMap((c) => c.positions)}
          onClose={() => setRegistering(false)}
        />
      )}
      {studying && <StudyListDialog householdId={householdId} owner={owner} money={money} onClose={() => setStudying(false)} />}
      {asking && (
        <RatingQuestionsDialog
          householdId={householdId}
          owner={owner}
          assetClass={asking}
          initial={questions.data?.classes.find((x) => x.assetClass === asking)?.questions ?? []}
          onClose={() => setAsking(null)}
        />
      )}
    </section>
  );
}
