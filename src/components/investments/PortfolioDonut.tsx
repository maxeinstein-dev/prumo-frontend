import { useInvestTx } from '../../utils/investTexts';
import type { AssetClass } from '../../utils/portfolio';
import { decimalText } from '../../utils/locale';

/**
 * Colors of the asset classes (P29). One hue per class, fixed whatever the filter; checked for color blindness against
 * the card surface in both themes (dataviz validator: lightness, chroma, CVD and contrast all pass).
 */
export const CLASS_FILL: Record<AssetClass, string> = {
  TREASURY: 'bg-[#257de0] dark:bg-[#338ced]',
  FIXED_INCOME: 'bg-[#f47230] dark:bg-[#e76624]',
  REAL_ESTATE_FUND: 'bg-[#00b894] dark:bg-[#00a888]',
  STOCK: 'bg-[#6a4ce2] dark:bg-[#9887ef]',
  OTHER: 'bg-rc-ink3',
  ETF: 'bg-[#0e8fa8] dark:bg-[#2fb4cc]',
  BDR: 'bg-[#c4388c] dark:bg-[#e070b2]',
  CRYPTO: 'bg-[#b7791f] dark:bg-[#e0a63a]',
};
const CLASS_STROKE: Record<AssetClass, string> = {
  TREASURY: 'stroke-[#257de0] dark:stroke-[#338ced]',
  FIXED_INCOME: 'stroke-[#f47230] dark:stroke-[#e76624]',
  REAL_ESTATE_FUND: 'stroke-[#00b894] dark:stroke-[#00a888]',
  STOCK: 'stroke-[#6a4ce2] dark:stroke-[#9887ef]',
  OTHER: 'stroke-rc-ink3',
  ETF: 'stroke-[#0e8fa8] dark:stroke-[#2fb4cc]',
  BDR: 'stroke-[#c4388c] dark:stroke-[#e070b2]',
  CRYPTO: 'stroke-[#b7791f] dark:stroke-[#e0a63a]',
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
