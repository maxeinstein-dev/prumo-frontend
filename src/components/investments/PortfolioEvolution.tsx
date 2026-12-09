import { useInvestTx } from '../../utils/investTexts';
import { useState } from 'react';
import { usePortfolioEvolution, type PortfolioScope } from '../../hooks/api/usePortfolio';
import {
  evolutionNote,
  evolutionScale,
  periodOptions,
  pointLabel,
  readout,
  DEFAULT_PERIOD,
  type AssetClass,
  type Tone,
} from '../../utils/portfolio';
import { appLocale } from '../../utils/locale';

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
const TONE: Record<Tone, string> = { up: 'text-rc-green', down: 'text-rc-red', flat: 'text-rc-ink' };
const APPLIED = 'fill-[#257de0] dark:fill-[#338ced]';
const GAIN = 'fill-[#84b9f3] dark:fill-[#9dc8f7]';

/**
 * Block 3 of the Carteira (P29 L6): applied and capital gain per month (or per day for 30 days), one hue, dark for what
 * was applied and light for the gain, which can go below zero. Touching or hovering a bar shows its numbers below.
 */
export default function PortfolioEvolution({ scope, assetClass, money }: { scope: PortfolioScope; assetClass?: AssetClass; money: (cents: number) => string }) {
  const tx = useInvestTx();
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const [sel, setSel] = useState<number | null>(null);
  const query = usePortfolioEvolution({ ...scope, assetClass, period });
  const evo = query.data;
  const points = evo?.points ?? [];
  const chosen = sel !== null && sel < points.length ? sel : points.length - 1;

  const W = 340;
  const H = 168;
  const L = 40;
  const T = 8;
  const B = 20;
  const scale = evolutionScale(points);
  const y = (v: number) => T + ((scale.top - v) / (scale.top - scale.bottom)) * (H - T - B);
  const slot = (W - L) / Math.max(points.length, 1);
  const bw = Math.max(3, Math.min(22, slot - 3));
  const every = Math.ceil(points.length / 5);
  const short = (v: number) => (Math.abs(v) >= 100000 ? tx('invAxisThousands', { n: (v / 100000).toLocaleString(appLocale(), { maximumFractionDigits: 1 }) }) : (v / 100).toLocaleString(appLocale()));
  const r = points.length > 0 ? readout(points[chosen]!, evo!.granularity, money) : null;
  const note = evo ? evolutionNote(evo) : null;

  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="pf-evo" data-testid="portfolio-evolution">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="pf-evo" className={BLOCK_TITLE}>{tx('invEvoTitle')}</h2>
        {note && !evo?.short && <span className="text-xs text-rc-ink3">{note}</span>}
      </div>
      <div role="group" aria-label={tx('invEvoPeriod')} className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {periodOptions().map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={period === o.value}
            onClick={() => { setPeriod(o.value); setSel(null); }}
            className={`min-h-[32px] flex-none rounded-full px-3 text-xs font-semibold ${period === o.value ? 'bg-rc-accentSoft text-rc-accentInk' : 'bg-rc-card2 text-rc-ink2'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {query.isLoading ? (
        <p role="status" className="text-sm text-rc-ink2">Carregando…</p>
      ) : query.isError || !evo ? (
        <p className="text-sm text-rc-ink2">{tx('invEvoLoadFail')}</p>
      ) : points.length === 0 ? (
        <p className="text-sm text-rc-ink2">{tx('invEvoNoPosition')}</p>
      ) : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={tx('invEvoAria', { unit: evo.granularity === 'day' ? tx('invDayUnit') : tx('invMonthUnit') })}>
            {scale.ticks.map((v) => (
              <g key={v}>
                <line x1={L} x2={W} y1={y(v)} y2={y(v)} strokeWidth="1" className={v === 0 ? 'stroke-rc-ink3' : 'stroke-rc-line'} />
                <text x={L - 6} y={y(v) + 3} textAnchor="end" className="fill-rc-ink3 text-[10px]">{short(v)}</text>
              </g>
            ))}
            {points.map((p, i) => {
              const x = L + i * slot + (slot - bw) / 2;
              const up = Math.max(0, p.gainCents);
              const down = Math.min(0, p.gainCents);
              return (
                <g key={p.date}>
                  {i === chosen && <rect x={L + i * slot} y={T} width={slot} height={H - T - B} rx="4" className="fill-rc-card2" />}
                  {!p.empty && (
                    <>
                      <rect x={x} y={y(p.appliedCents)} width={bw} height={Math.max(0, y(0) - y(p.appliedCents))} rx="2" className={APPLIED} />
                      {up > 0 && <rect x={x} y={y(p.appliedCents + up)} width={bw} height={Math.max(0, y(p.appliedCents) - y(p.appliedCents + up) - 2)} rx="2" className={GAIN} />}
                      {down < 0 && <rect x={x} y={y(0) + 2} width={bw} height={Math.max(0, y(down) - y(0) - 2)} rx="2" className={GAIN} />}
                    </>
                  )}
                  <rect x={L + i * slot} y={T} width={slot} height={H - T} fill="transparent" onMouseEnter={() => setSel(i)} onClick={() => setSel(i)}>
                    <title>{pointLabel(p.date, evo.granularity)}</title>
                  </rect>
                  {(points.length - 1 - i) % every === 0 && (
                    <text x={i === points.length - 1 ? W : L + i * slot + slot / 2} y={H - 5} textAnchor={i === points.length - 1 ? 'end' : 'middle'} className="fill-rc-ink3 text-[10px]">
                      {pointLabel(p.date, evo.granularity)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          <div className="flex gap-4 text-xs text-rc-ink2">
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-[#257de0] dark:bg-[#338ced]" />{tx('invLegendInvested')}</span>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-[#84b9f3] dark:bg-[#9dc8f7]" />{tx('invLegendGain')}</span>
          </div>
          {r && (
            <div className="grid grid-cols-3 gap-2 border-t border-rc-line pt-2.5" aria-live="polite">
              <div><span className="block text-xs text-rc-ink3">{r.label} · {tx('invEvoApplied')}</span><span className="text-sm font-semibold tabular-nums text-rc-ink">{r.empty ? tx('invEvoNoPos') : r.applied}</span></div>
              <div><span className="block text-xs text-rc-ink3">{tx('invEvoGain')}</span><span className={`text-sm font-semibold tabular-nums ${TONE[r.gainTone]}`}>{r.empty ? '–' : r.gain}</span></div>
              <div><span className="block text-xs text-rc-ink3">{tx('invTotal')}</span><span className="text-sm font-semibold tabular-nums text-rc-ink">{r.empty ? '–' : r.total}</span></div>
            </div>
          )}
          {evo.short && note && <p className="text-xs text-rc-ink3">{note}</p>}
        </>
      )}
    </section>
  );
}
