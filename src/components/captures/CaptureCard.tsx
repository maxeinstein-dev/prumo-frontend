import { useAppTx } from '../../utils/appTexts';
import { useState, type ReactNode } from 'react';
import { useI18n } from '../../context/I18nContext';
import { formatCurrency } from '../../utils/format';
import { AlertTriangle } from 'lucide-react';
import { appLabel, formatCaptureDateTime, type CaptureItem } from '../../utils/captureInbox';
import { bankMergeOf, captureOrigin, rawTextTitleKey, isBankCardPurchase, methodText, canConfirmInOneTap, fallbackCategory, readingOf, warningText } from '../../utils/captureReading';
import { captureText, type CaptureTextKey } from '../../utils/captureTexts';
import { refundNeedsForm, refundOriginOf, refundOriginText } from '../../utils/captureRefund';
import { BTN_PRIMARY, BTN_SECONDARY, MUTED_CLS } from '../people/ui';
import { duplicateNote } from '../../utils/captureTransfer';
import { needsBillCheck } from '../../utils/captureBillPayment';
import { investmentOf, investmentTitle } from '../../utils/captureInvestment';
import { captureAmountSign, captureLineMeta } from '../../utils/extratoMobile';
import { statementText, type StatementTextKey } from '../../utils/statementTexts';
import { adjustAction, captureAdjustOf } from '../../utils/captureAdjust';
import { savingsMoveOf } from '../../utils/captureSavings';
import { dayMonthYear } from '../../utils/locale';

/** Long texts start folded: three lines, with a button that opens the rest. */
const FOLD_AFTER_CHARS = 140;
/** The touch target of every action (the phone needs 44 px). */
const TOUCH = 'min-h-[44px]';

export type CaptureBusy = 'confirm' | 'dismiss' | 'restore' | null;

interface CaptureCardProps {
  item: CaptureItem;
  /** The name of the suggested account and category, from the household's lists. */
  accountName: (id: string) => string | null;
  categoryLabel: (value: string) => string;
  canEdit: boolean;
  busy: CaptureBusy;
  onConfirm: () => void;
  onEdit: () => void;
  onDismiss: () => void;
  onRestore: () => void;
  /** P16: a Pix between own accounts is offered as one transfer; the block replaces the usual actions. */
  transfer?: ReactNode;
  /** P21 L7: an XP draft opens the investment dialog instead of the transaction form. */
  onInvest?: () => void;
  /** P50 06: "O banco mostra diferente" opens the dialog of the fix, or keeps the purchase as it is. */
  onAdjust?: () => void;
  onKeep?: () => void;
  /** Money put into, or taken out of, a savings of a goal: confirmed as it is, no form. */
  onConfirmSavings?: () => void;
}

/**
 * One capture in the inbox. The primary action sits full width at the top of the actions, so it is in thumb reach on a
 * phone: one tap when the suggestion is complete, otherwise it opens the form filled with what there is.
 */
