import { useI18n } from '../context/I18nContext';
import { importTextFor, importTx, type ImportTextFn } from '../utils/importTexts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ChevronDown, ChevronRight, ClipboardCheck, FastForward, FileUp, RefreshCw, SkipForward, Upload, X } from 'lucide-react';
import { useAccounts } from '../hooks/api/useAccounts';
import type { Account } from '../hooks/api/useAccounts';
import { useCategories } from '../hooks/api/useCategories';
import type { Category } from '../hooks/api/useCategories';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useToastContext } from '../context/ToastContext';
import { useCurrency } from '../context/CurrencyContext';
import type { CurrencyCode } from '../context/CurrencyContext';
import { formatCurrency, formatDate, parseDateFromAPI } from '../utils/format';
import { CategoryType, getCategoryDisplayName } from '../lib/enums';
import { loadSavedCategoryChoices, monthLabel, saveCategoryChoices } from '../hooks/api/useImportMaxFin';
import type { MaxFinCategoryMapEntry, MaxFinCategoryTargetInput, MaxFinMonth, MaxFinTransactionType } from '../hooks/api/useImportMaxFin';
import { useCardOfxConfirm, useCardOfxPreview } from '../hooks/api/useImportCardOfx';
import { usePeople } from '../hooks/api/usePeople';
import type { Person } from '../hooks/api/usePeople';
import type {
  CardOfxConfirmResponse, CardOfxLine, CardOfxOptionsInput, CardOfxPayment, CardOfxPreviewResponse, CardOfxResult, CardOfxSheetOnly,
  CardOfxTarget,
} from '../hooks/api/useImportCardOfx';
import {
  MAXFIN_MAX_YEAR, MAXFIN_MIN_YEAR, categoryChoiceKey, countLabel, monthToInputValue, parseMonthInput, resolveCategoryChoices,
  selectValueToTarget, systemCategoryNames, targetToSelectValue,
} from '../utils/maxfinPayload';
import { monthKeyLabel } from '../utils/maxfinWorkbook';
import {
  PROPOSAL_KIND_LABEL, buildCardOfxConfirm, buildCardOfxSections, buildCardOfxSummary, cardOfxConfirmBlocker, cardOfxFailureMessage,
  cardOfxMonthSourceLabel, cardOfxResultLines, clearGroups, defaultPaymentChoice, isGroupSelected, isKnownProposalKind,
  ADVANCE_PAYMENT_HEADLINE, advancePaymentEffect, isOtherPersonAssignable, otherPeopleSummary, setOtherPerson, counterpartNote, isPaymentActionable, lineKindLabel, mergeAbsorbedNotice, mergeRowsPhrase, nearChange, nearChangeText, recurrenceAmbiguityNotice, recurrenceChange, recurrenceChangeText, neighbourMonthLabel, newLinesNotice, paymentNeedsSource, paymentSourceAccounts,
  proposalHeadline, proposalReasonChip, reconcileGroupSelection, reconcilePaymentChoice, selectAllGroups, validateCardOfxFile,
  groupChoice, isUpdateBlocked, updateBlockedText, isValuePair, setGroupSelectedWithPartner, paymentExceedsNotice, setGroupChoice, valuePairText,
} from '../utils/cardOfx';
import { getErrorMessage } from '../utils/apiError';
import { buildClosingView, closingBasisLabel, closingHeadline, closingLeftOutNote, closingResidualStatus, closingRows } from '../utils/cardOfxClosing';
import type { ClosingView } from '../utils/cardOfxClosing';
import type { CardOfxApart, CardOfxPairChoice } from '../utils/cardOfx';
import CardOfxReviewDialog from './CardOfxReviewDialog';
import CardOfxCheckPanel from './CardOfxCheckPanel';
import { buildCheckView, checkCorrectionRequest, checkRefsRequest, hasPendingRefs, splitPlanRequest } from '../utils/cardOfxCheck';
import type { CheckActionId, CheckItemView } from '../utils/cardOfxCheck';
import { useInstallmentPlan } from '../hooks/api/useInstallmentPlan';
import type {
  CardOfxBlocker, CardOfxBuiltConfirm, CardOfxGroupSection, CardOfxGroupView, CardOfxNewLinesNotice, CardOfxPaymentChoice, CardOfxSelection,
  CardOfxTotals,
} from '../utils/cardOfx';
import { QueueHeader, QueueProgressList } from './ImportQueuePanel';
import {
  CARD_RECONCILED_QUEUE_NOTE, NO_CLOSING_DAY_NOTICE, cardQueueControls, derivedClosingNotice, cardQueueTotalsLine, lacksClosingDay, planCardDefaultApply,
  shouldDeferInvalidation, sumCardOfxResults, visibleCardWarnings,
} from '../utils/cardOfxQueue';
import {
  applyDefaultsToRemaining, completeCurrent, createQueue, currentPhase, failCurrent, followingCount, isQueueFinished, markUpToDateCurrent,
  queueSummaryLine, retryCurrent, skipCurrent,
} from '../utils/importQueue';
import type { ApplyOutcome, QueueState } from '../utils/importQueue';

function useImportTx(): ImportTextFn {
  const { t } = useI18n();
  return importTextFor(t);
}

// ---------------------------------------------------------------------------
// Shared styles (mirrors ImportMaxFinDialog)
// ---------------------------------------------------------------------------

const FIELD_CLS =
  'border border-gray-200 dark:border-gray-800 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50';
const INPUT_CLS = `w-full px-3 py-2.5 text-sm ${FIELD_CLS}`;
const SELECT_SM_CLS = `w-full min-w-[200px] px-2 py-1.5 text-xs ${FIELD_CLS}`;
const MONTH_INPUT_CLS = `px-2 py-1.5 text-sm ${FIELD_CLS}`;
const FILE_INPUT_CLS =
  'block w-full text-sm text-gray-700 dark:text-gray-200 file:mr-4 file:py-2.5 file:px-4 file:rounded-md file:border file:border-gray-200 dark:file:border-gray-800 file:text-sm file:font-light file:bg-gray-50 dark:file:bg-gray-800 file:text-gray-900 dark:file:text-white hover:file:opacity-80 disabled:opacity-50';
const BTN_BASE = 'inline-flex items-center font-light tracking-tight rounded-md transition-opacity disabled:opacity-50 disabled:cursor-not-allowed';
const BTN_SECONDARY = `${BTN_BASE} px-4 py-2.5 text-sm text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:opacity-70`;
const BTN_SECONDARY_SM = `${BTN_BASE} px-3 py-1.5 text-xs text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:opacity-70`;
const BTN_PRIMARY = `${BTN_BASE} px-4 py-2.5 text-sm text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 hover:opacity-80`;
const LINK_CLS = 'text-xs text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50';
const LABEL_CLS = 'block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1';
const CHECKBOX_CLS = 'h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-primary-600 focus:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-60';
const TABLE_WRAP_CLS = 'overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-md';
const THEAD_ROW_CLS = 'bg-gray-50 dark:bg-gray-800/50';
const TBODY_CLS = 'divide-y divide-gray-200 dark:divide-gray-800';
const TH_CLS = 'px-3 py-2 font-medium text-gray-700 dark:text-gray-200 text-left whitespace-nowrap';
const TD_CLS = 'px-3 py-2 text-gray-900 dark:text-white align-top';
const MUTED_CLS = 'text-gray-600 dark:text-gray-400';
const H4_CLS = 'text-sm font-medium text-gray-900 dark:text-white';
const BOX_CLS = 'rounded-md border border-gray-200 dark:border-gray-800 p-4 space-y-2';
const WARN_BOX_CLS =
  'rounded-md border border-yellow-200 dark:border-yellow-900/60 bg-yellow-50 dark:bg-yellow-900/20 px-4 py-3 text-sm text-yellow-800 dark:text-yellow-300 list-disc list-inside space-y-1';
const NOTICE_BOX_CLS =
  'rounded-md border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-900/20 px-4 py-3 text-sm text-orange-900 dark:text-orange-200 space-y-1';

const INFO_BOX_CLS =
  'rounded-md border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-900/20 px-4 py-2 text-xs text-blue-900 dark:text-blue-200';

const CHIP_TONES = {
  green: 'bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300',
  yellow: 'bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-300',
  orange: 'bg-orange-100 dark:bg-orange-900/40 text-orange-800 dark:text-orange-300',
  blue: 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300',
  gray: 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300',
} as const;
type ChipTone = keyof typeof CHIP_TONES;

