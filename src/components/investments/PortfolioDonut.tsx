import { useInvestTx } from '../../utils/investTexts';
import type { AssetClass } from '../../utils/portfolio';
import { decimalText } from '../../utils/locale';

/**
 * Colors of the asset classes (P29). One hue per class, fixed whatever the filter; checked for color blindness against
 * the card surface in both themes (dataviz validator: lightness, chroma, CVD and contrast all pass).
 * P43 L3: ETF, BDR and crypto went through the same validator (checks 2 to 5, neighbours in the order of the screen) with
 * the 4 above: all pass in light; in dark the one WARN is ETF/BDR under deutan (7,7, in the 6-8 band that asks for
 * labels, which the legend and the rows have). Known limit, the same as the 4 first colors have: no 7-color set keeps
 * every pair apart (all-pairs fails for the original 4 too), e.g. amber against the orange of fixed income under
 * protan, or ETF against the teal of the FIIs in dark; the rows carry the name, so color is never the only cue.
 * tests/t163 holds the neighbours apart (normal >= 15, protan/deutan >= 6).
 */
export const CLASS_FILL: Record<AssetClass, string> = {
  TREASURY: 'bg-[#257de0] dark:bg-[#338ced]',
  FIXED_INCOME: 'bg-[#f47230] dark:bg-[#e76624]',
  REAL_ESTATE_FUND: 'bg-[#00b894] dark:bg-[#00a888]',
  STOCK: 'bg-[#6a4ce2] dark:bg-[#9887ef]',
  OTHER: 'bg-rc-ink3',
  ETF: 'bg-[#3fb8e0] dark:bg-[#1f9bb8]',
  BDR: 'bg-[#b02a7e] dark:bg-[#e060a0]',
  CRYPTO: 'bg-[#9a6a00] dark:bg-[#c98f1f]',
};
const CLASS_STROKE: Record<AssetClass, string> = {
  TREASURY: 'stroke-[#257de0] dark:stroke-[#338ced]',
  FIXED_INCOME: 'stroke-[#f47230] dark:stroke-[#e76624]',
  REAL_ESTATE_FUND: 'stroke-[#00b894] dark:stroke-[#00a888]',
  STOCK: 'stroke-[#6a4ce2] dark:stroke-[#9887ef]',
  OTHER: 'stroke-rc-ink3',
  ETF: 'stroke-[#3fb8e0] dark:stroke-[#1f9bb8]',
  BDR: 'stroke-[#b02a7e] dark:stroke-[#e060a0]',
  CRYPTO: 'stroke-[#9a6a00] dark:stroke-[#c98f1f]',
};
/** Assets inside one class: the class hue, lighter for each next asset (the order is the screen's). */
export const SHADE_OPACITY = [1, 0.7, 0.45, 0.28] as const;

export interface DonutPart {
  key: string;
  label: string;
  cents: number;
  /** The class whose hue it takes. */
  assetClass: AssetClass;
  /** Index of the shade inside the class (0 for the class itself). */
  shade: number;
}

/** A ring of the parts, with a 2 px gap between them; an empty portfolio is a plain grey ring. */
export default function PortfolioDonut({ parts, center, sub }: { parts: DonutPart[]; center: string; sub: string }) {
  const tx = useInvestTx();
  const R = 46;
  const C = 2 * Math.PI * R;
  const shown = parts.filter((p) => p.cents > 0);
  const total = shown.reduce((s, p) => s + p.cents, 0);
  let offset = 0;
  const label = shown.map((p) => `${p.label} ${decimalText(Number(((p.cents / total) * 100).toFixed(1)))}%`).join(', ');
  return (
    <svg viewBox="0 0 116 116" className="h-28 w-28 flex-none" role="img" aria-label={total > 0 ? tx('invDonutAria', { label: label }) : tx('invNothingInPortfolio')}>
      {total === 0 && <circle cx="58" cy="58" r={R} fill="none" strokeWidth="16" className="stroke-rc-card2" />}
      {shown.map((p) => {
        const len = (p.cents / total) * C;
        const gap = shown.length > 1 ? 2 : 0;
        const el = (
          <circle
            key={p.key}
            cx="58"
            cy="58"
            r={R}
            fill="none"
            strokeWidth="16"
            className={CLASS_STROKE[p.assetClass]}
            strokeOpacity={SHADE_OPACITY[Math.min(p.shade, SHADE_OPACITY.length - 1)]}
            strokeDasharray={`${Math.max(0, len - gap)} ${C}`}
            strokeDashoffset={-offset}
            transform="rotate(-90 58 58)"
          />
        );
        offset += len;
        return el;
      })}
      <text x="58" y="56" textAnchor="middle" className="fill-rc-ink text-[15px] font-bold">{center}</text>
      <text x="58" y="72" textAnchor="middle" className="fill-rc-ink3 text-[10px]">{sub}</text>
    </svg>
  );
}
