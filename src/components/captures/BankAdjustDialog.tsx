import { useEffect, useState } from 'react';
import { Landmark } from 'lucide-react';
import { DialogShell, BTN_PRIMARY, BTN_SECONDARY, ERROR_CLS, MUTED_CLS, NOTICE_BOX_CLS } from '../people/ui';
import { useI18n } from '../../context/I18nContext';
import { useToastContext } from '../../context/ToastContext';
import { useApplyCaptureAdjust } from '../../hooks/api/useCaptures';
import { useInstallmentPlan } from '../../hooks/api/useInstallmentPlan';
import { useAppTx } from '../../utils/appTexts';
import { adjustAction, adjustPlanRequest, applyAdjustBody, captureAdjustOf, type AdjustAction } from '../../utils/captureAdjust';
import { captureFailureText } from '../../utils/captureFailure';
import type { CaptureItem } from '../../utils/captureInbox';
import { readingOf } from '../../utils/captureReading';
import { captureText } from '../../utils/captureTexts';
import { formatCurrency } from '../../utils/format';
import { closedInvoiceNotices, installmentPlanLines, needsPaidInvoiceConfirmation, paidInvoiceNotices, totalAdjustNotice, type InstallmentPlanDto } from '../../utils/installmentPlan';
import { dayMonthYear } from '../../utils/locale';
import { statementText, type StatementTextKey } from '../../utils/statementTexts';

interface Props {
  item: CaptureItem | null;
  householdId: string | undefined;
  onClose: () => void;
}

const TOUCH = 'min-h-[44px]';

/** The value of one installment the bank lists (0 when the reading does not say). */
const installmentCents = (parsed: unknown): number => {
  const cents = parsed && typeof parsed === 'object' ? (parsed as { installmentAmountCents?: unknown }).installmentAmountCents : undefined;
  return typeof cents === 'number' && Number.isFinite(cents) ? cents : 0;
};

type Preview = { status: 'loading' } | { status: 'ready'; plan: InstallmentPlanDto } | { status: 'failed'; message: string };

/**
 * P50 06: "O banco mostra diferente". What Prumo has and what the bank says, side by side; for a purchase the bank shows
 * in installments, the preview of P48 04 (the server's plan, its paid and closed invoices). "Virar parcelada em Nx" or
 * "Usar o valor do banco" applies the fix, "Deixar como está" keeps the purchase; a paid invoice that changes asks a
 * second time (P48 06). Nothing is written before one of these.
 */