const Chip = ({ tone, title, children }: { tone: ChipTone; title?: string; children: ReactNode }) => (
  <span title={title} className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${CHIP_TONES[tone]}`}>
    {children}
  </span>
);

const MONTH_MIN = monthToInputValue({ year: MAXFIN_MIN_YEAR, month: 1 });
const MONTH_MAX = monthToInputValue({ year: MAXFIN_MAX_YEAR, month: 12 });
const ERROR_TOAST_MS = 10000;
const BLOCKER_ID = 'card-ofx-confirm-blocker';
const NO_FILES: File[] = [];

type PreviewOutcome = 'ok' | 'error' | 'stale';
type RunPreview = (target: File, opts?: CardOfxOptionsInput) => Promise<PreviewOutcome>;

/** YYYY-MM-DD -> dd/mm/yyyy without the UTC-midnight day shift. */
const fmtDate = (value: string): string => {
  try {
    return formatDate(parseDateFromAPI(value));
  } catch {
    return value;
  }
};

const money = (cents: number, currency: CurrencyCode): string => formatCurrency(cents / 100, currency);

/** "+R$ 10,00" for a credit (refund, discount, payment), "R$ 10,00" for a purchase. */
const signedAmount = (amount: number, type: string, currency: CurrencyCode): string =>
  `${type === 'INCOME' ? '+' : ''}${formatCurrency(amount, currency)}`;

// ---------------------------------------------------------------------------
// Step 1: the file
// ---------------------------------------------------------------------------

interface FileStepProps {
  cardName: string; file: File | null; isPreviewing: boolean; canPreview: boolean;
  /** In a queue the file is the one on screen: it cannot be swapped here. */
  queued?: boolean;
  /** Resolves to whether the file was accepted; a rejected file is also cleared from the input. */
  onFileChange: (file: File | null) => boolean; onPreview: () => void; onCancel: () => void;
}

const FileStep = ({ cardName, file, isPreviewing, canPreview, queued = false, onFileChange, onPreview, onCancel }: FileStepProps) => {
  const tx = useImportTx();
  return (
  <div className="space-y-4 min-w-0">
    <p className={`text-sm ${MUTED_CLS}`}>
      {tx('impCardOfxIntroBefore')}<strong className="font-medium text-gray-900 dark:text-white">{cardName}</strong>{tx('impCardOfxIntroAfter')}
    </p>
    {queued ? (
      file && (
        <p className={`flex items-center gap-2 text-sm ${MUTED_CLS}`}>
          <FileUp className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span className="truncate">{file.name}</span>
        </p>
      )
    ) : (
    <div>
      <label htmlFor="card-ofx-file" className={LABEL_CLS}>{tx('impCardOfxFileLabel')}</label>
      <input id="card-ofx-file" type="file" accept=".ofx" disabled={isPreviewing} className={FILE_INPUT_CLS}
        onChange={(e) => {
          if (!onFileChange(e.target.files?.[0] ?? null)) e.target.value = '';
        }} />
      {file && (
        <p className={`mt-2 flex items-center gap-2 text-sm ${MUTED_CLS}`}>
          <FileUp className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span className="truncate">{file.name}</span>
        </p>
      )}
    </div>
    )}
    <div className="flex flex-wrap gap-3 justify-end pt-2">
      <button type="button" onClick={onCancel} className={BTN_SECONDARY}>{tx('impCancel')}</button>
      <button type="button" onClick={onPreview} disabled={!canPreview} className={BTN_PRIMARY}>
        {isPreviewing ? tx('impAnalyzing') : tx('impPreview')}
      </button>
    </div>
  </div>
  );
};

// ---------------------------------------------------------------------------
// Step 2 pieces
// ---------------------------------------------------------------------------

interface PreviewHeaderProps {
  preview: CardOfxPreviewResponse; cardName: string; totals: CardOfxTotals; closing: ClosingView | null; monthInput: string; isRefreshing: boolean;
  monthDisabled: boolean; currency: CurrencyCode; onMonthInputChange: (value: string) => void; onApplyMonth: () => void;
  /** P50 09: the check shows its own two totals; the header keeps the card, the invoice, the period and the month. */
  hideTotals?: boolean;
}

function PRUMO_TOTAL_HINT(): string {
  return importTx('impCardOfxPrumoTotalHint');
}

function CLOSING_TOTAL_HINT(): string {
  return importTx('impCardOfxClosingHint');
}

/** The statement closing: the OFX total against the card total, the delta and what explains it. */
const ClosingPanel = ({ view, currency }: { view: ClosingView; currency: CurrencyCode }) => {
  const tx = useImportTx();
  const rows = closingRows(view);
  const delta = view.deltaCents;
  const residual = closingResidualStatus(view, (cents) => money(cents, currency));
  return (
    <section aria-labelledby="card-ofx-closing-title" className={BOX_CLS}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 id="card-ofx-closing-title" className={H4_CLS}>{tx('impCardOfxClosingTitle')}</h4>
        <span data-closing-basis={view.basis} className={`text-xs ${view.basis === 'server-default' ? 'text-orange-700 dark:text-orange-300' : MUTED_CLS}`}>
          {closingBasisLabel(view)}
        </span>
      </div>
      <p className={`text-sm ${delta === 0 ? 'text-green-700 dark:text-green-400' : 'text-gray-900 dark:text-white'}`}>
        {closingHeadline(view, (cents) => money(cents, currency))}
      </p>
      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <div className="min-w-0">
          <dt className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxTotalOfx')}</dt>
          <dd className="font-medium text-gray-900 dark:text-white">{money(view.ofxCents, currency)}</dd>
        </div>
        <div className="min-w-0">
          <dt className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxOnCardAfter')}</dt>
          <dd className="font-medium text-gray-900 dark:text-white">{money(view.recordedCents, currency)}</dd>
        </div>
        <div className="min-w-0">
          <dt className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxDifference')}</dt>
          <dd className="font-medium text-gray-900 dark:text-white">{delta > 0 ? '+' : delta < 0 ? '−' : ''}{money(Math.abs(delta), currency)}</dd>
        </div>
      </dl>
      <p className={`text-xs ${MUTED_CLS}`}>
        Período {fmtDate(view.periodStart)} a {fmtDate(view.periodEnd)}
        {view.endInclusive ? tx('impCardOfxLastDayIn') : tx('impCardOfxLastDayNext')}.
      </p>
      <div>
        <p className="text-xs font-medium text-gray-700 dark:text-gray-200 mb-1">{tx('impCardOfxExplainsDiff')}</p>
        <ul className="text-sm space-y-0.5">
          {rows.map((row) => (
            <li key={row.key} data-closing-row={row.key} className="flex flex-wrap items-baseline justify-between gap-x-3" title={row.hint}>
              <span className={row.key === 'residual' ? 'text-gray-900 dark:text-white' : MUTED_CLS}>{row.label}</span>
              <span className="whitespace-nowrap text-gray-900 dark:text-white">{row.cents > 0 ? '+' : row.cents < 0 ? '−' : ''}{money(Math.abs(row.cents), currency)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
          <Chip tone={residual.tone}>{residual.chip}</Chip>
          <span className={MUTED_CLS}>{residual.verdict}</span>
        </p>
        {closingLeftOutNote(view, (cents) => money(cents, currency)) && (
          <p data-closing-left-out className={`mt-1 text-xs ${MUTED_CLS}`}>{closingLeftOutNote(view, (cents) => money(cents, currency))}</p>
        )}
        {view.sheetOnlyOutsideCents !== 0 && (
          <p className={`mt-1 text-xs ${MUTED_CLS}`}>
            Informativo: {money(Math.abs(view.sheetOnlyOutsideCents), currency)} de linhas da planilha sem par, datadas fora do período, contam numa fatura vizinha.
          </p>
        )}
      </div>
    </section>
  );
};

const PreviewHeader = ({
  preview, cardName, totals, closing, monthInput, isRefreshing, monthDisabled, currency, onMonthInputChange, onApplyMonth, hideTotals = false,
}: PreviewHeaderProps) => {
  const tx = useImportTx();
  const source = cardOfxMonthSourceLabel(preview.monthSource);
  const canApply = !monthDisabled && !!parseMonthInput(monthInput) && monthInput !== preview.monthKey;
  // With the server's closing the total in the card and the difference come from it (the period count by date); without it, from the client's estimate.
  const diff = closing ? closing.deltaCents : totals.differenceCents;
  const prumoCents = closing ? closing.recordedCents : totals.prumoCents;
  return (
    <div className="space-y-3">
      <dl className={`grid grid-cols-2 sm:grid-cols-3 ${hideTotals ? '' : 'lg:grid-cols-5'} gap-3 text-sm`}>
        <div className="min-w-0">
          <dt className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxCard')}</dt>
          <dd className="font-medium text-gray-900 dark:text-white truncate" title={cardName}>{cardName}</dd>
        </div>
        <div className="min-w-0">
          <dt className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxBill')}</dt>
          <dd className="font-medium text-gray-900 dark:text-white">
            {monthLabel(preview.month)}
            {source && <span className={`block text-xs font-normal ${MUTED_CLS}`}>{source}</span>}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxStatementPeriod')}</dt>
          <dd className="text-gray-900 dark:text-white">{fmtDate(preview.period.start)} a {fmtDate(preview.period.end)}</dd>
        </div>
        {!hideTotals && <div className="min-w-0">
          <dt className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxTotalOfx')}</dt>
          <dd className="font-medium text-gray-900 dark:text-white">{money(totals.ofxCents, currency)}</dd>
        </div>}
        {!hideTotals && <div className="min-w-0">
          <dt className={`text-xs ${MUTED_CLS}`} title={closing ? CLOSING_TOTAL_HINT() : PRUMO_TOTAL_HINT()}>{tx('impCardOfxPrumoTotalAfter')}</dt>
          <dd className="font-medium text-gray-900 dark:text-white" title={closing ? CLOSING_TOTAL_HINT() : PRUMO_TOTAL_HINT()}>
            {money(prumoCents, currency)}
            {diff === 0 ? (
              <span className="block text-xs font-normal text-green-700 dark:text-green-400">{tx('impSameAsOfx')}</span>
            ) : (
              <span className="block text-xs font-normal text-orange-700 dark:text-orange-300">
                {tx(diff > 0 ? 'impLessThanOfx' : 'impMoreThanOfx', { amount: money(Math.abs(diff), currency) })}
              </span>
            )}
          </dd>
        </div>}
      </dl>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="card-ofx-month" className={MUTED_CLS}>{tx('impCardOfxBillMonth')}</label>
        <input id="card-ofx-month" type="month" value={monthInput} min={MONTH_MIN} max={MONTH_MAX} disabled={monthDisabled}
          className={MONTH_INPUT_CLS} onChange={(e) => onMonthInputChange(e.target.value)} />
        <button type="button" onClick={onApplyMonth} disabled={!canApply} className={BTN_SECONDARY_SM}>{tx('impReprocess')}</button>
        {isRefreshing && (
          <span className={`inline-flex items-center gap-1 text-xs ${MUTED_CLS}`} role="status">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {tx('impUpdating')}
          </span>
        )}
      </div>
    </div>
  );
};

const LineList = ({ lines, currency }: { lines: CardOfxLine[]; currency: CurrencyCode }) => (
  <ul className="space-y-0.5">
    {lines.map((line, index) => {
      const kind = lineKindLabel(line.kind);
      return (
        <li key={`${index}-${line.ref}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
          <span className={`whitespace-nowrap text-xs ${MUTED_CLS}`}>{fmtDate(line.date)}</span>
          <span className="truncate max-w-[280px]" title={line.memo}>{line.memo}</span>
          {line.installment && <Chip tone="gray">{line.installment.number}/{line.installment.total}</Chip>}
          {kind && <Chip tone={line.kind === 'payment' ? 'blue' : 'green'}>{kind}</Chip>}
          <span className="whitespace-nowrap">{signedAmount(line.amount, line.type, currency)}</span>
        </li>
      );
    })}
  </ul>
);

const TargetCell = ({ target, currency }: { target: CardOfxTarget; currency: CurrencyCode }) => (
  <div className="space-y-0.5 min-w-0">
    <p className="truncate max-w-[240px]" title={target.description}>{target.description}</p>
    <p className={`text-xs ${MUTED_CLS}`}>{fmtDate(target.date)} · {signedAmount(target.amount, target.type, currency)}</p>
  </div>
);

const ResultCell = ({ result }: { result: CardOfxResult }) => (
  <div className="space-y-0.5 min-w-0">
    <p className="truncate max-w-[240px]" title={result.description}>{result.description}</p>
    <p className={`text-xs ${MUTED_CLS}`}>{fmtDate(result.date)}</p>
    {result.notesAppend && (
      <p className={`text-[11px] leading-snug line-clamp-2 break-words ${MUTED_CLS}`} title={result.notesAppend}>Notas: + {result.notesAppend}</p>
    )}
  </div>
);

/**
 * A match that needs explaining: a merge (one bank line that is the sum of several sheet rows; the first stays, the
 * others are absorbed and deleted), a near amount (the row takes the bank amount), a purchase of the neighbouring month,
 * or a sum by merchant.
 */
const MergeCell = ({ proposal, netCents, currency }: { proposal: CardOfxGroupView['proposal']; netCents: number; currency: CurrencyCode }) => {
  const tx = useImportTx();
  const absorbed = proposal.absorbed ?? [];
  const notice = mergeAbsorbedNotice(proposal);
  const near = nearChange(proposal, netCents);
  const recurrence = recurrenceChange(proposal, netCents);
  const ambiguity = recurrenceAmbiguityNotice(proposal);
  const month = neighbourMonthLabel(proposal);
  return (
    <div className="space-y-1 min-w-0">
      <p className="font-medium text-gray-900 dark:text-white">{proposalHeadline(proposal)}</p>
      {near && (isValuePair(proposal)
        ? <p data-value-pair className="text-xs text-gray-900 dark:text-white">{valuePairText(near, (cents) => money(cents, currency))}</p>
        : <p data-near-change className="text-xs text-gray-900 dark:text-white">{nearChangeText(near, (cents) => money(cents, currency))}</p>)}
      {recurrence && <p data-recurrence-change className="text-xs text-gray-900 dark:text-white">{recurrenceChangeText(recurrence, (cents) => money(cents, currency))}</p>}
      {ambiguity && <p data-recurrence-ambiguity className="text-[11px] leading-snug text-orange-700 dark:text-orange-400">{ambiguity}</p>}
      {month && <p className={`text-xs ${MUTED_CLS}`}>Linha da planilha de {month}.</p>}
      <ul className="space-y-0.5">
        {proposal.target && (
          <li className="min-w-0">
            <TargetCell target={proposal.target} currency={currency} />
            <span className={`text-[11px] ${MUTED_CLS}`}>{tx('impStaysTag')}</span>
          </li>
        )}
        {absorbed.map((row, index) => (
          <li key={`${index}-${row.transactionId}`} className="min-w-0" data-absorbed={row.transactionId}>
            <TargetCell target={row} currency={currency} />
            <span className="text-[11px] text-red-700 dark:text-red-400">{tx('impAbsorbedDeleted')}</span>
          </li>
        ))}
      </ul>
      {notice && <p className={`text-[11px] leading-snug ${MUTED_CLS}`}>{notice}</p>}
    </div>
  );
};

/** Accessible name of a group checkbox: what ticking it does, plus what it is about. */
const groupCheckboxLabel = (group: CardOfxGroupView): string => {
  const first = group.lines[0];
  const about = group.proposal.target?.description || first?.memo || group.proposal.group;
  switch (group.section) {
    case 'matched':
      if (group.proposal.kind === 'enrich-merge') return importTx('impCardOfxEnrichMerge', { rows: mergeRowsPhrase(group.proposal), about });
      if (group.proposal.kind === 'enrich-recurrence') return importTx('impCardOfxPairRecurrence', { about });
      return importTx('impCardOfxEnrichOfx', { about });
    case 'futures':
      return importTx('impCardOfxConsumeFuture', { about });
    case 'new':
      return importTx('impCardOfxImportNew', { memo: first?.memo ?? about, more: group.lines.length > 1 ? ` (+${group.lines.length - 1})` : '' });
    case 'reversal':
      return importTx('impCardOfxImportRefund', { name: first?.merchant || first?.memo || about });
    case 'advance':
      return importTx('impCardOfxAdvanceAsCredit', { memo: first?.memo ?? about });
    default:
      return importTx('impCardOfxUnknownType', { about });
  }
};

