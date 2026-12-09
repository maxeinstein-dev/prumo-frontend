import { useInvestTx } from '../../utils/investTexts';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useCurrency } from '../../context/CurrencyContext';
import { useCompareOffers } from '../../hooks/api/usePortfolio';
import { maskMoneyInput } from '../../utils/adjustBalance';
import { formatCurrency } from '../../utils/format';
import { comparisonView, emptyOffer, offersBody, OFFER_PRODUCTS, type OfferErrors, type OfferForm, type OfferProduct } from '../../utils/fixedIncomeCompare';
import { INDEXERS, type Indexer } from '../../utils/investments';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, ERROR_CLS, INPUT_CLS, LABEL_CLS, MUTED_CLS } from '../people/ui';

const FIELD = `${INPUT_CLS} min-h-[44px]`;
const INDEXER_LABEL_KEY = { CDI: 'invIdxLabelCdi', IPCA: 'invIdxLabelIpca', SELIC: 'invIdxLabelSelic', PREFIXED: 'invIdxLabelPrefixed' } as const satisfies Record<Indexer, string>;
const FIRST_AMOUNT = '100000';

/**
 * P29 L18: compare two or three fixed-income offers (spec 8b) in a sheet opened from "Nova posição", never a screen of its
 * own. The server answers the net at the maturity of each at today's CDI and IPCA; this only shows it. Not advice.
 */
export default function FixedIncomeCompareDialog({ onClose }: { onClose: () => void }) {
  const tx = useInvestTx();
  const { baseCurrency } = useCurrency();
  const money = (cents: number) => formatCurrency(cents / 100, baseCurrency);
  const compare = useCompareOffers();
  const [offers, setOffers] = useState<OfferForm[]>(() => [emptyOffer('CDB'), emptyOffer('LCI')]);
  const [amountTexts, setAmountTexts] = useState<string[]>(() => [FIRST_AMOUNT, FIRST_AMOUNT]);
  const [errors, setErrors] = useState<OfferErrors[]>([]);
  const [failed, setFailed] = useState(false);

  const setOffer = (i: number, patch: Partial<OfferForm>) => setOffers((list) => list.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  const setAmount = (i: number, text: string) => {
    setAmountTexts((list) => list.map((t, j) => (j === i ? text : t)));
    setOffer(i, { amountCents: maskMoneyInput(text).cents ?? 0 });
  };
  const add = () => {
    setOffers((list) => [...list, { ...emptyOffer('LCA'), amountCents: list[0]?.amountCents ?? 100000 }]);
    setAmountTexts((list) => [...list, list[0] ?? FIRST_AMOUNT]);
  };
  const remove = (i: number) => {
    setOffers((list) => list.filter((_, j) => j !== i));
    setAmountTexts((list) => list.filter((_, j) => j !== i));
    setErrors([]);
    compare.reset();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = offersBody(offers);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors([]);
    setFailed(false);
    try {
      await compare.mutateAsync(result.body);
    } catch {
      setFailed(true);
    }
  };

  const view = compare.data ? comparisonView(compare.data, money) : null;

  return (
    <DialogShell open onClose={onClose} canClose titleId="inv-compare-title" title={tx('invFixedCompareTitle')} widthClass="max-w-lg" zClass="z-[70]">
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className={`text-xs ${MUTED_CLS}`}>{tx('invFixedIntro')}</p>
        {offers.map((o, i) => {
          const e = errors[i] ?? {};
          return (
            <fieldset key={i} className="space-y-3 rounded-md border border-rc-line p-3" data-testid="compare-offer">
              <legend className="px-1 text-sm font-medium text-rc-ink">Oferta {i + 1}</legend>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`cmp-product-${i}`} className={LABEL_CLS}>{tx('invTypeWord')}</label>
                  <select id={`cmp-product-${i}`} className={FIELD} value={o.product} onChange={(ev) => setOffer(i, { product: ev.target.value as OfferProduct })}>
                    {OFFER_PRODUCTS.map((p) => <option key={p} value={p}>{p === 'CDB' ? 'CDB (tributado)' : `${p} (isenta)`}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={`cmp-indexer-${i}`} className={LABEL_CLS}>{tx('invCmpIndexer')}</label>
                  <select id={`cmp-indexer-${i}`} className={FIELD} value={o.indexer} onChange={(ev) => setOffer(i, { indexer: ev.target.value as Indexer })}>
                    {INDEXERS.map((x) => <option key={x} value={x}>{tx(INDEXER_LABEL_KEY[x])}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={`cmp-rate-${i}`} className={LABEL_CLS}>{tx('invRateLabel')}</label>
                  <input id={`cmp-rate-${i}`} className={FIELD} inputMode="decimal" autoComplete="off" placeholder={o.indexer === 'CDI' || o.indexer === 'SELIC' ? '110' : '6,5'} value={o.rateText} onChange={(ev) => setOffer(i, { rateText: ev.target.value })} aria-invalid={!!e.rate} />
                  {e.rate && <p className={ERROR_CLS}>{e.rate}</p>}
                </div>
                <div>
                  <label htmlFor={`cmp-months-${i}`} className={LABEL_CLS}>{tx('invTermMonths')}</label>
                  <input id={`cmp-months-${i}`} className={FIELD} inputMode="numeric" autoComplete="off" value={o.monthsText} onChange={(ev) => setOffer(i, { monthsText: ev.target.value })} aria-invalid={!!e.months} />
                  {e.months && <p className={ERROR_CLS}>{e.months}</p>}
                </div>
              </div>
              <div>
                <label htmlFor={`cmp-amount-${i}`} className={LABEL_CLS}>{tx('invAmountWord')}</label>
                <input id={`cmp-amount-${i}`} className={FIELD} inputMode="numeric" autoComplete="off" placeholder="R$ 0,00" value={maskMoneyInput(amountTexts[i] ?? '').display} onChange={(ev) => setAmount(i, ev.target.value)} aria-invalid={!!e.amount} />
                {e.amount && <p className={ERROR_CLS}>{e.amount}</p>}
              </div>
              {offers.length > 2 && <button type="button" className="min-h-[44px] text-xs text-rc-ink3 underline" onClick={() => remove(i)}>{tx('invRemoveOffer')}</button>}
            </fieldset>
          );
        })}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          {offers.length < 3 ? <button type="button" className={`${BTN_SECONDARY} min-h-[44px]`} onClick={add}>+ Oferta</button> : <span />}
          <button type="submit" className={`${BTN_PRIMARY} min-h-[44px]`} disabled={compare.isPending}>{compare.isPending ? 'Comparando…' : 'Comparar'}</button>
        </div>
        {failed && <p role="alert" className={ERROR_CLS}>{tx('invFixedCompareFail')}</p>}
        {view && (
          <div className="space-y-2" data-testid="compare-result" aria-live="polite">
            <ul className="divide-y divide-rc-line">
              {view.rows.map((r) => (
                <li key={r.title} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-rc-ink">{r.title}{r.best && <span className="ml-1.5 whitespace-nowrap rounded-full bg-rc-greenSoft px-1.5 text-[11px] font-semibold text-rc-green">{tx('invBestYield')}</span>}</span>
                    <span className="block text-xs text-rc-ink3">{r.detail}</span>
                  </span>
                  <span className={`flex-none text-sm font-semibold tabular-nums ${r.best ? 'text-rc-green' : 'text-rc-ink'}`}>{r.value}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-rc-ink3">{view.note}</p>
          </div>
        )}
      </form>
    </DialogShell>
  );
}