const BankAdjustDialog = ({ item, householdId, onClose }: Props) => {
  const { t } = useI18n();
  const ax = useAppTx();
  const st = (key: StatementTextKey, vars?: Record<string, string | number>) => statementText(t, key, vars);
  const { success } = useToastContext();
  const adjust = item ? captureAdjustOf(item.parsed) : null;
  const plan = useInstallmentPlan();
  const apply = useApplyCaptureAdjust();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // P50 14: the preview asks with the bank installment when the item carries it (the total takes the few cents)
  const planOf = adjust ? adjustPlanRequest(adjust) : null;
  useEffect(() => {
    setArmed(false);
    setError(null);
    if (!planOf) {
      setPreview(null);
      return;
    }
    let alive = true;
    setPreview({ status: 'loading' });
    plan
      .mutateAsync({ ...planOf, preview: true })
      .then((result) => alive && setPreview({ status: 'ready', plan: result }))
      .catch((failure: unknown) => alive && setPreview({ status: 'failed', message: captureFailureText(failure, st('statementPlanFailed')) }));
    return () => {
      alive = false;
    };
    // Only a new item asks the preview again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  if (!item || !adjust) return null;

  const reading = readingOf(item);
  const money = (value: number) => formatCurrency(value);
  const action = adjustAction(adjust);
  const ready = preview?.status === 'ready' ? preview.plan : null;
  const paid = adjust.kind === 'INSTALLMENTS' && needsPaidInvoiceConfirmation(ready ?? undefined);
  const busy = apply.isPending;
  const applyBlocked = adjust.kind === 'INSTALLMENTS' && preview?.status !== 'ready';
  const totalNotice = ready ? totalAdjustNotice(ready, money, st) : null;

  const prumoText = adjust.prumo
    ? ax(adjust.kind === 'INSTALLMENTS' ? 'appBadPrumoInCash' : 'appBadPrumoAmount', { amount: money(adjust.prumo.amountCents / 100), date: dayMonthYear(adjust.prumo.date) })
    : null;
  const bankText =
    adjust.kind === 'INSTALLMENTS'
      ? ax('appBadBankInstallments', { n: adjust.installments ?? 0, amount: money((adjust.installmentAmountCents ?? installmentCents(item.parsed)) / 100 || (reading.amount ?? 0) / (adjust.installments ?? 1)) })
      : money((adjust.bankAmountCents ?? 0) / 100);

  const send = async (kind: AdjustAction) => {
    setError(null);
    if (kind === 'apply' && paid && !armed) {
      setArmed(true);
      return;
    }
    try {
      await apply.mutateAsync({ id: item.id, householdId, body: applyAdjustBody(kind, kind === 'apply' && armed) });
      success(kind === 'apply' ? ax('appBadApplied') : ax('appBadKept'));
      onClose();
    } catch (failure) {
      setError(captureFailureText(failure, captureText(t, 'captureActionFailed')));
    }
  };

  return (
    <DialogShell
      open
      onClose={onClose}
      canClose={!busy}
      titleId="bank-adjust-title"
      title={ax('appBadLabel')}
      icon={<Landmark className="h-5 w-5" aria-hidden="true" />}
      widthClass="max-w-lg"
    >
      <div className="space-y-4" data-testid="bank-adjust">
        <p className={`text-sm font-light ${MUTED_CLS}`}>{ax('appBadExplain')}</p>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm font-light">
          {reading.title && (
            <>
              <dt className={MUTED_CLS}>{ax('appCcdMerchant')}</dt>
              <dd className="text-gray-900 dark:text-white break-words">{reading.title}</dd>
            </>
          )}
          {prumoText && (
            <>
              <dt className={MUTED_CLS}>{ax('appBadPrumoHas')}</dt>
              <dd className="text-gray-900 dark:text-white break-words tabular-nums">{prumoText}</dd>
            </>
          )}
          <dt className={MUTED_CLS}>{ax('appBadBankSays')}</dt>
          <dd className="text-gray-900 dark:text-white break-words tabular-nums">{bankText}</dd>
        </dl>

        {adjust.kind === 'INSTALLMENTS' && (
          <div role="status" aria-live="polite" data-testid="bank-adjust-preview" className="text-sm text-gray-700 dark:text-gray-300">
            {preview?.status === 'loading' && <p className={MUTED_CLS}>{st('statementPlanLoading')}</p>}
            {ready && (
              <>
                <p>{st('statementPlanTitle')}</p>
                <ul className="mt-1 space-y-0.5">
                  {installmentPlanLines(ready, money, st).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {totalNotice && <p data-testid="bank-adjust-total" className="mt-2 font-medium tabular-nums">{totalNotice}</p>}
                {[...paidInvoiceNotices(ready, money, st), ...closedInvoiceNotices(ready, st)].map((notice) => (
                  <p key={notice} className={`mt-2 ${NOTICE_BOX_CLS}`}>{notice}</p>
                ))}
                {paid && armed && <p role="alert" className="mt-2 font-medium">{st('statementPlanConfirmHint')}</p>}
              </>
            )}
            {preview?.status === 'failed' && <p role="alert" className={ERROR_CLS}>{preview.message}</p>}
          </div>
        )}

        {adjust.kind === 'AMOUNT' && adjust.blocked && <p className={NOTICE_BOX_CLS}>{ax('appBadBlocked')}</p>}

        {error && <p role="alert" className={ERROR_CLS}>{error}</p>}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={`${BTN_SECONDARY} ${TOUCH}`}>{ax('appBadBack')}</button>
          <button type="button" onClick={() => void send('keep')} disabled={busy} className={`${BTN_SECONDARY} ${TOUCH}`}>{ax('appBadKeep')}</button>
          {action && (
            <button type="button" onClick={() => void send('apply')} disabled={busy || applyBlocked} className={`${BTN_PRIMARY} ${TOUCH}`}>
              {busy ? ax('appBadSaving') : paid && armed ? st('statementPlanConfirmAnyway') : ax(action.key, action.vars)}
            </button>
          )}
        </div>
      </div>
    </DialogShell>
  );
};

export default BankAdjustDialog;