/** "De outra pessoa": the line becomes the holder's expense split 100% to the person (a purchase) or a settlement with them (an advance payment). */
const OtherPersonSelect = ({ group, people, value, disabled, onChange }: {
  group: CardOfxGroupView; people: readonly Person[]; value: string; disabled: boolean; onChange: (group: string, personId: string) => void;
}) => {
  const tx = useImportTx();
  return (
  <label className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
    <span>{group.section === 'advance' ? tx('impCardOfxWhoPaid') : tx('impCardOfxWhoOwns')}</span>
    <select value={value} disabled={disabled} onChange={(e) => onChange(group.proposal.group, e.target.value)}
      aria-label={tx('impCardOfxPersonLine', { name: group.lines[0]?.memo ?? group.proposal.group })} className={`${SELECT_SM_CLS} !w-auto !min-w-[140px]`}>
      <option value="">{group.section === 'advance' ? tx('impCardOfxNobody') : tx('impCardOfxMine')}</option>
      {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
    </select>
  </label>
  );
};

/** A possible pair (same day, similar name, another amount): update the Prumo amount (recommended), create another purchase, or leave it. */
const PairChoice = ({ group, choice, disabled, onChoice }: {
  group: CardOfxGroupView; choice: CardOfxPairChoice; disabled: boolean; onChoice: (group: CardOfxGroupView, choice: CardOfxPairChoice) => void;
}) => {
  const tx = useImportTx();
  const name = group.proposal.target?.description || group.lines[0]?.memo || group.proposal.group;
  const options: Array<{ value: CardOfxPairChoice; label: string }> = [
    { value: 'update', label: tx('impCardOfxPairUpdate') },
    { value: 'create', label: tx('impCardOfxPairCreate') },
    { value: 'keep', label: tx('impCardOfxPairKeep') },
  ];
  return (
    <fieldset data-pair-choice className="mt-1 space-y-0.5 min-w-0" disabled={disabled}>
      <legend className="sr-only">{tx('impCardOfxPairChoiceLabel', { name })}</legend>
      {options.map((option) => {
        const blocked = option.value === 'update' && isUpdateBlocked(group.proposal);
        return (
          <label key={option.value} className={`flex items-start gap-2 text-xs ${blocked ? 'text-gray-400 dark:text-gray-500 cursor-not-allowed' : 'text-gray-900 dark:text-gray-100 cursor-pointer'}`}>
            <input type="radio" name={`pair-${group.proposal.group}`} value={option.value} checked={choice === option.value} disabled={blocked}
              className="mt-0.5" onChange={() => onChoice(group, option.value)} />
            <span className="min-w-0">{option.label}</span>
          </label>
        );
      })}
      {isUpdateBlocked(group.proposal) && <p data-update-blocked className="text-[11px] leading-snug text-orange-700 dark:text-orange-400">{updateBlockedText(group.proposal)}</p>}
    </fieldset>
  );
};

interface GroupRowProps {
  group: CardOfxGroupView; checked: boolean; disabled: boolean; currency: CurrencyCode;
  onToggle: (group: CardOfxGroupView, checked: boolean) => void;
  people?: readonly Person[]; otherPeople?: Readonly<Record<string, string>>; onOtherPerson?: (group: string, personId: string) => void;
  /** Possible pairs only: the choice (update, create another, keep) and what to do when it changes. */
  choice?: CardOfxPairChoice; onChoice?: (group: CardOfxGroupView, choice: CardOfxPairChoice) => void;
}

const GroupRow = ({ group, checked, disabled, currency, onToggle, people = [], otherPeople = {}, onOtherPerson, choice, onChoice }: GroupRowProps) => {
  const tx = useImportTx();
  const { proposal, section } = group;
  const headers = SECTION_HEADERS()[section];
  const twoColumns = section === 'matched' || section === 'futures' || section === 'advance';
  const counterpart = counterpartNote(proposal, (value, type) => signedAmount(value, type, currency), fmtDate);
  // Why the server left it unticked (ambiguous, no shared words, mixed categories, a sheet row left over that it may copy).
  const reasonChip = proposalReasonChip(proposal, (value, type) => signedAmount(value, type, currency), fmtDate);
  return (
    <tr className={checked ? '' : 'bg-gray-50/60 dark:bg-gray-800/20'}>
      <td data-stack-skip className="px-3 py-2 align-top">
        <input type="checkbox" checked={checked} disabled={disabled || !group.sendable || isUpdateBlocked(proposal)} className={CHECKBOX_CLS}
          aria-label={groupCheckboxLabel(group)} onChange={(e) => onToggle(group, e.target.checked)} />
      </td>
      <td data-label={headers[0]} className={`${TD_CLS} min-w-[280px]`}>
        <div className="flex flex-wrap items-center gap-1 mb-1 empty:hidden">
          {section === 'matched' && isKnownProposalKind(proposal.kind) && !isValuePair(proposal) && <Chip tone="blue">{PROPOSAL_KIND_LABEL[proposal.kind]}</Chip>}
          {reasonChip ? (
            <Chip tone={reasonChip.tone} title={reasonChip.title}>{reasonChip.text}</Chip>
          ) : (
            proposal.ambiguous && <Chip tone="orange" title={tx('impCardOfxAmbiguousShort')}>{tx('impCardOfxAmbiguousChip')}</Chip>
          )}
          {reasonChip && proposal.ambiguous && reasonChip.reason !== 'ambiguous' && (
            <Chip tone="orange" title={tx('impCardOfxAmbiguousShort')}>{tx('impCardOfxAmbiguousChip')}</Chip>
          )}
          {section === 'new' && proposal.futureInstallments > 0 && (
            <Chip tone="blue">+{countLabel(proposal.futureInstallments, 'parcela futura', 'parcelas futuras')}</Chip>
          )}
          {group.missingRefs.length > 0 && (
            <Chip tone="orange" title={group.missingRefs.join('\n')}>
              {countLabel(group.missingRefs.length, 'linha ausente', 'linhas ausentes')}
            </Chip>
          )}
        </div>
        <LineList lines={group.lines} currency={currency} />
        {onChoice && choice && isValuePair(proposal) && <PairChoice group={group} choice={choice} disabled={disabled || !group.sendable} onChoice={onChoice} />}
        {onOtherPerson && people.length > 0 && isOtherPersonAssignable(group) && (
          <OtherPersonSelect group={group} people={people} value={otherPeople[proposal.group] ?? ''} disabled={disabled || !checked} onChange={onOtherPerson} />
        )}
        {counterpart && <p data-counterpart className={`mt-1 text-xs ${MUTED_CLS}`}>{counterpart}</p>}
      </td>
      {section === 'advance' && (
        <td data-label={headers[1]} className={`${TD_CLS} min-w-[240px]`}>
          <div className="space-y-0.5 min-w-0">
            <p className="font-medium text-gray-900 dark:text-white">{ADVANCE_PAYMENT_HEADLINE()}</p>
            <p className={`text-xs ${MUTED_CLS}`}>{advancePaymentEffect(group.lines, (value) => formatCurrency(value, currency), fmtDate)}</p>
          </div>
        </td>
      )}
      {twoColumns && section !== 'advance' && (
        <>
          <td data-label={headers[1]} className={`${TD_CLS} min-w-[180px]`}>
            {proposalHeadline(proposal) !== null && proposal.target
              ? <MergeCell proposal={proposal} netCents={group.netCents} currency={currency} />
              : proposal.target ? <TargetCell target={proposal.target} currency={currency} /> : <span className={MUTED_CLS}>—</span>}
          </td>
          <td data-label={headers[2]} className={`${TD_CLS} min-w-[180px]`}>
            {proposal.result ? <ResultCell result={proposal.result} /> : <span className={MUTED_CLS}>—</span>}
          </td>
        </>
      )}
      {section === 'reversal' && <td data-label={headers[1]} className={`${TD_CLS} whitespace-nowrap`}>{money(group.netCents, currency)}</td>}
      {section === 'other' && <td data-label={headers[1]} className={`${TD_CLS} ${MUTED_CLS}`}>{tx('impCardOfxUnknownKind')}</td>}
    </tr>
  );
};

function SECTION_HEADERS(): Record<CardOfxGroupSection, string[]> {
  return {
  matched: [importTx('impCardOfxInOfx'), importTx('impCardOfxInSheet'), importTx('impCardOfxHowItEnds')],
  futures: [importTx('impCardOfxInOfx'), importTx('impCardOfxFutureInstallment'), importTx('impCardOfxHowItEnds')],
  new: [importTx('impCardOfxNewPurchase')],
  reversal: [importTx('impCardOfxInOfx'), importTx('impCardOfxSumWord')],
  advance: [importTx('impCardOfxPaymentInOfx'), importTx('impCardOfxHowItEnds')],
  other: [importTx('impCardOfxInOfx'), importTx('impCardOfxTypeWord')],
  };
}

interface GroupSectionProps {
  id: string; title: string; groups: CardOfxGroupView[]; selection: CardOfxSelection; disabled: boolean; currency: CurrencyCode;
  hint?: ReactNode; bulk?: { selectAll: string; clear: string }; children?: ReactNode;
  onToggle: (group: CardOfxGroupView, checked: boolean) => void; onSelectAll: (groups: CardOfxGroupView[]) => void;
  onClear: (groups: CardOfxGroupView[]) => void;
  people?: readonly Person[]; otherPeople?: Readonly<Record<string, string>>; onOtherPerson?: (group: string, personId: string) => void;
  apart?: Readonly<CardOfxApart>; onChoice?: (group: CardOfxGroupView, choice: CardOfxPairChoice) => void;
}

/** One section of proposals: a checkbox per group (a group goes in with all of its OFX lines). */
const GroupSection = ({
  id, title, groups, selection, disabled, currency, hint, bulk, children, onToggle, onSelectAll, onClear, people, otherPeople, onOtherPerson, apart, onChoice,
}: GroupSectionProps) => {
  const tx = useImportTx();
  if (groups.length === 0) return null;
  const section = groups[0].section;
  const ticked = groups.filter((group) => isGroupSelected(selection, group)).length;
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-2 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <h4 id={`${id}-title`} className={H4_CLS}>{title} ({groups.length})</h4>
          {section !== 'other' && <span className={`text-xs ${MUTED_CLS}`}>{countLabel(ticked, 'marcada', 'marcadas')}</span>}
        </div>
        {bulk && (
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => onSelectAll(groups)} disabled={disabled} className={LINK_CLS}>{bulk.selectAll}</button>
            <button type="button" onClick={() => onClear(groups)} disabled={disabled} className={LINK_CLS}>{bulk.clear}</button>
          </div>
        )}
      </div>
      {hint && <p className={`text-xs ${MUTED_CLS}`}>{hint}</p>}
      {children}
      <div className={TABLE_WRAP_CLS}>
        <table className="stack-table w-full text-sm">
          <thead>
            <tr className={THEAD_ROW_CLS}>
              <th className={`${TH_CLS} w-8`} aria-label={tx('impIncludeAria')} />
              {SECTION_HEADERS()[section].map((label) => <th key={label} className={TH_CLS}>{label}</th>)}
            </tr>
          </thead>
          <tbody className={TBODY_CLS}>
            {groups.map((group, index) => (
              <GroupRow key={`${index}-${group.proposal.group}`} group={group} checked={isGroupSelected(selection, group)} disabled={disabled}
                currency={currency} onToggle={onToggle} people={people} otherPeople={otherPeople} onOtherPerson={onOtherPerson}
                choice={apart ? groupChoice(selection, apart, group) : undefined} onChoice={onChoice} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

/** The new lines came unticked because the month already has sheet rows: what is left on each side. */
const NewLinesNoticeBox = ({ notice, currency }: { notice: CardOfxNewLinesNotice; currency: CurrencyCode }) => {
  const tx = useImportTx();
  return (
  <div role="note" className={NOTICE_BOX_CLS}>
    <p className="font-medium">{tx('impCardOfxMonthHasRows')}</p>
    <p>
      {tx('impCardOfxNoticeBody', { ofxCount: countLabel(notice.ofxLines, tx('impTxOne'), tx('impTxMany')), ofxAmount: money(notice.ofxCents, currency), sheetCount: countLabel(notice.sheetRows, tx('impSheetTxOne'), tx('impSheetTxMany')), sheetAmount: money(notice.sheetCents, currency) })}
    </p>
  </div>
  );
};

interface CategoryTableProps {
  entries: MaxFinCategoryMapEntry[]; choices: Record<string, MaxFinCategoryTargetInput>; customCategories: Category[];
  disabled: boolean; onChange: (entry: MaxFinCategoryMapEntry, value: string) => void;
}

/** Category of the new lines, per merchant (the choices are remembered with the monthly sheet ones). */
const CategoryTable = ({ entries, choices, customCategories, disabled, onChange }: CategoryTableProps) => {
  const tx = useImportTx();
  const { t } = useI18n();
  if (entries.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-medium text-gray-700 dark:text-gray-200 mb-1">{tx('impCardOfxCategoryByMerchant')}</p>
      <div className={TABLE_WRAP_CLS}>
        <table className="stack-table w-full text-sm">
          <thead>
            <tr className={THEAD_ROW_CLS}>
              <th className={TH_CLS}>{tx('impMerchant')}</th>
              <th className={TH_CLS}>{tx('impCardOfxTypeWord')}</th>
              <th className={`${TH_CLS} text-right`}>{tx('impLinesWord')}</th>
              <th className={TH_CLS}>{tx('impCardOfxCategoryInPrumo')}</th>
            </tr>
          </thead>
          <tbody className={TBODY_CLS}>
            {entries.map((entry) => {
              const key = categoryChoiceKey(entry.type, entry.key);
              // `choices` holds validated targets only, so the value always has a matching option below.
              const value = targetToSelectValue(choices[key] ?? { kind: 'default' });
              const customs = customCategories.filter((c) => c.type === entry.type);
              const isIncome = entry.type === 'INCOME';
              return (
                <tr key={key}>
                  <td data-label={tx('impMerchant')} className={`${TD_CLS} max-w-[240px] truncate`} title={entry.key || undefined}>
                    {entry.key || <span className={`italic ${MUTED_CLS}`}>{tx('impCardOfxNoMerchant')}</span>}
                  </td>
                  <td data-label={tx('impCardOfxTypeWord')} className={`${TD_CLS} whitespace-nowrap ${MUTED_CLS}`}>{isIncome ? tx('impCardOfxCreditWord') : tx('impCardOfxExpenseWord')}</td>
                  <td data-label={tx('impLinesWord')} className={`${TD_CLS} text-right`}>{entry.count}</td>
                  <td data-label={tx('impCardOfxCategoryInPrumo')} className={TD_CLS}>
                    <select value={value} disabled={disabled} aria-label={tx('impCardOfxCategoryFor', { key: entry.key || tx('impCardOfxNoMerchantWord') })} className={SELECT_SM_CLS}
                      onChange={(e) => onChange(entry, e.target.value)}>
                      <optgroup label={tx('impSystemGroup')}>
                        {systemCategoryNames(entry.type).map((name) => (
                          <option key={name} value={`system:${name}`}>{getCategoryDisplayName(name, t as unknown as Record<string, string>, customCategories)}</option>
                        ))}
                      </optgroup>
                      {customs.length > 0 && (
                        <optgroup label={tx('impYourCategories')}>
                          {customs.map((c) => <option key={c.id} value={`custom:${c.id}`}>{c.name}</option>)}
                        </optgroup>
                      )}
                      {entry.key && <option value="create">Criar nova: {entry.key}</option>}
                      <option value="default">{isIncome ? tx('impCardOfxDefaultIncome') : tx('impCardOfxDefaultExpense')}</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/** Lines already in Prumo: collapsed (a re-import lists every line here). */
const ReconciledSection = ({ lines, currency }: { lines: CardOfxLine[]; currency: CurrencyCode }) => {
  const tx = useImportTx();
  const [expanded, setExpanded] = useState(false);
  if (lines.length === 0) return null;
  const Icon = expanded ? ChevronDown : ChevronRight;
  return (
    <section className="space-y-2 min-w-0">
      <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}
        className={`inline-flex items-center gap-1 ${H4_CLS} hover:opacity-70`}>
        <Icon className="h-4 w-4" aria-hidden="true" />
        Já conciliadas ({lines.length})
      </button>
      <p className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxAlreadyInPrumo')}</p>
      {expanded && <div className="rounded-md border border-gray-200 dark:border-gray-800 p-3 text-sm"><LineList lines={lines} currency={currency} /></div>}
    </section>
  );
};

const SheetOnlySection = ({ rows, currency }: { rows: CardOfxSheetOnly[]; currency: CurrencyCode }) => {
  const tx = useImportTx();
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="card-ofx-sheet-only-title" className="space-y-2 min-w-0">
      <h4 id="card-ofx-sheet-only-title" className={H4_CLS}>Na planilha, mas não na fatura ({rows.length})</h4>
      <p className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxWarnOnly')}</p>
      <div className={TABLE_WRAP_CLS}>
        <table className="stack-table w-full text-sm">
          <thead>
            <tr className={THEAD_ROW_CLS}>
              <th className={TH_CLS}>{tx('impDate')}</th>
              <th className={TH_CLS}>{tx('impDescription')}</th>
              <th className={`${TH_CLS} text-right`}>{tx('impAmount')}</th>
            </tr>
          </thead>
          <tbody className={TBODY_CLS}>
            {rows.map((row, index) => (
              <tr key={`${index}-${row.transactionId}`}>
                <td data-label={tx('impDate')} className={`${TD_CLS} whitespace-nowrap ${MUTED_CLS}`}>{fmtDate(row.date)}</td>
                <td data-label={tx('impDescription')} className={`${TD_CLS} max-w-[320px] truncate`} title={row.description}>{row.description}</td>
                <td data-label={tx('impAmount')} className={`${TD_CLS} whitespace-nowrap text-right`}>{signedAmount(row.amount, row.type, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

interface PaymentBlockProps {
  payment: CardOfxPayment; choice: CardOfxPaymentChoice; accounts: Account[]; problem: string | null; disabled: boolean;
  currency: CurrencyCode; accountName: (id: string) => string; onChange: (patch: Partial<CardOfxPaymentChoice>) => void;
}

/** The "Pagamento recebido" that pays the previous invoice: adjust the recorded payment, or create it. */
const PaymentBlock = ({ payment, choice, accounts, problem, disabled, currency, accountName, onChange }: PaymentBlockProps) => {
  const tx = useImportTx();
  const month = monthKeyLabel(payment.invoiceMonthKey);
  const amount = formatCurrency(payment.amount, currency);
  const when = fmtDate(payment.date);
  const { recorded } = payment;
  const sources = paymentSourceAccounts(accounts);
  const actionable = isPaymentActionable(payment);
  const needsSource = paymentNeedsSource(payment);
  return (
    <section aria-labelledby="card-ofx-payment-title" className={BOX_CLS}>
      <h4 id="card-ofx-payment-title" className={H4_CLS}>Pagamento da fatura de {month}</h4>
      <p className="text-sm text-gray-900 dark:text-white">No OFX: <strong className="font-medium">{amount}</strong> em {when} (Pagamento recebido).</p>
      {recorded && (
        <p className={`text-sm ${MUTED_CLS}`}>
          {tx('impRecordedLine', { amount: formatCurrency(recorded.amount, currency), date: fmtDate(recorded.date) })}
          {recorded.sourceAccountId ? tx('impRecordedFromAccount', { name: accountName(recorded.sourceAccountId) }) : ''}.
        </p>
      )}
      {payment.proposal === 'ok' && <p className={`text-sm ${MUTED_CLS}`}>Mesmo valor e data: nada a fazer.</p>}
      {paymentExceedsNotice(payment, (value) => formatCurrency(value, currency)) && (
        <p data-payment-exceeds role="note" className="text-sm text-orange-700 dark:text-orange-300">{paymentExceedsNotice(payment, (value) => formatCurrency(value, currency))}</p>
      )}
      {actionable && (
        <>
          {payment.proposal === 'create' && !recorded && <p className={`text-sm ${MUTED_CLS}`}>{tx('impCardOfxNoPaymentRecorded')}</p>}
          <label htmlFor="card-ofx-payment" className="inline-flex items-center gap-2 text-sm text-gray-900 dark:text-gray-100 cursor-pointer">
            <input id="card-ofx-payment" type="checkbox" checked={choice.apply} disabled={disabled} className={CHECKBOX_CLS}
              onChange={(e) => onChange({ apply: e.target.checked })} />
            {payment.proposal === 'adjust' && recorded
              ? tx('impCardOfxReplacePayment', { recorded: `${formatCurrency(recorded.amount, currency)} em ${fmtDate(recorded.date)}`, amount, when })
              : tx('impCardOfxRecordPayment', { amount, when })}
          </label>
          {payment.proposal === 'adjust' && (
            <p className={`text-xs ${MUTED_CLS}`}>
              O pagamento atual é desfeito e registrado de novo; se houver mais de um pagamento registrado para essa fatura, eles viram um só.
            </p>
          )}
          {needsSource && choice.apply && (
            <div className="max-w-sm">
              {payment.proposal === 'adjust' && (
                <p className={`mb-1 text-xs ${MUTED_CLS}`}>{tx('impCardOfxPaymentNoSource')}</p>
              )}
              <label htmlFor="card-ofx-payment-source" className={LABEL_CLS}>{tx('impCardOfxSourceAccount')}</label>
              <select id="card-ofx-payment-source" value={choice.sourceAccountId} disabled={disabled} className={INPUT_CLS}
                aria-describedby={problem ? 'card-ofx-payment-problem' : undefined} onChange={(e) => onChange({ sourceAccountId: e.target.value })}>
                <option value="">{tx('impSelectAccountOpt')}</option>
                {sources.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
              {problem && <p id="card-ofx-payment-problem" className="mt-1 text-xs text-red-600 dark:text-red-400">{problem}</p>}
            </div>
          )}
          {payment.proposal === 'adjust' && !needsSource && (
            <p className={`text-xs ${MUTED_CLS}`}>{tx('impSameSourceNote')}</p>
          )}
        </>
      )}
      {!isPaymentActionable(payment) && payment.proposal !== 'ok' && (
        <p className={`text-sm ${MUTED_CLS}`}>{tx('impCardOfxUnknownPayment')}</p>
      )}
    </section>
  );
};

/** Payment lines other than the one of the previous invoice: paired with a sheet credit, or information only. */
const AdvancePayments = ({ lines, paired, currency }: { lines: CardOfxLine[]; paired: CardOfxLine[]; currency: CurrencyCode }) => {
  const tx = useImportTx();
  if (lines.length === 0 && paired.length === 0) return null;
  return (
    <section aria-labelledby="card-ofx-advance-title" className={BOX_CLS}>
      <h4 id="card-ofx-advance-title" className={H4_CLS}>Pagamentos antecipados ({lines.length + paired.length})</h4>
      {paired.length > 0 && (
        <p className={`text-xs ${MUTED_CLS}`}>
          {countLabel(paired.length, tx('impCardOfxPairedOne'), tx('impCardOfxPairedMany'))}: {tx('impCardOfxSeeMatched')}.
        </p>
      )}
      {lines.length > 0 && (
        <>
          <p className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxNoSheetPair')}</p>
          <div className="text-sm"><LineList lines={lines} currency={currency} /></div>
        </>
      )}
    </section>
  );
};

const OrphanLines = ({ lines, currency }: { lines: CardOfxLine[]; currency: CurrencyCode }) => {
  const tx = useImportTx();
  if (lines.length === 0) return null;
  return (
    <section aria-labelledby="card-ofx-orphans-title" className={BOX_CLS}>
      <h4 id="card-ofx-orphans-title" className={H4_CLS}>Outras linhas do OFX ({lines.length})</h4>
      <p className={`text-xs ${MUTED_CLS}`}>{tx('impCardOfxNoServerProposal')}</p>
      <div className="text-sm"><LineList lines={lines} currency={currency} /></div>
    </section>
  );
};

interface PreviewFooterProps {
  built: CardOfxBuiltConfirm; blocker: CardOfxBlocker | null; payment: CardOfxPayment | null; busy: boolean; isConfirming: boolean;
  confirmError: string | null; currency: CurrencyCode; accountName: (id: string) => string;
  /** Absent in a queue: going back would swap the file. */
  onBack?: () => void; onConfirm: () => void; onRefresh: () => void;
  /** "Confirmar e continuar" while more files follow. */
  confirmLabel?: string;
}

/** Numbers come from buildCardOfxConfirm, the same groups the request is built from. */
const PreviewFooter = ({
  built, blocker, payment, busy, isConfirming, confirmError, currency, accountName, onBack, onConfirm, onRefresh,
  confirmLabel,
}: PreviewFooterProps) => {
  const tx = useImportTx();
  const confirmLabelText = confirmLabel ?? tx('impConfirmImport');
  const { totals } = built;
  // After a failed confirm the preview is stale: nothing about the payment is promised until it is refreshed.
  const stale = blocker?.code === 'needs-refresh';
  const parts: string[] = [];
  if (totals.enriched.groups > 0) parts.push(`${totals.enriched.groups} a enriquecer`);
  if (totals.consumed.groups > 0) {
    parts.push(`${countLabel(totals.consumed.groups, 'parcela futura', 'parcelas futuras')} a consumir`);
  }
  if (totals.created.groups > 0) parts.push(`${countLabel(totals.created.lines, 'nova', 'novas')} (${money(totals.created.cents, currency)})`);
  if (totals.reversal.groups > 0) parts.push(countLabel(totals.reversal.groups, 'par compra/estorno', 'pares compra/estorno'));
  if (totals.advance.groups > 0) parts.push(countLabel(totals.advance.groups, 'pagamento antecipado a registrar', 'pagamentos antecipados a registrar'));
  // Exactly what the request carries: the source account appears only when the payment needs one.
  const othersText = otherPeopleSummary(totals.otherPeople);
  if (othersText) parts.push(othersText);
  const sourceId = built.payload.payment?.sourceAccountId ?? '';
  const sourceText = sourceId ? tx('impCardOfxFromAccount', { name: accountName(sourceId) }) : '';
  const promise = payment && totals.payment.action
    ? totals.payment.action === 'adjust'
      ? tx('impCardOfxPaymentRedo', { month: monthKeyLabel(payment.invoiceMonthKey), amount: formatCurrency(payment.amount, currency), date: fmtDate(payment.date), source: sourceText })
      : tx('impCardOfxPaymentRecord', { month: monthKeyLabel(payment.invoiceMonthKey), amount: formatCurrency(payment.amount, currency), date: fmtDate(payment.date), source: sourceText })
    : null;
  return (
    <div className="pt-3 border-t border-gray-200 dark:border-gray-800 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 text-sm min-w-0">
          <p className="text-gray-900 dark:text-white">
            {countLabel(totals.groups, 'proposta marcada', 'propostas marcadas')}
            {parts.length > 0 && <> · {parts.join(' · ')}</>}
          </p>
          {promise && !stale && <p className={MUTED_CLS}>{promise}</p>}
        </div>
        <div className="flex flex-wrap gap-3">
          {onBack && (
            <button type="button" onClick={onBack} disabled={busy} className={BTN_SECONDARY}>
              <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
              {tx('impBack')}
            </button>
          )}
          <button type="button" onClick={onConfirm} disabled={busy || blocker !== null} title={blocker?.message}
            aria-describedby={blocker ? BLOCKER_ID : undefined} className={BTN_PRIMARY}>
            {isConfirming ? tx('impImporting') : confirmLabelText}
          </button>
        </div>
      </div>
      {blocker && (
        <p id={BLOCKER_ID}
          className={`text-xs ${blocker.code === 'none-selected' || blocker.code === 'nothing-to-do' ? MUTED_CLS : 'text-red-600 dark:text-red-400'}`}>
          {blocker.message}
        </p>
      )}
      {confirmError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">{confirmError}</p>
          <button type="button" onClick={onRefresh} disabled={busy} className={BTN_SECONDARY_SM}>{tx('impRefreshPreview')}</button>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Step 3: result
// ---------------------------------------------------------------------------

function REVIEW_BUTTON_LABEL(): string {
  return importTx('impCardOfxReviewButton');
}
function REVIEW_HINT(): string {
  return importTx('impCardOfxReviewHint');
}

const ReviewButton = ({ onReview }: { onReview: () => void }) => (
  <button type="button" onClick={onReview} title={REVIEW_HINT()} className={BTN_SECONDARY}>
    <ClipboardCheck className="h-4 w-4 mr-2" aria-hidden="true" />
    {REVIEW_BUTTON_LABEL()}
  </button>
);

const ResultStep = ({ result, lines, onClose, onReview }: { result: CardOfxConfirmResponse; lines: string[]; onClose: () => void; onReview: () => void }) => {
  const tx = useImportTx();
  const warnings = result.warnings ?? [];
  return (
    <div className="space-y-4 min-w-0">
      <div>
        <h4 className={H4_CLS}>{tx('impImportDone')}</h4>
        {lines.length > 0 ? (
          <ul className="mt-1 text-sm text-gray-900 dark:text-white list-disc list-inside space-y-1">
            {lines.map((line, index) => <li key={index}>{line}</li>)}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-gray-900 dark:text-white">{tx('impCardOfxNothingChanged')}</p>
        )}
      </div>
      {warnings.length > 0 && (
        <div>
          <h4 className={`${H4_CLS} mb-1`}>{countLabel(warnings.length, 'aviso', 'avisos')}</h4>
          <ul className={`${WARN_BOX_CLS} max-h-64 overflow-y-auto`}>
            {warnings.map((warning, index) => <li key={index}>{warning}</li>)}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <ReviewButton onReview={onReview} />
        <button type="button" onClick={onClose} autoFocus className={BTN_PRIMARY}>{tx('impClose')}</button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Queue: final summary
// ---------------------------------------------------------------------------

/** A file the loop or the user found with nothing to apply is "already reconciled" for an invoice. */
const CARD_STATUS_TEXT = { get uptodate() { return importTx('impQueueReconciled'); } } as const;

interface QueueSummaryProps {
  state: QueueState; results: ReadonlyArray<{ name: string; data: CardOfxConfirmResponse }>; onClose: () => void; onReview: () => void;
}

const QueueSummary = ({ state, results, onClose, onReview }: QueueSummaryProps) => {
  const tx = useImportTx();
  const counts = queueSummaryLine(state, { done: [tx('impCardOfxBillImportedOne'), tx('impCardOfxBillImportedMany')], skipped: [tx('impCardOfxSkipOne'), tx('impCardOfxSkipMany')], uptodate: [tx('impCardOfxAlreadyOne'), tx('impCardOfxAlreadyMany')], failed: [tx('impCardOfxFailedWord'), tx('impCardOfxFailedWord')] });
  const warnings = results.flatMap((r) => (r.data.warnings ?? []).map((warning) => `${r.name}: ${warning}`));
  return (
    <div className="space-y-4 min-w-0">
      <div>
        <h4 className={H4_CLS}>{tx('impImportDone')}</h4>
        <p className="mt-1 text-sm text-gray-900 dark:text-white">{counts || tx('impCardOfxNoBillImported')}.</p>
        {results.length > 0 && (
          <p className={`mt-1 text-sm ${MUTED_CLS}`}>Total: {cardQueueTotalsLine(sumCardOfxResults(results.map((r) => r.data)))}.</p>
        )}
      </div>
      <QueueProgressList state={state} statusText={CARD_STATUS_TEXT} />
      {warnings.length > 0 && (
        <div>
          <h4 className={`${H4_CLS} mb-1`}>{countLabel(warnings.length, 'aviso', 'avisos')}</h4>
          <ul className={`${WARN_BOX_CLS} max-h-64 overflow-y-auto`}>
            {warnings.map((warning, index) => <li key={index}>{warning}</li>)}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <ReviewButton onReview={onReview} />
        <button type="button" onClick={onClose} autoFocus className={BTN_PRIMARY}>{tx('impClose')}</button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

interface ImportCardOfxDialogProps {
  open: boolean;
  onClose: () => void;
  /** Credit card account the invoice belongs to. */
  accountId: string;
  /** Defaults to the household from useDefaultHousehold (same as the sibling dialogs). */
  householdId?: string;
  /** File handed over by the generic import: the preview starts as soon as the dialog opens. */
  initialFile?: File | null;
  /**
   * Several invoices, already in the order to import (oldest first): they go one after the other, each one
   * previewed only after the previous one was confirmed (or skipped). Read when the dialog opens.
   */
  files?: File[];
}

const ImportCardOfxDialog = ({ open, onClose, accountId, householdId: householdIdProp, initialFile = null, files }: ImportCardOfxDialogProps) => {
  const tx = useImportTx();
  const { householdId: defaultHouseholdId } = useDefaultHousehold();
  const householdId = householdIdProp ?? defaultHouseholdId;
  const { success, error: showError, showToast } = useToastContext();
  const { baseCurrency } = useCurrency();

  const { data: accountsData } = useAccounts({ householdId: householdId ?? '' });
  const accounts = useMemo(() => accountsData?.accounts ?? [], [accountsData]);
  const { data: categoriesData } = useCategories({ householdId });
  const customCategories = useMemo(() => (categoriesData ?? []).filter((c) => !c.isSystem), [categoriesData]);
  const customIdsByType = useMemo<Record<MaxFinTransactionType, ReadonlySet<string>>>(() => ({
    INCOME: new Set(customCategories.filter((c) => c.type === CategoryType.INCOME).map((c) => c.id)),
    EXPENSE: new Set(customCategories.filter((c) => c.type === CategoryType.EXPENSE).map((c) => c.id)),
  }), [customCategories]);

  const previewMutation = useCardOfxPreview();
  const confirmMutation = useCardOfxConfirm();
  const installmentPlan = useInstallmentPlan();
  // P50 09: the correction (or the closing of the check) that is running: one at a time.
  const [checkRunning, setCheckRunning] = useState<string | null>(null);
  /** P50 12: the refusal of the last correction of each item of the check, shown on that item only. */
  const [checkErrors, setCheckErrors] = useState<Record<string, string>>({});
  const checkBusyRef = useRef(false);
  const [checkWarningsOpen, setCheckWarningsOpen] = useState(false);
  const isPreviewing = previewMutation.isPending;
  const isConfirming = confirmMutation.isPending;

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<CardOfxPreviewResponse | null>(null);
  // The month applied with "Reprocessar"; monthInput is what the month field shows.
  const [monthOverride, setMonthOverride] = useState<MaxFinMonth | null>(null);
  const [monthInput, setMonthInput] = useState('');
  const [selection, setSelection] = useState<CardOfxSelection>({});
  /** Possible pairs the user keeps apart ("create another"). */
  const [apart, setApart] = useState<CardOfxApart>({});
  const [paymentChoice, setPaymentChoice] = useState<CardOfxPaymentChoice>(() => defaultPaymentChoice(null));
  const [categoryChoices, setCategoryChoices] = useState<Record<string, MaxFinCategoryTargetInput>>({});
  // Group -> person of the lines that belong to someone else (cleared with the preview).
  const [otherPeople, setOtherPeople] = useState<Record<string, string>>({});
  const { data: peopleData } = usePeople(householdId);
  const people = useMemo(() => (peopleData ?? []).filter((person) => person.isActive), [peopleData]);
  useEffect(() => {
    if (preview === null) setOtherPeople({});
  }, [preview]);
  const handleOtherPerson = (group: string, personId: string) => setOtherPeople((current) => setOtherPerson(current, group, personId));
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [result, setResult] = useState<CardOfxConfirmResponse | null>(null);
  // "Revisar lançamentos sem comprovante" is open on top of this dialog: ESC belongs to it.
  const [reviewOpen, setReviewOpen] = useState(false);
  const reviewOpenRef = useRef(false);
  reviewOpenRef.current = reviewOpen;
  // Last applied preview: the next one keeps the choices of the groups that did not change.
  const lastPreviewRef = useRef<CardOfxPreviewResponse | null>(null);
  // Latest-wins guard: a preview run only touches state while it is the newest run of a mounted dialog.
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  // Synchronous twin of isConfirming: guards closing and a second confirm before React re-renders.
  const confirmingRef = useRef(false);
  // Latest custom categories, read after awaits so a refetch that lands mid-preview is not lost.
  const customIdsRef = useRef(customIdsByType);
  // Latest runPreview, for the preview started by the open effect.
  const runPreviewRef = useRef<RunPreview>(async () => 'error');

  // Queue of invoices (the `files` prop). The files are read when the dialog opens.
  const queueFilesRef = useRef<File[]>(files ?? NO_FILES);
  queueFilesRef.current = files ?? NO_FILES;
  const [queue, setQueue] = useState<QueueState | null>(null);
  // Account the payment of the previous invoice comes from, chosen once for the whole queue.
  const [queueSource, setQueueSource] = useState('');
  const queueSourceRef = useRef('');
  // Why "apply the default" stopped, shown above the file it stopped at.
  const [queueStop, setQueueStop] = useState<string | null>(null);
  const [queueResults, setQueueResults] = useState<Array<{ name: string; data: CardOfxConfirmResponse }>>([]);
  // The loop "apply the default to the rest" is running: nothing else may touch the queue and the dialog cannot close.
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  const accountsRef = useRef(accounts);
  // Preview the loop got for the file it stopped at: shown as is, without asking the server again.
  const loopPreviewRef = useRef<{ index: number; data: CardOfxPreviewResponse } | null>(null);
  // Latest startFile, for the open effect.
  const startFileRef = useRef<(index: number, adopt?: CardOfxPreviewResponse, autoPreview?: boolean) => void>(() => undefined);
  // Index of the file of the queue that was confirmed last: it cannot be confirmed again in the gap before the queue moves on.
  const confirmedIndexRef = useRef(-1);

  useEffect(() => {
    customIdsRef.current = customIdsByType;
  }, [customIdsByType]);

  useEffect(() => {
    accountsRef.current = accounts;
  }, [accounts]);

  // A queue of several invoices refreshes the rest of the app once, at the end (or when it stops, or on closing).
  const { deferInvalidation, flushInvalidations } = confirmMutation;
  useEffect(() => {
    deferInvalidation(queue !== null && shouldDeferInvalidation(queue.items.length));
  }, [queue, deferInvalidation]);
  const queueIsFinished = queue !== null && isQueueFinished(queue);
  useEffect(() => {
    if (queueIsFinished) flushInvalidations();
  }, [queueIsFinished, flushInvalidations]);
  useEffect(() => () => flushInvalidations(), [flushInvalidations]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset everything whenever the dialog opens; a file handed over by the generic import starts the preview.
  // Closing invalidates any preview still in flight.
  useEffect(() => {
    if (!open) return;
    const handedOver = initialFile ? validateCardOfxFile(initialFile) : null;
    setFile(initialFile && !handedOver ? initialFile : null);
    setPreview(null);
    setMonthOverride(null);
    setMonthInput('');
    setSelection({});
    setApart({});
    setPaymentChoice(defaultPaymentChoice(null));
    setCategoryChoices({});
    setFormError(handedOver);
    setConfirmError(null);
    setResult(null);
    setReviewOpen(false);
    lastPreviewRef.current = null;
    setQueueSource('');
    queueSourceRef.current = '';
    setQueueStop(null);
    setQueueResults([]);
    setApplying(false);
    applyingRef.current = false;
    confirmedIndexRef.current = -1;
    loopPreviewRef.current = null;
    const queued = queueFilesRef.current;
    if (queued.length > 0) {
      setQueue(createQueue(queued.map((f) => f.name)));
      startFileRef.current(0);
    } else {
      setQueue(null);
      if (initialFile && !handedOver) void runPreviewRef.current(initialFile);
    }
    return () => {
      seqRef.current += 1;
      flushInvalidations();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile]);

  // Body scroll lock (same pattern as the sibling dialogs).
  useEffect(() => {
    if (!open) return;
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, [open]);

  // ESC closes, except while a confirm request is in flight.
  useEffect(() => {
    if (!open) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmingRef.current && !applyingRef.current && !reviewOpenRef.current) onClose();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [open, onClose]);

  // What each category select shows and the request sends: the choice while it is valid, else the suggestion.
  const effectiveChoices = useMemo(
    () => (preview ? resolveCategoryChoices(preview.categoryMap ?? [], categoryChoices, {}, customIdsByType) : {}),
    [preview, categoryChoices, customIdsByType],
  );
  // One source for the numbers on screen and the request.
  const built = useMemo(
    () => (preview ? buildCardOfxConfirm(preview, selection, effectiveChoices, paymentChoice, { accounts, customIdsByType, otherPeople, apart }) : null),
    [preview, selection, effectiveChoices, paymentChoice, accounts, customIdsByType, otherPeople, apart],
  );

  // The statement closing for the selection on screen (the server's numbers for its default, recomputed otherwise).
  const closing = useMemo(
    () => (preview && built ? buildClosingView(preview.closing, built.sections.groups, selection, apart) : null),
    [preview, built, selection, apart],
  );

  // P50 09: a server that answers `check` gets the check (three groups, one correction at a time); an older one, the old screen.
  const checkView = useMemo(() => (preview ? buildCheckView(preview) : null), [preview]);

  if (!open) return null;

  const isRefreshing = isPreviewing && preview !== null;
  const busy = isRefreshing || isConfirming;
  // A failed confirm may have applied part of the proposals: the preview on screen is stale until it runs again.
  const blocker = preview ? cardOfxConfirmBlocker(built, confirmError !== null) : null;
  const accountName = (id: string): string => accounts.find((a) => a.id === id)?.name ?? '—';
  const cardName = accountName(preview?.accountId ?? accountId);
  const sections = built?.sections ?? null;
  const notice = sections ? newLinesNotice(sections) : null;
  // Closing is blocked while the confirm request is in flight (and while the loop of a queue runs): the import must
  // not be abandoned halfway.
  const requestClose = () => {
    if (confirmingRef.current || isConfirming || applyingRef.current || checkBusyRef.current) return;
    // Closing the check records the refs of what matches (only refs: no row is created or changed).
    if (checkView && hasPendingRefs(checkView) && !result && !queue) {
      void handleCheckFinish(true);
      return;
    }
    onClose();
  };
  const queueFinished = queue !== null && isQueueFinished(queue);
  const cardAccount = accounts.find((a) => a.id === (preview?.accountId ?? accountId));
  const showClosingNotice = lacksClosingDay(cardAccount) && !result && !queueFinished;
  const derivedNotice = !result && !queueFinished ? derivedClosingNotice(cardAccount) : null;
  const queueBusy = isPreviewing || isConfirming || applying;
  // What the buttons of the queue do for the file on screen: a file with nothing to apply never stalls the queue.
  const queueControls = queue ? cardQueueControls({ busy: queueBusy, hasBuilt: !!built && !!preview, blocker }) : null;
  const queuePhase = currentPhase({
    previewing: isPreviewing || applying, confirming: isConfirming, hasPreview: !!preview && !!built, nothingToApply: blocker?.code === 'nothing-to-do',
  });

  /** The payment source chosen for the queue fills the one of the file while that one is still empty. */
  const withQueueSource = (choice: CardOfxPaymentChoice): CardOfxPaymentChoice =>
    choice.sourceAccountId || !queueSourceRef.current ? choice : { ...choice, sourceAccountId: queueSourceRef.current };

  /** Merges a preview into the state: the choices of the user survive for the groups that did not change. */
  const adoptPreview = (data: CardOfxPreviewResponse) => {
    const prev = lastPreviewRef.current;
    lastPreviewRef.current = data;
    const groups = buildCardOfxSections(data).groups;
    setPreview(data);
    setConfirmError(null);
    setSelection((current) => reconcileGroupSelection(prev?.proposals ?? [], current, groups));
    // A choice to create apart survives only for a pair that is still there.
    setApart((current) => Object.fromEntries(groups.filter((g) => g.sendable && isValuePair(g.proposal) && current[g.proposal.group] === true).map((g) => [g.proposal.group, true])));
    setPaymentChoice((current) => withQueueSource(reconcilePaymentChoice(prev?.payment ?? null, current, data.payment)));
    setCategoryChoices((current) =>
      resolveCategoryChoices(data.categoryMap ?? [], current, loadSavedCategoryChoices(data.householdId || householdId), customIdsRef.current));
    setMonthInput(monthToInputValue(data.month));
  };

  /** Runs the preview and merges the result into the state, unless a newer run or a close got ahead of it. */
  const runPreview: RunPreview = async (target, opts) => {
    seqRef.current += 1;
    const run = seqRef.current;
    const isCurrent = () => mountedRef.current && run === seqRef.current;
    try {
      const data = await previewMutation.mutateAsync({ accountId, options: opts, file: target });
      if (!isCurrent()) return 'stale';
      adoptPreview(data);
      return 'ok';
    } catch (err: unknown) {
      if (!isCurrent()) return 'stale';
      showError(getErrorMessage(err, tx('impCardOfxCouldNotPreview')));
      return 'error';
    }
  };
  runPreviewRef.current = runPreview;

  // ---- Queue ----------------------------------------------------------------------------------------------

  /** Puts the file of the queue at `index` on screen: clean state, then its preview (or the one already at hand). */
  const startFile = (index: number, adopt?: CardOfxPreviewResponse, autoPreview = true) => {
    const target = queueFilesRef.current[index];
    const problem = target ? validateCardOfxFile(target) : null;
    seqRef.current += 1;
    setFile(target && !problem ? target : null);
    setPreview(null);
    setMonthOverride(null);
    setMonthInput('');
    setSelection({});
    setApart({});
    setPaymentChoice(defaultPaymentChoice(null));
    setCategoryChoices({});
    setFormError(problem);
    setConfirmError(null);
    lastPreviewRef.current = null;
    if (!target || problem) return;
    if (adopt) adoptPreview(adopt);
    else if (autoPreview) void runPreviewRef.current(target);
  };
  startFileRef.current = startFile;

  /** Nothing is on screen any more: the queue is over. */
  const clearFileState = () => {
    seqRef.current += 1;
    setFile(null);
    setPreview(null);
    setSelection({});
    setApart({});
    setPaymentChoice(defaultPaymentChoice(null));
    setMonthOverride(null);
    setMonthInput('');
    setConfirmError(null);
    lastPreviewRef.current = null;
  };

  /** The queue moved on: the next file is previewed (only now: futures and payments depend on what was just applied). */
  const moveQueueTo = (next: QueueState) => {
    setQueue(next);
    if (isQueueFinished(next)) clearFileState();
    else startFile(next.index);
  };

  const handleQueueSourceChange = (value: string) => {
    setQueueSource(value);
    queueSourceRef.current = value;
    setPaymentChoice((current) => (current.sourceAccountId ? current : { ...current, sourceAccountId: value }));
  };

  const handleSkip = () => {
    if (!queue || queueBusy || confirmingRef.current || applyingRef.current) return;
    setQueueStop(null);
    moveQueueTo(skipCurrent(queue));
  };

  /** The file on screen has nothing to apply (already reconciled): the queue goes on, counted as "já conciliada". */
  const handleContinueReconciled = () => {
    if (!queue || queueBusy || confirmingRef.current || applyingRef.current || blocker?.code !== 'nothing-to-do') return;
    setQueueStop(null);
    moveQueueTo(markUpToDateCurrent(queue, CARD_RECONCILED_QUEUE_NOTE()));
  };

  /** "Aplicar o padrão nas restantes" from a file with nothing to apply: it is left out and the loop takes the rest. */
  const handleApplyRestFromReconciled = async () => {
    if (!queue || queueBusy || confirmingRef.current || applyingRef.current || blocker?.code !== 'nothing-to-do') return;
    const next = markUpToDateCurrent(queue, CARD_RECONCILED_QUEUE_NOTE());
    if (isQueueFinished(next)) {
      moveQueueTo(next);
      return;
    }
    setQueue(next);
    await runDefaultsLoop(next);
  };

  /**
   * For the files after the one just confirmed: preview, then confirm with the groups the server marks, one at a
   * time. A file with nothing to import is left out; the first that cannot proceed stops it, with the reason.
   */
  const runDefaultsLoop = async (queue: QueueState) => {
    applyingRef.current = true;
    setApplying(true);
    setQueueStop(null);
    seqRef.current += 1;
    loopPreviewRef.current = null;
    const results: Array<{ name: string; data: CardOfxConfirmResponse }> = [];
    const applyOne = async (index: number): Promise<ApplyOutcome> => {
      const target = queueFilesRef.current[index];
      const problem = validateCardOfxFile(target);
      if (problem) return { ok: false, written: false, reason: problem };
      let data: CardOfxPreviewResponse;
      try {
        data = await previewMutation.mutateAsync({ accountId, file: target });
      } catch (err: unknown) {
        return { ok: false, written: false, reason: getErrorMessage(err, tx('impCardOfxCouldNotPreview')) };
      }
      loopPreviewRef.current = { index, data };
      const plan = planCardDefaultApply(
        data,
        { accounts: accountsRef.current, customIdsByType: customIdsRef.current },
        { sourceAccountId: queueSourceRef.current, savedChoices: loadSavedCategoryChoices(data.householdId || householdId) },
      );
      if (!plan.ok) {
        if (plan.code === 'nothing-to-do') return { ok: true, upToDate: true, note: tx('impCardOfxNothingToImportInPrumo') };
        return { ok: false, written: false, reason: plan.reason };
      }
      confirmingRef.current = true;
      try {
        const confirmed = await confirmMutation.mutateAsync(plan.built.payload);
        const text = buildCardOfxSummary(confirmed, (value) => formatCurrency(value, baseCurrency));
        success(text);
        results.push({ name: target.name, data: confirmed });
        return { ok: true, note: text.replace(/^Fatura importada:\s*/, '') };
      } catch (err: unknown) {
        const message = cardOfxFailureMessage(getErrorMessage(err, tx('impCouldNotConfirm')));
        showToast(message, 'error', ERROR_TOAST_MS);
        return { ok: false, written: true, reason: message };
      } finally {
        confirmingRef.current = false;
      }
    };
    try {
      const run = await applyDefaultsToRemaining(queue, applyOne, {
        shouldStop: () => !mountedRef.current,
        onProgress: (state) => {
          if (mountedRef.current) setQueue(state);
        },
      });
      if (!mountedRef.current) return;
      setQueueResults((prev) => [...prev, ...results]);
      setQueue(run.state);
      if (isQueueFinished(run.state)) {
        clearFileState();
      } else if (run.stop) {
        setQueueStop(`${run.stop.name}: ${run.stop.reason}`);
        // Assigned inside applyOne (TS does not follow the closure).
        const got = loopPreviewRef.current as { index: number; data: CardOfxPreviewResponse } | null;
        // A file whose preview just failed is not asked for again: the file step offers to try.
        const adopt = got && got.index === run.state.index ? got.data : undefined;
        startFile(run.state.index, adopt, adopt !== undefined);
        // A confirm that failed may have applied part of it: the preview on screen is stale until it is refreshed.
        if (run.state.items[run.state.index]?.status === 'failed') setConfirmError(run.stop.reason);
      }
    } finally {
      applyingRef.current = false;
      // The loop is over (finished or stopped): the rest of the app is refreshed once for everything it confirmed.
      flushInvalidations();
      if (mountedRef.current) setApplying(false);
    }
  };

  /** Resolves to whether the file was accepted; a rejected file is also cleared from the input. */
  const handleFileChange = (selectedFile: File | null): boolean => {
    const problem = selectedFile ? validateCardOfxFile(selectedFile) : null;
    setFormError(problem);
    // A different file means different lines: forget the old preview and choices.
    seqRef.current += 1;
    setFile(problem ? null : selectedFile);
    setPreview(null);
    setSelection({});
    setApart({});
    setPaymentChoice(defaultPaymentChoice(null));
    setMonthOverride(null);
    setMonthInput('');
    setConfirmError(null);
    lastPreviewRef.current = null;
    return problem === null;
  };

  const handlePreview = () => {
    setFormError(null);
    if (!householdId) return setFormError(tx('impNoHousehold'));
    if (!file) return setFormError(tx('impCardOfxPickFile'));
    void runPreview(file, monthOverride ? { monthOverride } : undefined);
  };

  // A different invoice month re-runs the preview (latest wins: the field stays usable while it runs).
  const handleApplyMonth = async () => {
    const month = parseMonthInput(monthInput);
    if (!month || !file) return;
    if ((await runPreview(file, { monthOverride: month })) === 'ok') setMonthOverride(month);
  };

  // After a failed confirm: run the preview again; whatever was applied comes back as reconciled.
  const handleRefresh = async () => {
    if (!file) return;
    const outcome = await runPreview(file, monthOverride ? { monthOverride } : undefined);
    // A refreshed file can be confirmed again (what was applied before comes back as reconciled).
    if (outcome === 'ok') setQueue((current) => (current ? retryCurrent(current) : current));
  };

  const handleToggleGroup = (group: CardOfxGroupView, checked: boolean) => {
    setSelection((prev) => setGroupSelectedWithPartner(prev, built?.sections.groups ?? [], group, checked));
    // Ticking a possible pair is "update the amount": it cannot also be created apart.
    if (checked && isValuePair(group.proposal)) setApart((prev) => ({ ...prev, [group.proposal.group]: false }));
  };
  const handlePairChoice = (group: CardOfxGroupView, choice: CardOfxPairChoice) => {
    const next = setGroupChoice(selection, apart, group, choice);
    setSelection(next.selection);
    setApart(next.apart);
  };
  const handleSelectAll = (groups: CardOfxGroupView[]) => setSelection((prev) => selectAllGroups(prev, groups));
  const handleClear = (groups: CardOfxGroupView[]) => setSelection((prev) => clearGroups(prev, groups));
  const handlePaymentChange = (patch: Partial<CardOfxPaymentChoice>) => {
    setPaymentChoice((prev) => ({ ...prev, ...patch }));
    // The first source picked in a queue becomes the one of the queue, so the loop does not stop at file 2 asking for it.
    if (queue && patch.sourceAccountId && !queueSourceRef.current) {
      queueSourceRef.current = patch.sourceAccountId;
      setQueueSource(patch.sourceAccountId);
    }
  };

  const handleCategoryChange = (entry: MaxFinCategoryMapEntry, value: string) => {
    const key = categoryChoiceKey(entry.type, entry.key);
    const target = selectValueToTarget(value, entry.key);
    setCategoryChoices((prev) => ({ ...prev, [key]: target }));
    saveCategoryChoices(preview?.householdId || householdId, { [key]: target });
  };

  const handleBack = () => {
    setPreview(null);
    setFormError(null);
    setConfirmError(null);
  };

  /** Confirms the file on screen with the user's marks; with `thenApply`, the following files go through the default loop. */
  const handleConfirm = async (thenApply = false) => {
    if (!built || blocker || isConfirming || confirmingRef.current || applyingRef.current) return;
    if (queue && confirmedIndexRef.current === queue.index) return;
    confirmingRef.current = true;
    // The dialog stays shut from the confirm to the end of the loop.
    if (thenApply) applyingRef.current = true;
    let loopFrom: QueueState | null = null;
    try {
      const data = await confirmMutation.mutateAsync(built.payload);
      const text = buildCardOfxSummary(data, (value) => formatCurrency(value, baseCurrency));
      success(text);
      if (!mountedRef.current) return;
      if (queue) {
        confirmedIndexRef.current = queue.index;
        setQueueResults((prev) => [...prev, { name: file?.name ?? '', data }]);
        setQueueStop(null);
        const next = completeCurrent(queue, text.replace(/^Fatura importada:\s*/, ''));
        if (thenApply && !isQueueFinished(next)) {
          setQueue(next);
          loopFrom = next;
        } else {
          moveQueueTo(next);
        }
      } else {
        setResult(data);
      }
    } catch (err: unknown) {
      const message = cardOfxFailureMessage(getErrorMessage(err, tx('impCouldNotConfirm')));
      showToast(message, 'error', ERROR_TOAST_MS);
      if (mountedRef.current) {
        setConfirmError(message);
        if (queue) setQueue(failCurrent(queue, getErrorMessage(err, tx('impCouldNotConfirm'))));
      }
    } finally {
      confirmingRef.current = false;
      // Nothing else runs after a confirm that failed or was cut short.
      if (!loopFrom) applyingRef.current = false;
    }
    if (loopFrom) await runDefaultsLoop(loopFrom);
  };

  // ---- P50 09: the check ------------------------------------------------------------------------------------

  /** Runs one request of the check (a correction, the payment, the closing), one at a time; false when it failed. */
  const runCheckStep = async (key: string, step: () => Promise<unknown>, done: string, onItem = false): Promise<boolean> => {
    if (checkBusyRef.current || confirmingRef.current || applyingRef.current) return false;
    checkBusyRef.current = true;
    setCheckRunning(key);
    if (onItem) setCheckErrors(({ [key]: _gone, ...rest }) => rest);
    try {
      await step();
      success(done);
      return true;
    } catch (err: unknown) {
      const message = getErrorMessage(err, tx('impCouldNotConfirm'));
      // P50 12: a correction refused by the server (the refund over what is left of the purchase, say) shows on its item only
      if (onItem && mountedRef.current) setCheckErrors((errors) => ({ ...errors, [key]: message }));
      else showToast(message, 'error', ERROR_TOAST_MS);
      return false;
    } finally {
      checkBusyRef.current = false;
      if (mountedRef.current) setCheckRunning(null);
    }
  };

  /** One correction, alone, with the user's ok (the button); then the check comes back updated. */
  const handleCheckAction = async (item: CheckItemView, action: CheckActionId, options?: { refundOfTransactionId: string | null }) => {
    if (!preview) return;
    const ok = await runCheckStep(item.key, async () => {
      if (action === 'split') {
        if (!item.fix) return;
        // P50 14: with the bank installment when the fix carries it (the total takes the few cents, said in the hint)
        await installmentPlan.mutateAsync({ ...splitPlanRequest(item.fix), preview: false });
        return;
      }
      const body = checkCorrectionRequest(preview, item, action, effectiveChoices, customIdsByType, options);
      if (body) await confirmMutation.mutateAsync(body);
    }, tx('impCheckApplied'), true);
    if (ok && mountedRef.current && file) await runPreview(file, monthOverride ? { monthOverride } : undefined);
  };

  /** The previous invoice's payment, as today, applied on its own. */
  const handleCheckPayment = async () => {
    if (!preview || !built || built.paymentProblem) return;
    const body = buildCardOfxConfirm(preview, {}, effectiveChoices, paymentChoice, { accounts, customIdsByType }).payload;
    if (!body.payment?.apply) return;
    const ok = await runCheckStep('payment', () => confirmMutation.mutateAsync(body), tx('impCheckApplied'));
    if (ok && mountedRef.current && file) await runPreview(file, monthOverride ? { monthOverride } : undefined);
  };

  /** Concluir: the refs of what matches are recorded; then the next file of the queue, or the dialog closes. */
  const handleCheckFinish = async (closeAnyway = false) => {
    if (!preview || !checkView) return;
    const ok = await runCheckStep('finish', async () => {
      if (hasPendingRefs(checkView)) await confirmMutation.mutateAsync(checkRefsRequest(preview));
    }, tx('impCheckFinished'));
    if (!mountedRef.current || (!ok && !closeAnyway)) return;
    if (queue) moveQueueTo(completeCurrent(queue, tx('impCheckFinished')));
    else onClose();
  };

  const groupSectionProps = {
    selection, disabled: busy, currency: baseCurrency, onToggle: handleToggleGroup, onSelectAll: handleSelectAll, onClear: handleClear,
    people, otherPeople, onOtherPerson: handleOtherPerson, apart, onChoice: handlePairChoice,
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto">
      <div className="fixed inset-0 bg-black/40 animate-fade-in transition-opacity duration-300 ease-out" onClick={requestClose} aria-hidden="true" />
      <div className="flex min-h-full items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="card-ofx-dialog-title"
          className={`relative w-full ${preview && !result ? 'max-w-5xl' : 'max-w-2xl'} p-6 border rounded-lg bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 max-h-[90vh] overflow-y-auto min-w-0 animate-slide-in-bottom`}>
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center min-w-0">
              <Upload className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />
              <h3 id="card-ofx-dialog-title" className="text-lg font-light tracking-tight text-gray-900 dark:text-white truncate">
                Importar fatura do cartão (OFX)
              </h3>
            </div>
            <button type="button" onClick={requestClose} disabled={isConfirming || applying} aria-label={tx('impCloseModal')}
              className="text-gray-400 dark:text-gray-500 hover:opacity-70 transition-opacity p-1 disabled:opacity-40 disabled:cursor-not-allowed">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {queue && !queueFinished && (
            <div className="mb-4">
              <QueueHeader state={queue} noun={tx('impNounBill')} statusText={CARD_STATUS_TEXT} phase={queuePhase}>
                <div className="space-y-2">
                  <div className="max-w-sm">
                    <label htmlFor="card-ofx-queue-source" className={LABEL_CLS}>{tx('impQueueSourceLabel')}</label>
                    <select id="card-ofx-queue-source" value={queueSource} disabled={queueBusy} className={INPUT_CLS}
                      onChange={(e) => handleQueueSourceChange(e.target.value)}>
                      <option value="">{tx('impChooseAccountOpt')}</option>
                      {paymentSourceAccounts(accounts).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                    </select>
                    <p className={`mt-1 text-xs ${MUTED_CLS}`}>
                      {tx('impCardOfxPayerHint')}
                    </p>
                  </div>
                  {queueControls?.note && <p role="note" data-queue-note className="text-sm text-gray-900 dark:text-white">{queueControls.note}</p>}
                  <div className="flex flex-wrap gap-2">
                    {queueControls?.canContinue && (
                      <button type="button" onClick={handleContinueReconciled} className="inline-flex items-center font-light tracking-tight rounded-md transition-opacity px-3 py-1.5 text-xs text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 hover:opacity-80">
                        {tx('impCardOfxContinueNextInvoice')}
                      </button>
                    )}
                    <button type="button" onClick={handleSkip} disabled={queueBusy} className={BTN_SECONDARY_SM}>
                      <SkipForward className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                      {tx('impCardOfxSkipInvoice')}
                    </button>
                    {followingCount(queue) > 0 && !checkView && (
                      <button type="button"
                        onClick={() => (blocker?.code === 'nothing-to-do' ? void handleApplyRestFromReconciled() : void handleConfirm(true))}
                        disabled={!queueControls?.applyRestEnabled}
                        title={queueControls?.canContinue ? tx('impCardOfxReconciledTitle') : (blocker?.message ?? tx('impCardOfxConfirmFollowing', { count: followingCount(queue) }))}
                        className={BTN_SECONDARY_SM}>
                        <FastForward className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                        {queueControls?.canContinue ? tx('impCardOfxApplyRest') : tx('impCardOfxConfirmThisApplyRest')}
                      </button>
                    )}
                  </div>
                  {queueControls?.blockerText && <p data-queue-blocker className="text-xs text-red-600 dark:text-red-400">{queueControls.blockerText}</p>}
                </div>
              </QueueHeader>
            </div>
          )}

          {queueStop && !applying && !queueFinished && (
            <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
              A aplicação do padrão parou: {queueStop}
            </p>
          )}

          {showClosingNotice && <p role="note" className={`mb-4 ${INFO_BOX_CLS}`}>{NO_CLOSING_DAY_NOTICE()}</p>}
          {derivedNotice && <p role="note" className={`mb-4 ${INFO_BOX_CLS}`}>{derivedNotice}</p>}

          {formError && <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">{formError}</p>}

          {queue && queueFinished ? (
            <QueueSummary state={queue} results={queueResults} onClose={requestClose} onReview={() => setReviewOpen(true)} />
          ) : applying && queue ? (
            <p role="status" className={`flex items-center gap-2 text-sm ${MUTED_CLS}`}>
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              Aplicando o padrão: {queue.items[queue.index]?.name ?? ''}…
            </p>
          ) : result ? (
            <ResultStep result={result} lines={cardOfxResultLines(result, (value) => formatCurrency(value, baseCurrency), fmtDate)}
              onClose={requestClose} onReview={() => setReviewOpen(true)} />
          ) : preview && built && checkView ? (
            <div className="space-y-5 min-w-0">
              <PreviewHeader preview={preview} cardName={cardName} totals={built.totals} closing={closing} monthInput={monthInput} isRefreshing={isRefreshing}
                monthDisabled={isConfirming || checkRunning !== null} currency={baseCurrency} onMonthInputChange={setMonthInput}
                onApplyMonth={() => void handleApplyMonth()} hideTotals />
              <div className={`min-w-0 transition-opacity ${isRefreshing ? 'opacity-60' : ''}`} aria-busy={isRefreshing}>
                <CardOfxCheckPanel view={checkView} currency={baseCurrency} busy={busy || checkRunning !== null} runningKey={checkRunning}
                  onAction={(item, action, options) => void handleCheckAction(item, action, options)} errors={checkErrors}
                  payment={preview.payment && (
                    <div className="space-y-2">
                      <PaymentBlock payment={preview.payment} choice={paymentChoice} accounts={accounts} problem={built.paymentProblem}
                        disabled={busy || checkRunning !== null} currency={baseCurrency} accountName={accountName} onChange={handlePaymentChange} />
                      {isPaymentActionable(preview.payment) && paymentChoice.apply && (
                        <button type="button" className={BTN_SECONDARY_SM} disabled={busy || checkRunning !== null || built.paymentProblem !== null}
                          onClick={() => void handleCheckPayment()}>
                          {tx('impCheckApplyPayment')}
                        </button>
                      )}
                    </div>
                  )} />
              </div>
              {visibleCardWarnings(preview.warnings, showClosingNotice).length > 0 && (
                <div className="min-w-0">
                  <button type="button" onClick={() => setCheckWarningsOpen((v) => !v)} aria-expanded={checkWarningsOpen}
                    className={`inline-flex items-center gap-1 text-xs ${MUTED_CLS} hover:opacity-70`}>
                    {checkWarningsOpen ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
                    {tx('impCheckWarnings', { count: visibleCardWarnings(preview.warnings, showClosingNotice).length })}
                  </button>
                  {checkWarningsOpen && (
                    <ul className={`mt-2 ${WARN_BOX_CLS}`}>
                      {visibleCardWarnings(preview.warnings, showClosingNotice).map((warning, index) => <li key={index}>{warning}</li>)}
                    </ul>
                  )}
                </div>
              )}
              <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex flex-wrap justify-end gap-2">
                {!queue && (
                  <button type="button" onClick={handleBack} disabled={busy || checkRunning !== null} className={BTN_SECONDARY}>
                    <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />{tx('impBack')}
                  </button>
                )}
                <button type="button" onClick={() => void handleCheckFinish()} disabled={busy || checkRunning !== null} className={BTN_PRIMARY}>
                  {checkRunning === 'finish' ? tx('impCheckFinishing') : tx('impCheckFinish')}
                </button>
              </div>
            </div>
          ) : preview && built && sections ? (
            <div className="space-y-5 min-w-0">
              <PreviewHeader preview={preview} cardName={cardName} totals={built.totals} closing={closing} monthInput={monthInput} isRefreshing={isRefreshing}
                monthDisabled={isConfirming} currency={baseCurrency} onMonthInputChange={setMonthInput}
                onApplyMonth={() => void handleApplyMonth()} />

              {closing && <ClosingPanel view={closing} currency={baseCurrency} />}

              {visibleCardWarnings(preview.warnings, showClosingNotice).length > 0 && (
                <ul className={WARN_BOX_CLS}>
                  {visibleCardWarnings(preview.warnings, showClosingNotice).map((warning, index) => <li key={index}>{warning}</li>)}
                </ul>
              )}

              {/* Kept visible (dimmed) while the preview is being recomputed. */}
              <div className={`space-y-6 min-w-0 transition-opacity ${isRefreshing ? 'opacity-60' : ''}`} aria-busy={isRefreshing}>
                {sections.groups.length === 0 && (
                  <p className={`text-sm ${MUTED_CLS}`}>{tx('impCardOfxNoProposal')}</p>
                )}
                <ReconciledSection lines={sections.reconciled} currency={baseCurrency} />
                <GroupSection id="card-ofx-matched" title={tx('impCardOfxMatchedSection')} groups={sections.matched} {...groupSectionProps}
                  hint={tx('impCardOfxMatchedHint')}
                  bulk={{ selectAll: tx('impCardOfxSelectMatched'), clear: tx('impCardOfxClearMatched') }}>
                  {built.apart.length > 0 && sections.created.length === 0 && (
                    <CategoryTable
                      entries={(preview.categoryMap ?? []).filter((entry) => built.apart.some((g) => g.lines.some((l) => l.merchant === entry.key && l.type === entry.type)))}
                      choices={effectiveChoices} customCategories={customCategories} disabled={busy} onChange={handleCategoryChange} />
                  )}
                </GroupSection>
                <GroupSection id="card-ofx-futures" title={tx('impCardOfxFuturesSection')} groups={sections.futures} {...groupSectionProps}
                  hint={tx('impCardOfxFuturesHint')}
                  bulk={{ selectAll: tx('impCardOfxSelectFuture'), clear: tx('impCardOfxClearFuture') }} />
                <GroupSection id="card-ofx-new" title={tx('impCardOfxNewSection')} groups={sections.created} {...groupSectionProps}
                  hint={tx('impCardOfxNewHint')}
                  bulk={{ selectAll: tx('impCardOfxSelectNew'), clear: tx('impCardOfxClearNew') }}>
                  {notice && <NewLinesNoticeBox notice={notice} currency={baseCurrency} />}
                  <CategoryTable entries={preview.categoryMap ?? []} choices={effectiveChoices} customCategories={customCategories} disabled={busy}
                    onChange={handleCategoryChange} />
                </GroupSection>
                <GroupSection id="card-ofx-reversal" title={tx('impCardOfxRefundSection')} groups={sections.reversal} {...groupSectionProps}
                  hint={tx('impCardOfxReversalHint')}
                  bulk={{ selectAll: tx('impCardOfxSelectPairs'), clear: tx('impCardOfxClearPairs') }} />
                <GroupSection id="card-ofx-advance" title={tx('impCardOfxAdvanceSection')} groups={sections.advance} {...groupSectionProps}
                  hint={tx('impCardOfxAdvanceHint')}
                  bulk={{ selectAll: tx('impCardOfxSelectPayments'), clear: tx('impCardOfxClearPayments') }} />
                <GroupSection id="card-ofx-other" title={tx('impCardOfxUnknownSection')} groups={sections.other} {...groupSectionProps}
                  hint={tx('impCardOfxUnknownKindHint')} />
                <SheetOnlySection rows={sections.sheetOnly} currency={baseCurrency} />
                {preview.payment && (
                  <PaymentBlock payment={preview.payment} choice={paymentChoice} accounts={accounts} problem={built.paymentProblem} disabled={busy}
                    currency={baseCurrency} accountName={accountName} onChange={handlePaymentChange} />
                )}
                <AdvancePayments lines={sections.advancePayments} paired={sections.pairedAdvancePayments} currency={baseCurrency} />
                <OrphanLines lines={sections.orphans} currency={baseCurrency} />
              </div>

              <PreviewFooter built={built} blocker={blocker} payment={preview.payment} busy={busy} isConfirming={isConfirming}
                confirmError={confirmError} currency={baseCurrency} accountName={accountName}
                onBack={queue ? undefined : handleBack} onConfirm={() => void handleConfirm(false)} onRefresh={() => void handleRefresh()}
                confirmLabel={queue && followingCount(queue) > 0 ? tx('impConfirmAndContinue') : undefined} />
            </div>
          ) : (
            <FileStep cardName={cardName} file={file} isPreviewing={isPreviewing} canPreview={!isPreviewing && !!file && !!householdId}
              queued={queue !== null} onFileChange={handleFileChange} onPreview={handlePreview} onCancel={requestClose} />
          )}
        </div>
      </div>
      {reviewOpen && (
        <CardOfxReviewDialog open onClose={() => setReviewOpen(false)} accountId={accountId} householdId={householdId ?? undefined} zClass="z-[70]" />
      )}
    </div>,
    document.body,
  );
};

export default ImportCardOfxDialog;
