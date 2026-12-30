import { investTx, useInvestTx } from '../../utils/investTexts';
import { getErrorMessage } from '../../utils/apiError';
import { errorText } from '../../utils/errorTexts';
import { useRef, useState } from 'react';
import { useAddStudyAsset, useRemoveStudyAsset, useStudyList } from '../../hooks/api/usePortfolio';
import { studyAddError, studyListView, studyTicker } from '../../utils/portfolio';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, ERROR_CLS, INPUT_CLS, LINK_CLS } from '../people/ui';
import AssetAnalysis, { RepeatNotice } from './AssetAnalysis';
import { SectorDialog } from './InvestmentDialogs';
import PositionRating from './PositionRating';

type StudyClass = 'REAL_ESTATE_FUND' | 'STOCK';
const KINDS: ReadonlyArray<{ value: StudyClass; label: string }> = [
  { value: 'REAL_ESTATE_FUND', label: 'FII' },
  { value: 'STOCK', get label() { return investTx('invStudyKindStock'); } },
];
const SEG = 'min-h-[44px] flex-1 rounded-md px-3 text-sm font-medium';

/**
 * The study list (P29 L20, spec section 8e): FIIs and stocks the user typed to weigh before buying. Each one takes "Sua
 * nota" like a held asset; with a rating it enters "Quanto comprar" marked "em estudo". They count in nothing of the
 * portfolio. The app brings no list, search or suggestion of funds: the tickers are the user's.
 */
export default function StudyListDialog({ householdId, owner, money, onClose }: { householdId?: string; owner?: string; money: (cents: number) => string; onClose: () => void }) {
  const tx = useInvestTx();
  const query = useStudyList({ householdId, owner });
  const add = useAddStudyAsset({ householdId, owner });
  const remove = useRemoveStudyAsset();
  const [open, setOpen] = useState<string | null>(null);
  const [choosingSector, setChoosingSector] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [ticker, setTicker] = useState('');
  const [kind, setKind] = useState<StudyClass>('REAL_ESTATE_FUND');
  const [name, setName] = useState('');
  const [accountId, setAccountId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const busy = add.isPending || remove.isPending;

  const v = query.data ? studyListView(query.data, money) : null;
  const opened = v?.rows.find((r) => r.positionId === open) ?? null;

  const submit = async () => {
    if (sending.current || !v) return;
    const t = studyTicker(ticker);
    if (!t.ok) return setError(t.error);
    if (v.chooseAccount && !accountId) return setError(errorText('err_STUDY_CHOOSE_ACCOUNT'));
    sending.current = true;
    setError(null);
    try {
      const created = await add.mutateAsync({ ticker: t.ticker, assetClass: kind, ...(name.trim() ? { name: name.trim() } : {}), ...(v.chooseAccount ? { accountId } : {}) });
      setAdded(created?.positionId ?? null);
      setTicker('');
      setName('');
    } catch (e) {
      setError(studyAddError(e));
    } finally {
      sending.current = false;
    }
  };

  const takeOff = async (positionId: string) => {
    setError(null);
    try {
      await remove.mutateAsync(positionId);
      setOpen(null);
    } catch (e) {
      setError(getErrorMessage(e, tx('invStudyRemoveFail')));
    }
  };

  return (
    <DialogShell open onClose={onClose} canClose={!busy} titleId="study-title" title={opened ? opened.title : tx('invStudyListTitle')} widthClass="max-w-md" zClass="z-[70]">
      {!v ? (
        <p role="status" className="text-sm text-rc-ink2">{query.isError ? tx('invStudyLoadFail') : tx('invLoadingDots')}</p>
      ) : opened ? (
        <div className="space-y-3">
          <p className="text-xs text-rc-ink3">{opened.detail} · {tx('invStudyQuote')} {opened.price}{opened.yieldText ? ` · ${opened.yieldText}` : ''}</p>
          <AssetAnalysis positionId={opened.positionId} onSetIndustry={() => setChoosingSector(true)} />
          <PositionRating positionId={opened.positionId} readOnly={false} />
          {error && <p role="alert" className={ERROR_CLS}>{error}</p>}
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className={BTN_SECONDARY} onClick={() => setOpen(null)} disabled={busy}>{tx('invStudyBackToList')}</button>
            <button type="button" className={BTN_SECONDARY} onClick={() => takeOff(opened.positionId)} disabled={busy}>
              {remove.isPending ? tx('invStudyRemoving') : tx('invStudyRemove')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {v.empty ? (
            <p className="text-sm text-rc-ink2">{v.empty}</p>
          ) : (
            <ul className="divide-y divide-rc-line">
              {v.rows.map((r) => (
                <li key={r.key}>
                  <button type="button" className="flex min-h-[44px] w-full items-start justify-between gap-3 py-2 text-left" onClick={() => setOpen(r.positionId)}>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-rc-ink">{r.title}{r.industry && <span className="text-xs font-normal text-rc-ink3"> · {r.industry}</span>}</span>
                      <span className="block text-xs text-rc-ink3">{r.detail}</span>
                      {r.yieldText && <span className="block text-xs tabular-nums text-rc-ink2">{r.yieldText}</span>}
                    </span>
                    <span className="flex-none text-sm tabular-nums text-rc-ink">{r.price}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {v.full ? (
            <p className="text-xs text-rc-ink3">{tx('invStudyFull')}</p>
          ) : (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <label htmlFor="study-ticker" className="block text-sm font-medium text-rc-ink">{tx('invAddTicker')}</label>
              <input
                id="study-ticker"
                className={`${INPUT_CLS} uppercase`}
                autoComplete="off"
                autoCapitalize="characters"
                placeholder="TEST11"
                maxLength={8}
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
              />
              <div role="radiogroup" aria-label={tx('invAssetTypeLabel')} className="flex gap-2">
                {KINDS.map((k) => (
                  <button
                    key={k.value}
                    type="button"
                    role="radio"
                    aria-checked={kind === k.value}
                    className={`${SEG} ${kind === k.value ? 'bg-rc-accent text-white' : 'bg-rc-card2 text-rc-ink2'}`}
                    onClick={() => setKind(k.value)}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <label htmlFor="study-name" className="block text-xs text-rc-ink2">{tx('invStudyNameOptional')}</label>
              <input id="study-name" className={INPUT_CLS} autoComplete="off" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
              {v.chooseAccount && (
                <>
                  <label htmlFor="study-account" className="block text-xs text-rc-ink2">{tx('invInvestmentAccount')}</label>
                  <select id="study-account" className={INPUT_CLS} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                    <option value="">{tx('invChoosePlaceholder')}</option>
                    {query.data!.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </>
              )}
              {error && <p role="alert" className={ERROR_CLS}>{error}</p>}
              {added && <RepeatNotice positionId={added} />}
              <button type="submit" className={`${BTN_PRIMARY} w-full`} disabled={busy || ticker.trim() === ''}>
                {add.isPending ? tx('invOfAdding') : tx('invStudyAddToList')}
              </button>
            </form>
          )}
          <p className="text-xs text-rc-ink3">{v.note}</p>
          <div className="flex justify-end">
            <button type="button" className={`${LINK_CLS} min-h-[44px]`} onClick={onClose} disabled={busy}>{tx('invCloseWord')}</button>
          </div>
        </div>
      )}
      {opened && choosingSector && (
        <SectorDialog
          position={{ id: opened.positionId, ticker: opened.title, name: opened.title, sector: null, assetClass: opened.assetClass }}
          onClose={() => setChoosingSector(false)}
          zClass="z-[80]"
        />
      )}
    </DialogShell>
  );
}
