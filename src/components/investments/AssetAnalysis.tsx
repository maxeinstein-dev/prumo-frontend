import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useInvestTx } from '../../utils/investTexts';
import { useCurrency } from '../../context/CurrencyContext';
import { useToastContext } from '../../context/ToastContext';
import { formatCurrency } from '../../utils/format';
import { decimalText } from '../../utils/locale';
import { investmentErrorText } from '../../utils/investments';
import { analysisView, glossary, gordonView, premisesBody, repeatText, vacancyView, type AnalysisData } from '../../utils/analysis';
import { usePositionAnalysis, useSavePremises } from '../../hooks/api/usePortfolio';
import { useUpdatePosition } from '../../hooks/api/useInvestments';
import { usePanelInfo } from '../PanelInfo';
import { BTN_PRIMARY, ERROR_CLS, INPUT_CLS, LABEL_CLS, LINK_CLS } from '../people/ui';

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const LINK = `${LINK_CLS} inline-flex min-h-[44px] items-center`;

/**
 * Graham e Gordon 02: opening an asset says, in this order, its industry (and how many others of it the person has), what
 * to look at first with the reason and the result, and what to be careful with. The acronyms open with a tap; the range
 * of Gordon (06) is closed. It only informs. Nothing is drawn while the server does not answer (an older one).
 */
export default function AssetAnalysis({ positionId, onSetIndustry }: { positionId: string; onSetIndustry: () => void }) {
  const query = usePositionAnalysis(positionId);
  return query.data ? <Analysis d={query.data} onSetIndustry={onSetIndustry} /> : null;
}

function Analysis({ d, onSetIndustry }: { d: AnalysisData; onSetIndustry: () => void }) {
  const tx = useInvestTx();
  const { success } = useToastContext();
  const update = useUpdatePosition(d.positionId);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const v = analysisView(d);
  const info = usePanelInfo(
    <dl className="space-y-1.5" data-testid="analysis-glossary">
      {glossary(d.assetClass).map((g) => (
        <div key={g.term}>
          <dt className="inline font-semibold">{g.term}: </dt>
          <dd className="inline">{g.text}</dd>
        </div>
      ))}
    </dl>,
    tx('invAnGlossaryTitle'),
  );

  const changeType = async (analysisType: string | null) => {
    setError(null);
    try {
      await update.mutateAsync({ analysisType });
      success(tx('invAnTypeSaved'));
      setChanging(false);
    } catch (e) {
      setError(investmentErrorText(e));
    }
  };

  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="analysis-title" data-testid="asset-analysis">
      <h3 id="analysis-title" className="sr-only">{tx('invAnTitle')}</h3>
      <div>
        <p className="break-words text-sm font-semibold text-rc-ink">{v.industry}</p>
        {v.repeat && <p className="text-xs text-rc-ink2">{v.repeat}</p>}
        {!d.industry && <button type="button" className={LINK} onClick={onSetIndustry}>{tx('invAnSetIndustry')}</button>}
      </div>
      {v.first && (
        <div className="border-t border-rc-line pt-2">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 text-sm font-semibold text-rc-ink">{tx('invAnFirst', { indicator: v.first.title })}</p>
            {info.button}
          </div>
          {info.text}
          {v.first.results.map((r) => <p key={r} className="text-sm tabular-nums text-rc-ink">{r}</p>)}
          <p className="mt-1 text-xs text-rc-ink2">{v.first.why}</p>
        </div>
      )}
      {v.cautions.length > 0 && (
        <div className="rounded-lg bg-rc-card2 px-3 py-2">
          <p className="text-xs font-semibold text-rc-ink">{tx('invAnCaution')}</p>
          {v.cautions.map((c) => <p key={c} className="text-xs text-rc-ink2">{c}</p>)}
        </div>
      )}
      <VacancyLine d={d} />
      <GordonLine d={d} />
      <div className="border-t border-rc-line pt-2">
        {v.type && !changing ? (
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-xs text-rc-ink2">
              {tx('invAnTypeIs', { type: v.type.label })}{v.type.suggested ? ` (${tx('invAnSuggested')})` : ''}
            </p>
            <button type="button" className={`${LINK} flex-none`} onClick={() => setChanging(true)}>{tx('invAnChangeType')}</button>
          </div>
        ) : (
          <div className="space-y-1">
            {v.askType && <p className="text-xs text-rc-ink2">{v.askType}</p>}
            <label htmlFor="analysis-type" className={LABEL_CLS}>{tx('invAnTypeLabel')}</label>
            <select
              id="analysis-type"
              className={`${INPUT_CLS} min-h-[44px]`}
              disabled={update.isPending}
              value={v.type?.value ?? ''}
              onChange={(e) => void changeType(e.target.value || null)}
            >
              {v.type?.suggested === false ? <option value="">{tx('invAnUseSuggested')}</option> : !v.type && <option value="">{tx('invAnChooseType')}</option>}
              {v.types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {v.type && <button type="button" className={LINK} onClick={() => setChanging(false)}>{tx('invCancelLink')}</button>}
          </div>
        )}
        {error && <p role="alert" className={ERROR_CLS}>{error}</p>}
      </div>
    </section>
  );
}