const CaptureCard = ({ item, accountName, categoryLabel, canEdit, busy, onConfirm, onEdit, onDismiss, onRestore, transfer, onInvest, onAdjust, onKeep, onConfirmSavings }: CaptureCardProps) => {
  const { t } = useI18n();
  const tx = (key: CaptureTextKey) => captureText(t, key);
  const ax = useAppTx();
  const st = (key: StatementTextKey, vars?: Record<string, string | number>) => statementText(t, key, vars);
  const [expanded, setExpanded] = useState(false);
  // P47 #13: the row of the Extrato in sight; the notice, the read fields and "Editar" open with a tap
  const [open, setOpen] = useState(false);
  const { suggestion } = item;
  const reading = readingOf(item);
  const hasAnySuggestion = reading.type !== null || reading.accountId !== null || reading.amount !== null || reading.title !== null;
  // One tap is off for an outflow that may be the payment of bills: the form offers to link it
  const invoiceCheck = needsBillCheck(item);
  // P50 07: a refund with a purchase to show opens the form ("Estorno de"), never one tap
  const complete = canConfirmInOneTap(suggestion) && !invoiceCheck && !refundNeedsForm(item);
  const refundOf = refundOriginOf(item.parsed);
  const dismissed = item.status === 'DISMISSED';
  const folded = item.text.length > FOLD_AFTER_CHARS;
  // The amount is the server's, in reais; the screen only formats it.
  const amount = reading.amount === null ? null : formatCurrency(reading.amount);
  const account = reading.accountId ? accountName(reading.accountId) : null;
  // The category a one-tap confirm will use: the suggested one, else "Outras despesas/receitas".
  const categoryValue = suggestion.categoryName ?? (complete && reading.type ? fallbackCategory(reading.type) : null);
  const category = categoryValue ? categoryLabel(categoryValue) : null;
  const method = reading.method ? methodText(reading.method) : null;
  const warning = warningText(reading.warning);
  const repeat = dismissed ? duplicateNote(item) : null;
  const investment = investmentOf(item);
  // P50 04: the notification that took the bank data; with another value, the two values show on the tap
  const merge = bankMergeOf(item);
  const twoValues = merge?.differs && merge.notificationAmount !== null ? merge : null;
  // The two lines of the row, as the capture box of the Extrato draws them
  const desc = investment ? investmentTitle(investment) : reading.title || item.title || appLabel(item.package);
  const rowAmount = investment ? investment.amount : reading.amount;
  const sign = captureAmountSign(item.suggestion.type);
  // P50 06: a purchase already in the books that the bank shows otherwise: its own label and actions, never a confirm
  const adjust = captureAdjustOf(item.parsed);
  const fix = adjust ? adjustAction(adjust) : null;
  const savings = savingsMoveOf(item.parsed);
  const typeLabel = savings ? ax(savings.labelKey) : adjust ? ax('appBadLabel') : investment ? st('statementCaptureInvestment') : isBankCardPurchase(item) || (merge && reading.installments && reading.installments > 1) ? (reading.installments && reading.installments > 1 ? ax('appCcdBankCardPurchaseIn', { n: reading.installments }) : ax('appCcdBankCardPurchase')) : reading.refund && reading.type === 'INCOME' ? ax('appCcdRefund') : reading.type === 'INCOME' ? tx('captureFormIncome') : reading.type === 'EXPENSE' ? tx('captureFormExpense') : '';
  const accountLine = reading.cardLast4 ? st('statementCaptureCardEnding', { account: account ?? st('statementCaptureNoAccount'), last4: reading.cardLast4 }) : account;
  // A capture the reader did not understand has only its text: it shows right away
  const unread = !investment && !hasAnySuggestion;
  const detailId = `capture-detail-${item.id}`;

  return (
    <li className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3" data-capture={item.id}>
      <button
        type="button"
        data-testid="capture-toggle"
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`${TOUCH} block w-full min-w-0 text-left`}
      >
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 dark:text-white">{desc}</span>
          <span className={`whitespace-nowrap text-sm font-semibold tabular-nums ${sign === '+' && rowAmount !== null ? 'text-green-600 dark:text-green-400' : 'text-gray-900 dark:text-white'}`}>
            {rowAmount === null ? '—' : `${sign}${formatCurrency(rowAmount)}`}
          </span>
        </span>
        <span className={`block truncate text-xs font-light ${MUTED_CLS}`}>{captureLineMeta(typeLabel, accountLine, formatCaptureDateTime(item.postedAt))}</span>
      </button>

      {warning && (
        <p className="flex items-start gap-1.5 rounded-md bg-amber-50 dark:bg-amber-900/30 px-2 py-1.5 text-xs font-light text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{ax('appCcdWarnCheck', { warning })}</span>
        </p>
      )}
      {invoiceCheck && !dismissed && (
        <p role="note" className="flex items-start gap-1.5 rounded-md bg-amber-50 dark:bg-amber-900/30 px-2 py-1.5 text-xs font-light text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{ax('appCcdBillWarn')}</span>
        </p>
      )}
      {repeat && <p className={`text-xs font-light ${MUTED_CLS}`}>{repeat}</p>}

      {(unread || open) && (
      <div className="min-w-0">
        <p className={`text-xs font-light mb-1 ${MUTED_CLS}`}>{tx(rawTextTitleKey(item.package))} · {captureOrigin(item.package, item.parsed)}</p>
        <p
          className={`text-sm font-light whitespace-pre-line break-words text-gray-800 dark:text-gray-200 ${
            folded && !expanded ? 'line-clamp-3' : ''
          }`}
        >
          {item.text}
        </p>
        {folded && (
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            className={`${TOUCH} mt-1 text-sm font-light text-primary-600 dark:text-primary-400 hover:underline`}
          >
            {expanded ? tx('captureHideText') : tx('captureShowFullText')}
          </button>
        )}
      </div>
      )}

      {open && (
      <div id={detailId} className="space-y-3">
      {savings ? (
      <p className={`text-sm font-light ${MUTED_CLS}`} data-testid="capture-savings">{ax(savings.putAway ? 'appSavPutAwayHint' : 'appSavTakenBackHint')}</p>
      ) : adjust ? (
      <div className="rounded-md bg-gray-50 dark:bg-gray-800/50 p-3 min-w-0" data-testid="capture-adjust">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm font-light">
          {adjust.prumo && (
            <>
              <dt className={MUTED_CLS}>{ax('appBadPrumoHas')}</dt>
              <dd className="tabular-nums text-gray-900 dark:text-white break-words">
                {ax(adjust.kind === 'INSTALLMENTS' ? 'appBadPrumoInCash' : 'appBadPrumoAmount', { amount: formatCurrency(adjust.prumo.amountCents / 100), date: dayMonthYear(adjust.prumo.date) })}
              </dd>
            </>
          )}
          <dt className={MUTED_CLS}>{ax('appBadBankSays')}</dt>
          <dd className="tabular-nums text-gray-900 dark:text-white break-words">
            {adjust.kind === 'INSTALLMENTS' ? ax('appBadBankInstallments', { n: adjust.installments ?? 0, amount: formatCurrency((reading.amount ?? 0) / (adjust.installments ?? 1)) }) : formatCurrency((adjust.bankAmountCents ?? 0) / 100)}
          </dd>
        </dl>
        {adjust.blocked && <p className={`mt-2 text-xs font-light ${MUTED_CLS}`}>{ax('appBadBlocked')}</p>}
      </div>
      ) : (
      <div className="rounded-md bg-gray-50 dark:bg-gray-800/50 p-3 min-w-0">
        <p className="mb-2 text-xs font-medium text-gray-700 dark:text-gray-200">{tx('captureSuggestionTitle')}</p>
        {investment ? (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm font-light">
            <dt className={MUTED_CLS}>{ax('appCcdInvestment')}</dt>
            <dd className="text-gray-900 dark:text-white break-words">{investmentTitle(investment)}</dd>
            <dt className={MUTED_CLS}>{tx('captureFormAmount')}</dt>
            <dd className="text-base font-medium tabular-nums text-gray-900 dark:text-white">{formatCurrency(investment.amount)}</dd>
            {investment.movementType === 'BUY' && investment.quantity !== null && (
              <>
                <dt className={MUTED_CLS}>{ax('appCcdQuantity')}</dt>
                <dd className="text-gray-900 dark:text-white">{ax('appCcdSuggested', { qty: investment.quantity })}</dd>
              </>
            )}
            <dt className={MUTED_CLS}>{ax('appCcdPosition')}</dt>
            <dd className="text-gray-900 dark:text-white break-words">
              {investment.positions.length === 1
                ? investment.positions[0]!.name
                : investment.positions.length === 0
                  ? <span className={MUTED_CLS}>{ax('appCcdNoPosition')}</span>
                  : <span className={MUTED_CLS}>{ax('appCcdManyPositions', { count: investment.positions.length })}</span>}
            </dd>
          </dl>
        ) : hasAnySuggestion ? (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm font-light">
            {amount && (
              <>
                <dt className={MUTED_CLS}>{twoValues ? ax('appCcdBankAmount') : tx('captureFormAmount')}</dt>
                <dd className="text-base font-medium tabular-nums text-gray-900 dark:text-white break-words">{amount}</dd>
              </>
            )}
            {twoValues && (
              <>
                <dt className={MUTED_CLS}>{ax('appCcdNotifAmount')}</dt>
                <dd className="tabular-nums text-gray-900 dark:text-white break-words">{formatCurrency(twoValues.notificationAmount!)}</dd>
              </>
            )}
            {reading.type && (
              <>
                <dt className={MUTED_CLS}>{tx('captureFormType')}</dt>
                <dd className="text-gray-900 dark:text-white break-words">
                  {reading.type === 'INCOME' ? tx('captureFormIncome') : tx('captureFormExpense')}
                  {method && <span className={MUTED_CLS}> · {method}{reading.installments ? ` ${ax('appCcdInInstallments', { n: reading.installments })}` : ''}</span>}
                </dd>
              </>
            )}
            {reading.title && (
              <>
                <dt className={MUTED_CLS}>{reading.merchant ? ax('appCcdMerchant') : tx('captureFormDescription')}</dt>
                <dd className="text-gray-900 dark:text-white break-words">{reading.title}</dd>
              </>
            )}
            {refundOf && (
              <>
                <dt className={MUTED_CLS}>{ax('appCcdRefundOf')}</dt>
                <dd className="text-gray-900 dark:text-white break-words" data-testid="capture-refund-of">{refundOriginText(refundOf)}</dd>
              </>
            )}
            {(account || reading.cardLast4) && (
              <>
                <dt className={MUTED_CLS}>{tx('captureFormAccount')}</dt>
                <dd className="text-gray-900 dark:text-white break-words">
                  {account ?? <span className={MUTED_CLS}>{ax('appCcdNoAccount')}</span>}
                  {reading.cardLast4 && <span className={MUTED_CLS}> · {ax('appCcdCardEnding', { last4: reading.cardLast4 })}</span>}
                </dd>
              </>
            )}
            {category && (
              <>
                <dt className={MUTED_CLS}>{tx('captureFormCategory')}</dt>
                <dd className="text-gray-900 dark:text-white break-words">{category}</dd>
              </>
            )}
          </dl>
        ) : (
          <p className={`text-sm font-light ${MUTED_CLS}`}>
            {!reading.notice
              ? tx('captureNoSuggestion')
              : dismissed
                ? ax('appCcdNoticeDismissed')
                : ax('appCcdNoticePending')}
          </p>
        )}
        {!dismissed && !transfer && !investment && hasAnySuggestion && !complete && !invoiceCheck && (
          <p className={`mt-2 text-xs font-light ${MUTED_CLS}`}>{tx('captureIncompleteSuggestion')}</p>
        )}
      </div>
      )}
      {canEdit && !dismissed && !transfer && !investment && !adjust && !savings && (
        <button type="button" onClick={onEdit} disabled={busy !== null} className={`${BTN_SECONDARY} ${TOUCH} w-full`}>
          {tx('captureEdit')}
        </button>
      )}
      </div>
      )}

      {!dismissed && transfer}

      {canEdit && !dismissed && investment && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onDismiss} disabled={busy !== null} aria-label={st('statementCaptureDismissAria', { desc })} className={`${BTN_SECONDARY} ${TOUCH}`}>
            {busy === 'dismiss' ? tx('captureDismissing') : st('statementCaptureDismiss')}
          </button>
          <button type="button" onClick={onInvest} disabled={busy !== null || !onInvest} aria-label={st('statementCaptureActionAria', { action: st('statementCapturePostInvestment'), desc })} className={`${BTN_PRIMARY} ${TOUCH}`}>
            {st('statementCapturePost')}
          </button>
        </div>
      )}

      {canEdit && !dismissed && savings && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onDismiss} disabled={busy !== null} aria-label={st('statementCaptureDismissAria', { desc })} className={`${BTN_SECONDARY} ${TOUCH}`}>
            {busy === 'dismiss' ? tx('captureDismissing') : st('statementCaptureDismiss')}
          </button>
          <button type="button" onClick={onConfirmSavings} disabled={busy !== null || !onConfirmSavings} aria-label={st('statementCaptureActionAria', { action: ax('appSavConfirm'), desc })} className={`${BTN_PRIMARY} ${TOUCH}`}>
            {busy === 'confirm' ? tx('captureConfirming') : ax('appSavConfirm')}
          </button>
        </div>
      )}

      {canEdit && !dismissed && adjust && (
        <div className={fix ? 'grid grid-cols-2 gap-2' : ''}>
          <button type="button" onClick={onKeep} disabled={busy !== null || !onKeep} className={`${BTN_SECONDARY} ${TOUCH} ${fix ? '' : 'w-full'}`}>
            {busy === 'dismiss' ? tx('captureDismissing') : ax('appBadKeep')}
          </button>
          {fix && (
            <button type="button" onClick={onAdjust} disabled={busy !== null || !onAdjust} className={`${BTN_PRIMARY} ${TOUCH}`}>
              {ax(fix.key, fix.vars)}
            </button>
          )}
        </div>
      )}

      {canEdit && !dismissed && !transfer && !investment && !adjust && !savings && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onDismiss} disabled={busy !== null} aria-label={st('statementCaptureDismissAria', { desc })} className={`${BTN_SECONDARY} ${TOUCH}`}>
            {busy === 'dismiss' ? tx('captureDismissing') : st('statementCaptureDismiss')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy !== null}
            aria-label={st('statementCaptureActionAria', { action: complete ? st('statementCapturePost') : st('statementCaptureComplete'), desc })}
            className={`${BTN_PRIMARY} ${TOUCH}`}
          >
            {busy === 'confirm' ? tx('captureConfirming') : complete ? st('statementCapturePost') : st('statementCaptureComplete')}
          </button>
        </div>
      )}

      {canEdit && dismissed && (
        <button type="button" onClick={onRestore} disabled={busy !== null} className={`${BTN_SECONDARY} ${TOUCH} w-full`}>
          {busy === 'restore' ? tx('captureRestoring') : tx('captureRestore')}
        </button>
      )}
    </li>
  );
};

export default CaptureCard;
