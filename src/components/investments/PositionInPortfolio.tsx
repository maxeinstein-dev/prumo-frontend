import { useInvestTx } from '../../utils/investTexts';
import { useCurrency } from '../../context/CurrencyContext';
import { usePortfolio } from '../../hooks/api/usePortfolio';
import { formatCurrency } from '../../utils/format';
import { assetClassOptions, sectorOptions, sectorSuggestionView, type PositionKind, type SectorSuggestion } from '../../utils/investments';
import { CLASS_LABEL, classOf, pctText, positionRateRows, positionTaxRows, statusText, toneOf, type AssetClass, type Tone } from '../../utils/portfolio';
import { INPUT_CLS } from '../people/ui';

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const TONE: Record<Tone, string> = { up: 'text-rc-green', down: 'text-rc-red', flat: 'text-rc-ink' };

/**
 * P29 L5: where one position stands in the portfolio (variation, return, profit, its share in the portfolio and in its
 * class, and the class against the plan), and the class it is grouped by. The numbers come from GET /investments/portfolio
 * of who looks; a position of another person's account shows only its class.
 */
export default function PositionInPortfolio({
  positionId,
  kind,
  assetClass,
  busy,
  onChangeClass,
  sector,
  onChooseSector,
  sectorSuggestion,
  onConfirmSector,
}: {
  positionId: string;
  kind: PositionKind;
  assetClass: string | null;
  busy: boolean;
  onChangeClass: (assetClass: string) => void;
  /** L17: the sector of the asset; undefined while the server does not send it (the row is hidden). */
  sector?: string | null;
  onChooseSector?: () => void;
  /** L17b: the sector public data suggests; confirmed only by the user's touch. */
  sectorSuggestion?: SectorSuggestion | null;
  onConfirmSector?: (sector: string) => void;
}) {
  const tx = useInvestTx();
  // Fixed income and treasury are one sector in the portfolio: nothing to choose for them.
  const hasSectors = sector !== undefined && !!onChooseSector && sectorOptions(assetClass).length > 0;
  const suggestion = sectorSuggestionView({ sector, sectorSuggestion });
  const { baseCurrency } = useCurrency();
  const money = (cents: number) => formatCurrency(cents / 100, baseCurrency);
  // The portfolio of who looks: it carries their plan (the whole household has none).
  const query = usePortfolio({});
  const data = query.data;
  const klass = data?.groups.flatMap((g) => g.classes).find((c) => c.positions.some((x) => x.id === positionId)) ?? null;
  const x = klass?.positions.find((y) => y.id === positionId) ?? null;
  const own = data && klass ? classOf(data, klass.assetClass) : null;
  const taxRows = x && data?.hasTaxTable ? positionTaxRows(x, money) : null;
  const rateRows = x ? positionRateRows(x, money) : null;

  const figure = (label: string, value: string, tone: Tone = 'flat') => (
    <div className="min-w-0">
      <dt className="text-xs text-rc-ink3">{label}</dt>
      <dd className={`text-sm font-semibold tabular-nums ${TONE[tone]}`}>{value}</dd>
    </div>
  );

  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="inv-in-portfolio">
      <h2 id="inv-in-portfolio" className="text-xs font-semibold uppercase tracking-wide text-rc-ink3">{tx('invInPortfolioTitle')}</h2>
      {x && klass && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {figure(tx('invVariationPriceOnly'), pctText(x.variationPct, { sign: true }), toneOf(x.variationPct))}
          {figure(tx('invReturnWithIncome'), pctText(x.returnPct, { sign: true }), toneOf(x.returnPct))}
          {figure(tx('invProfit'), `${x.profitCents > 0 ? '+' : ''}${money(x.profitCents)}`, toneOf(x.profitCents))}
          {figure(tx('invIncomeWord'), money(x.incomeCents))}
          {figure(tx('invPctOfPortfolioLabel'), pctText(x.sharePct))}
          {figure(tx('invPctWithinClass', { label: CLASS_LABEL[klass.assetClass] }), pctText(x.shareInClassPct))}
        </dl>
      )}
      {taxRows && (
        <div className="space-y-1" data-testid="position-tax">
          <dl className="divide-y divide-rc-line">
            {taxRows.map((r) => (
              <div key={r.label} className="flex items-baseline justify-between gap-3 py-1.5">
                <dt className="text-xs text-rc-ink2">{r.label}</dt>
                <dd className={`text-sm font-semibold tabular-nums ${TONE[r.tone]}`}>{r.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-rc-ink3">{tx('invEstimateIrNote')}</p>
        </div>
      )}
      {rateRows && (
        <div className="space-y-1" data-testid="position-rates">
          <h3 className="text-xs font-semibold text-rc-ink2">{tx('invRateAndMaturity')}</h3>
          <dl className="divide-y divide-rc-line">
            {rateRows.rows.map((r) => (
              <div key={r.label} className="flex items-baseline justify-between gap-3 py-1.5">
                <dt className="text-xs text-rc-ink2">{r.label}</dt>
                <dd className="text-sm font-semibold tabular-nums text-rc-ink">{r.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-rc-ink3">{rateRows.note} {tx('invEstimateNotRec')}</p>
        </div>
      )}
      {own && data?.hasPlan && own.plannedPct !== null && (
        <p className="text-xs tabular-nums text-rc-ink2">
          {tx('invOwnPlanLine', { label: CLASS_LABEL[own.assetClass], share: pctText(own.sharePct), planned: own.plannedPct })}{statusText(own.status) ? ` · ${statusText(own.status)}` : ''}
        </p>
      )}
      <div>
        <label htmlFor="inv-detail-class" className="mb-1 block text-xs text-rc-ink3">{tx('invFieldAssetClass')}</label>
        <select
          id="inv-detail-class"
          className={`${INPUT_CLS} min-h-[44px]`}
          disabled={busy}
          value={assetClass ?? ''}
          onChange={(e) => e.target.value && e.target.value !== assetClass && onChangeClass(e.target.value)}
        >
          {!assetClass && <option value="">{tx('invChooseType')}</option>}
          {assetClassOptions(kind).map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {assetClass && <p className="mt-1 text-xs text-rc-ink3">{tx('invGroupedUnder', { label: CLASS_LABEL[assetClass as AssetClass] ?? assetClass })}</p>}
      </div>
      {hasSectors && (
        <div className="flex items-center justify-between gap-3 border-t border-rc-line pt-3" data-testid="position-sector">
          <div className="min-w-0">
            <p className="text-xs text-rc-ink3">{tx('invSectorWord')}</p>
            <p className={`text-sm font-semibold ${sector ? 'text-rc-ink' : 'text-rc-ink2'}`}>{sector ?? tx('invNoSector')}</p>
          </div>
          <button type="button" disabled={busy} onClick={onChooseSector} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-rc-accentInk">
            {sector ? tx('invChange') : tx('invChoose')}
          </button>
        </div>
      )}
      {hasSectors && suggestion && onConfirmSector && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-rc-card2 px-3 py-2" data-testid="position-sector-suggestion">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-rc-ink">{suggestion.text}</p>
            <p className="text-xs text-rc-ink3">{suggestion.source}; confirme se estiver certo.</p>
          </div>
          <button type="button" disabled={busy} onClick={() => onConfirmSector(suggestion.body.sector)} className="inline-flex min-h-[44px] flex-none items-center text-sm font-semibold text-rc-accentInk">
            Confirmar
          </button>
        </div>
      )}
    </section>
  );
}