/** A line closed by default: a tap opens what it holds. */
function ClosedLine({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-rc-line" data-testid={testId}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-sm font-medium text-rc-ink">
        {title}
        <ChevronDown className={`h-4 w-4 flex-none text-rc-ink3 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && children}
    </div>
  );
}

/** Graham e Gordon 07: the vacancy of a FII of properties. Only informs; the user may link a question of the rating to it. */
function VacancyLine({ d }: { d: AnalysisData }) {
  const tx = useInvestTx();
  const v = vacancyView(d);
  if (!v) return null;
  return (
    <ClosedLine title={tx('invVacTitle')} testId="vacancy">
      <div className="space-y-1">
        <p className="text-sm font-semibold tabular-nums text-rc-ink">{v.result}</p>
        {[v.empty, v.zero].filter(Boolean).map((s) => <p key={s} className="text-xs text-rc-ink2">{s}</p>)}
        <p className="text-xs text-rc-ink3">{v.criterion}</p>
      </div>
    </ClosedLine>
  );
}

/** Graham e Gordon 06: closed by default; always a range, with the premises of the user next to it. Never in the rating. */
function GordonLine({ d }: { d: AnalysisData }) {
  const tx = useInvestTx();
  const { baseCurrency } = useCurrency();
  const { success } = useToastContext();
  const save = useSavePremises(d.ownerUserId);
  const [editing, setEditing] = useState(false);
  const [risk, setRisk] = useState(d.premises ? decimalText(d.premises.riskPoints) : '');
  const [growth, setGrowth] = useState(d.premises ? decimalText(d.premises.growthPct) : '');
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const v = gordonView(d, (cents) => formatCurrency(cents / 100, baseCurrency));
  if (!v) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    const result = premisesBody(risk, growth);
    if (!result.ok) return setError(result.error);
    setError(null);
    sending.current = true;
    try {
      await save.mutateAsync(result.body);
      success(tx('invGoSaved'));
      setEditing(false);
    } catch (e) {
      setError(investmentErrorText(e));
    } finally {
      sending.current = false;
    }
  };

  return (
    <ClosedLine title={tx('invGoTitle')} testId="gordon">
      {v.state === 'ask' || editing ? (
        <form onSubmit={submit} noValidate className="space-y-2">
          <p className="text-xs text-rc-ink2">{tx('invGoAsk')}</p>
          <label htmlFor="gordon-risk" className={LABEL_CLS}>{tx('invGoRisk')}</label>
          <input id="gordon-risk" inputMode="decimal" autoComplete="off" maxLength={6} className={INPUT_CLS} value={risk} onChange={(e) => setRisk(e.target.value)} />
          <label htmlFor="gordon-growth" className={LABEL_CLS}>{tx('invGoGrowth')}</label>
          <input id="gordon-growth" inputMode="decimal" autoComplete="off" maxLength={6} className={INPUT_CLS} value={growth} onChange={(e) => setGrowth(e.target.value)} />
          {error && <p role="alert" className={ERROR_CLS}>{error}</p>}
          <button type="submit" className={`${BTN_PRIMARY} min-h-[44px]`} disabled={save.isPending}>{save.isPending ? tx('invSavingDots') : tx('invSaveWord')}</button>
          {editing && <button type="button" className={`${LINK} ml-3`} onClick={() => { setEditing(false); setError(null); }}>{tx('invCancelLink')}</button>}
        </form>
      ) : (
        <div className="space-y-1">
          {v.range ? <p className="text-sm font-semibold tabular-nums text-rc-ink">{v.range}</p> : <p className="text-xs text-rc-ink2">{tx('invGoNone')}</p>}
          {v.premises && <p className="text-xs text-rc-ink2">{v.premises}</p>}
          <p className="text-xs text-rc-ink3">{tx('invGoNote')}</p>
          <button type="button" className={LINK} onClick={() => setEditing(true)}>{tx('invGoChange')}</button>
        </div>
      )}
    </ClosedLine>
  );
}

/** Graham e Gordon 01: right after an asset enters the study list, whether the person already has others of its industry. */
export function RepeatNotice({ positionId }: { positionId: string }) {
  const query = usePositionAnalysis(positionId);
  const text = query.data ? repeatText(query.data) : null;
  return text ? <p role="status" className="text-xs text-rc-ink2">{text}</p> : null;
}
