import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useOpenFinanceBalances } from '../hooks/api/useOpenFinance';
import { useAppTx } from '../utils/appTexts';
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
