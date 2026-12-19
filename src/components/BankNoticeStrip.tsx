import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ChevronRight, Inbox, Info } from 'lucide-react';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useOpenFinanceBalances } from '../hooks/api/useOpenFinance';
import { useCaptureBacklog } from '../hooks/api/useCaptures';
import { useI18n } from '../context/I18nContext';
import { useAppTx } from '../utils/appTexts';
import { captureBacklogStrip } from '../utils/homeMobile';
import { homeTx } from '../utils/homeTexts';
import { balanceNotice, type NoticeStrip } from '../utils/bankNotices';

/**
 * One strip about a number different from the bank's (P27 L8): a title, the first difference and "+N" when there are
 * more of the same kind. It is not a block of the screen (rule 1 of the spec): it sits above the blocks.
 */
export function BankNoticeStrip({
  strip,
  onOpen,
  testId,
}: {
  strip: NoticeStrip;
  onOpen: () => void;
  testId: string;
}) {
  const tx = useAppTx();
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid={testId}
      className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl bg-rc-redSoft p-3 text-left"
    >
      <AlertTriangle className="h-5 w-5 flex-none text-rc-red" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-sm text-rc-ink">
        <b className="block break-words font-semibold">{strip.title}</b>
        <span className="block break-words text-rc-ink2">{strip.subtitle}</span>
      </span>
      {strip.more > 0 && (
        <span className="flex-none rounded-full bg-rc-card px-2 py-0.5 text-xs font-semibold tabular-nums text-rc-ink" aria-label={tx('appAndMore', { count: strip.more })}>
          +{strip.more}
        </span>
      )}
      <ChevronRight className="h-4 w-4 flex-none text-rc-ink2" aria-hidden="true" />
    </button>
  );
}

/**
 * Fluxo and Extrato: the balance of an account different from the bank's (the number of both screens). One strip at a
 * time, "+N" for the others; nothing when the balances match. It opens Contas, where the balance is adjusted.
 */
export function BalanceNoticeStrip({ className = '' }: { className?: string }) {
  const navigate = useNavigate();
  const { householdId } = useDefaultHousehold();
  const query = useOpenFinanceBalances(householdId ?? undefined);
  const strip = balanceNotice(query.data ?? []);
  if (!strip) return null;
  return (
    <div className={className}>
      <BankNoticeStrip strip={strip} onOpen={() => navigate('/app/accounts')} testId="balance-notice" />
    </div>
  );
}

/**
 * P50 ticket 01: the Caixa de capturas over the limit (more than 2 days waiting, or 10 or more; the server decides).
 * One line with one number that opens the Caixa; the age of the oldest opens with the "i" (P47). Nothing under the
 * limit or with a server that does not send the backlog; it goes away by itself when a confirm or dismiss refreshes the
 * count. The Início and the Extrato draw it, on the phone and on desktop.
 */
export function CaptureBacklogStrip({ className = '' }: { className?: string }) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const hx = homeTx(t);
  const { householdId } = useDefaultHousehold();
  const query = useCaptureBacklog(householdId ?? undefined);
  const [aboutOpen, setAboutOpen] = useState(false);
  const aboutId = useId();
  const strip = captureBacklogStrip(query.data ?? null, hx);
  if (!strip) return null;
  return (
    <div className={className} data-testid="capture-backlog">
      <div className="flex items-center gap-1 rounded-2xl border border-rc-line bg-rc-card pl-3">
        <button
          type="button"
          onClick={() => navigate(strip.to)}
          data-testid="capture-backlog-open"
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 text-left text-sm text-rc-ink"
        >
          <Inbox className="h-4 w-4 flex-none text-rc-amber" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words font-medium">{strip.title}</span>
          <ChevronRight className="h-4 w-4 flex-none text-rc-ink2" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setAboutOpen((open) => !open)}
          aria-expanded={aboutOpen}
          aria-controls={aboutOpen ? aboutId : undefined}
          aria-label={hx('homeBacklogAbout')}
          data-testid="capture-backlog-info"
          className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-full text-rc-ink2"
        >
          <Info className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {aboutOpen && (
        <p id={aboutId} className="mt-1 px-3 text-xs text-rc-ink2" data-testid="capture-backlog-about">{strip.subtitle}</p>
      )}
    </div>
  );
}
