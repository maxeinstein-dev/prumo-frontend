import { useI18n } from '../context/I18nContext';
import { importTextFor, type ImportTextFn } from '../utils/importTexts';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, FastForward, FileUp, RefreshCw, SkipForward, Upload, X } from 'lucide-react';
import { useAccounts } from '../hooks/api/useAccounts';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useToastContext } from '../context/ToastContext';
import { useCurrency } from '../context/CurrencyContext';
import { formatCurrency, formatDate, parseDateFromAPI } from '../utils/format';
import { creditCardChoices, isCardOfxHandoff, isCardOfxText, isOfxFileName } from '../utils/cardOfx';
import ImportCardOfxDialog from './ImportCardOfxDialog';
import { QueueHeader, QueueProgressList } from './ImportQueuePanel';
import {
  STATEMENT_NOTHING_NEW_QUEUE_NOTE, planStatementDefaultApply, statementConfirmRows, statementImportNote, statementNewCount, statementQueueControls,
} from '../utils/statementQueue';
import { confirmFailureMessage, skippedLineLabel, skippedReasonText, skippedSummary } from '../utils/importStatement';
import {
  isValidCsvMapping, statementBalanceWarning, statementCanConfirm, statementImportCount, statementRepeatedPending, statementRepeatedRows,
} from '../utils/statementChecks';
import {
  applyDefaultsToRemaining, completeCurrent, createQueue, currentPhase, failCurrent, followingCount, isQueueFinished, markUpToDateCurrent, queueSummaryLine,
  retryCurrent, skipCurrent,
} from '../utils/importQueue';
import type { ApplyOutcome, QueueState } from '../utils/importQueue';

import {
  useImportPreview,
  useImportTransactions,
} from '../hooks/api/useImportTransactions';
import type { ImportPreview } from '../hooks/api/useImportTransactions';

function useImportTx(): ImportTextFn {
  const { t } = useI18n();
  return importTextFor(t);
}

interface ImportTransactionsDialogProps {
  open: boolean;
  onClose: () => void;
  /** Se omitido, usa o household padrão (mesmo padrão de Transactions.tsx). */
  householdId?: string;
  defaultAccountId?: string | null;
  /**
   * Several statements for the account `defaultAccountId`, already in the order to import (oldest first): they go one
   * after the other, each one previewed only after the previous one was confirmed (or skipped). Read when the dialog opens.
   */
  initialFiles?: File[];
}

/** The first bytes of the .ofx hold the statement block; the tag is ASCII, so any single-byte reading finds it. False when the file cannot be read. */
async function fileHoldsCardInvoice(file: File): Promise<boolean> {
  try {
    // The whole file: a card block can come after a bank block (a file with both), far from the start.
    const slice = file.slice(0);
    const buffer: ArrayBuffer =
      typeof slice.arrayBuffer === 'function'
        ? await slice.arrayBuffer()
        : await new Promise<ArrayBuffer>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as ArrayBuffer);
            reader.onerror = () => reject(reader.error);
            reader.readAsArrayBuffer(slice);
          });
    return isCardOfxText(new TextDecoder('latin1').decode(buffer));
  } catch {
    return false;
  }
}

const ACCEPTED_EXTENSIONS = ['.csv', '.ofx'];
const NO_FILES: File[] = [];
const BTN_SECONDARY_SM =
  'inline-flex items-center px-3 py-1.5 text-xs font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-md hover:opacity-70 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed';

const getErrorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback;

const ImportTransactionsDialog = ({
  open,
  onClose,
  householdId: householdIdProp,
  defaultAccountId,
  initialFiles,
}: ImportTransactionsDialogProps) => {
  const tx = useImportTx();
  const { householdId: defaultHouseholdId } = useDefaultHousehold();
  const householdId = householdIdProp ?? defaultHouseholdId;
  const { success, error: showError } = useToastContext();
  const { baseCurrency } = useCurrency();

  const { data: accountsData, isLoading: isLoadingAccounts } = useAccounts({
    householdId: householdId ?? '',
  });
  const accounts = accountsData?.accounts ?? [];

  // A invalidação das queries após o sucesso fica nos hooks (onSuccess); o dialog só fecha e mostra o aviso.
  const previewMutation = useImportPreview();
  const confirmMutation = useImportTransactions();

  const [accountId, setAccountId] = useState<string>(defaultAccountId ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // Fatura de cartão em .ofx: o fluxo de conciliação (ImportCardOfxDialog) assume a conta e o arquivo.
  const [cardOfx, setCardOfx] = useState<{ accountId: string; file: File } | null>(null);
  /** The chosen .ofx is a card invoice sent to an account that is not a card: nothing was read, the user is pointed to the invoice import. */
  const [cardInvoiceFile, setCardInvoiceFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** Lines repeated in the file that the user ticked (they come unchecked: the bank sometimes sends two equal purchases for real). */
  const [confirmedRepeats, setConfirmedRepeats] = useState<ReadonlySet<number>>(new Set());
  /** CSV with an unknown header: which column is which, as chosen on screen ('' = not chosen). */
  const [mapChoice, setMapChoice] = useState<{ date: string; description: string; amount: string; debit: string }>({ date: '', description: '', amount: '', debit: '' });
  /** Balance of a file that is not the account's after the import: kept on screen until the user reads it. */
  const [balanceWarnings, setBalanceWarnings] = useState<Array<{ name: string; text: string }>>([]);
  const [resultShown, setResultShown] = useState(false);

  // Fila de extratos (prop `initialFiles`): um arquivo por vez, o próximo só depois de confirmar ou pular o anterior.
  const queueFilesRef = useRef<File[]>(initialFiles ?? NO_FILES);
  queueFilesRef.current = initialFiles ?? NO_FILES;
  const [queue, setQueue] = useState<QueueState | null>(null);
  const [queueStop, setQueueStop] = useState<string | null>(null);
  const [queueImported, setQueueImported] = useState(0);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  // O loop "aplicar o padrão nas restantes" está rodando: o dialog não fecha.
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  // Gêmeo síncrono de isConfirming: bloqueia fechar e um segundo confirmar antes do React renderizar.
  const confirmingRef = useRef(false);
  const mountedRef = useRef(true);
  // Só a última pré-visualização da fila mexe no estado.
  const seqRef = useRef(0);
  const startFileRef = useRef<(index: number) => void>(() => undefined);
  // Índice do arquivo da fila confirmado por último: não pode ser confirmado de novo no intervalo antes de a fila avançar.
  const confirmedIndexRef = useRef(-1);
  // Preview que o loop obteve do arquivo em que parou: aparece como está, sem pedir de novo ao servidor.
  const loopPreviewRef = useRef<{ index: number; data: ImportPreview } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // A new preview starts with every repeated line unchecked, and asks for the columns when the CSV header is unknown.
  useEffect(() => {
    setConfirmedRepeats(new Set());
    const guess = preview?.needsMapping?.suggested;
    setMapChoice({ date: guess?.date?.toString() ?? '', description: guess?.description?.toString() ?? '', amount: guess?.amount?.toString() ?? '', debit: guess?.debit?.toString() ?? '' });
  }, [preview]);

  // Reseta o estado sempre que o dialog abre/fecha.
  useEffect(() => {
    if (open) {
      setBalanceWarnings([]);
      setResultShown(false);
      setAccountId(defaultAccountId ?? '');
      setFile(null);
      setPreview(null);
      setFormError(null);
      setCardOfx(null);
      setCardInvoiceFile(null);
      setConfirmError(null);
      setQueueStop(null);
      setQueueImported(0);
      setApplying(false);
      applyingRef.current = false;
      confirmedIndexRef.current = -1;
      const queued = queueFilesRef.current;
      if (queued.length > 0 && defaultAccountId) {
        setQueue(createQueue(queued.map((f) => f.name)));
        startFileRef.current(0);
      } else {
        setQueue(null);
      }
    }
    return () => {
      seqRef.current += 1;
    };
  }, [open, defaultAccountId]);

  // ESC + trava scroll do body (mesmo padrão de ConfirmModal/TransactionModal).
  // No fluxo do cartão quem cuida disso é o ImportCardOfxDialog (que não fecha no meio da confirmação).
  useEffect(() => {
    if (!open || cardOfx) return;
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmingRef.current && !applyingRef.current) onClose();
    };
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.body.style.overflow = originalStyle;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open, onClose, cardOfx]);

  if (!open) return null;

  if (cardOfx) {
    return (
      <ImportCardOfxDialog
        open
        onClose={onClose}
        accountId={cardOfx.accountId}
        householdId={householdId ?? undefined}
        initialFile={cardOfx.file}
      />
    );
  }

  const isPreviewing = previewMutation.isPending;
  const isConfirming = confirmMutation.isPending;
  const queueFinished = queue !== null && isQueueFinished(queue);
  // Um arquivo só: sem o painel da fila, e fecha ao confirmar (como o fluxo avulso).
  const single = queue !== null && queue.items.length === 1;
  const queueBusy = isPreviewing || isConfirming || applying;
  const queueAccountId = defaultAccountId ?? '';
  // O que os botões da fila fazem com o arquivo da tela: um arquivo sem nada novo não trava a fila.
  const queueControls = statementQueueControls({ busy: queueBusy, preview, confirmError, confirmed: confirmedRepeats });
  const queuePhase = currentPhase({
    previewing: isPreviewing || applying, confirming: isConfirming, hasPreview: preview !== null, nothingToApply: preview !== null && planStatementDefaultApply(preview, confirmedRepeats).ok === false,
  });
  // Não fecha no meio de uma confirmação nem do loop da fila: a importação não pode ser abandonada pela metade.
  const requestClose = () => {
    if (!confirmingRef.current && !isConfirming && !applyingRef.current) onClose();
  };

  /** Pré-visualiza um arquivo da fila (latest-wins). Resolve para se o preview entrou na tela. */
  const runQueuePreview = async (target: File): Promise<boolean> => {
    seqRef.current += 1;
    const run = seqRef.current;
    if (!householdId || !queueAccountId) {
      setFormError(!householdId ? tx('impNoHousehold') : tx('impSelectTargetAccount'));
      return false;
    }
    // Fatura de cartão num extrato de conta: nenhuma linha vai para a prévia; a tela diz o porquê e leva para a fatura.
    if (isOfxFileName(target.name) && (await fileHoldsCardInvoice(target))) {
      if (mountedRef.current && run === seqRef.current) setCardInvoiceFile(target);
      return false;
    }
    try {
      const result = await previewMutation.mutateAsync({ householdId, accountId: queueAccountId, file: target });
      if (!mountedRef.current || run !== seqRef.current) return false;
      setPreview(result);
      setConfirmError(null);
      return true;
    } catch (err: unknown) {
      if (!mountedRef.current || run !== seqRef.current) return false;
      showError(getErrorMessage(err, tx('impPreviewFileCouldNot')));
      return false;
    }
  };

  /** Coloca o arquivo da fila em `index` na tela: estado limpo e pré-visualização. */
  const startFile = (index: number, adopt?: ImportPreview, autoPreview = true) => {
    const target = queueFilesRef.current[index];
    seqRef.current += 1;
    setFile(target ?? null);
    setPreview(adopt ?? null);
    setFormError(null);
    setCardInvoiceFile(null);
    setConfirmError(null);
    if (target && !adopt && autoPreview) void runQueuePreview(target);
  };
  startFileRef.current = startFile;

  const moveQueueTo = (next: QueueState) => {
    setQueue(next);
    if (isQueueFinished(next)) {
      seqRef.current += 1;
      setFile(null);
      setPreview(null);
      setConfirmError(null);
    } else {
      startFile(next.index);
    }
  };

  const handleSkip = () => {
    if (!queue || queueBusy || confirmingRef.current || applyingRef.current) return;
    setQueueStop(null);
    moveQueueTo(skipCurrent(queue));
  };

  /** Depois de uma confirmação que falhou: pré-visualiza de novo; o que já entrou volta como duplicada. */
  const handleQueueRefresh = async () => {
    if (!file) return;
    if (await runQueuePreview(file)) setQueue((current) => (current ? retryCurrent(current) : current));
  };

  const money = (amount: number) => formatCurrency(amount, baseCurrency);
  const day = (iso: string) => formatDate(parseDateFromAPI(iso));
  /** The file balance is not the account's: the text is kept for the result screen. Returns whether there was a warning. */
  const collectBalanceWarning = (check: Parameters<typeof statementBalanceWarning>[0], name: string): boolean => {
    const text = statementBalanceWarning(check, money, day);
    if (text === null) return false;
    setBalanceWarnings((prev) => [...prev, { name, text }]);
    return true;
  };

  /**
   * Os arquivos depois do que acabou de ser confirmado: pré-visualiza e confirma só as linhas novas, um por vez.
   * Um arquivo sem nada novo fica de fora; o primeiro que não puder seguir para a fila, com o motivo.
   */
  const runDefaultsLoop = async (queue: QueueState) => {
    if (!householdId) {
      applyingRef.current = false;
      return;
    }
    applyingRef.current = true;
    setApplying(true);
    setQueueStop(null);
    seqRef.current += 1;
    loopPreviewRef.current = null;
    let imported = 0;
    const applyOne = async (index: number): Promise<ApplyOutcome> => {
      const target = queueFilesRef.current[index];
      let data: ImportPreview;
      try {
        data = await previewMutation.mutateAsync({ householdId, accountId: queueAccountId, file: target });
      } catch (err: unknown) {
        return { ok: false, written: false, reason: getErrorMessage(err, tx('impPreviewFileCouldNot')) };
      }
      loopPreviewRef.current = { index, data };
      const plan = planStatementDefaultApply(data);
      if (!plan.ok) {
        if (plan.code === 'nothing-new') return { ok: true, upToDate: true, note: plan.reason };
        return { ok: false, written: false, reason: plan.reason };
      }
      confirmingRef.current = true;
      try {
        const result = await confirmMutation.mutateAsync({ householdId, accountId: queueAccountId, rows: plan.rows, fileBalance: data.fileBalance ?? undefined });
        collectBalanceWarning(result?.balanceCheck, target.name);
        const count = result?.imported ?? plan.newCount;
        imported += count;
        success(statementImportNote(count) + '.');
        return { ok: true, note: statementImportNote(count) };
      } catch (err: unknown) {
        const message = confirmFailureMessage(err);
        showError(message);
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
      setQueueImported((prev) => prev + imported);
      setQueue(run.state);
      if (isQueueFinished(run.state)) {
        seqRef.current += 1;
        setFile(null);
        setPreview(null);
      } else if (run.stop) {
        setQueueStop(`${run.stop.name}: ${run.stop.reason}`);
        // Atribuído dentro de applyOne (o TS não acompanha o closure).
        const got = loopPreviewRef.current as { index: number; data: ImportPreview } | null;
        // Um arquivo cuja pré-visualização acabou de falhar não é pedido de novo: a tela oferece tentar.
        const adopt = got && got.index === run.state.index ? got.data : undefined;
        startFile(run.state.index, adopt, adopt !== undefined);
        if (run.state.items[run.state.index]?.status === 'failed') setConfirmError(run.stop.reason);
      }
    } finally {
      applyingRef.current = false;
      if (mountedRef.current) setApplying(false);
    }
  };

  const handleFileChange = (selected: File | null) => {
    setFormError(null);
    setCardInvoiceFile(null);
    if (!selected) {
      setFile(null);
      return;
    }
    const lowerName = selected.name.toLowerCase();
    const isAccepted = ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!isAccepted) {
      setFormError(tx('impTxFormatInvalid'));
      setFile(null);
      return;
    }
    setFile(selected);
  };

  const handlePreview = async () => {
    setFormError(null);
    if (!householdId) {
      setFormError(tx('impNoHousehold'));
      return;
    }
    if (!accountId) {
      setFormError(tx('impSelectTargetAccount'));
      return;
    }
    if (!file) {
      setFormError(tx('impSelectCsvOfx'));
      return;
    }
    // Fatura de cartão em .ofx: gravar as linhas cruas duplicaria o que veio da planilha; vai para a conciliação.
    const account = accounts.find((a) => a.id === accountId);
    if (account && isCardOfxHandoff(account.type, file.name)) {
      setCardOfx({ accountId, file });
      return;
    }
    // Fatura de cartão num extrato de conta: o servidor recusa, e a tela já diz o porquê e leva para a fatura, sem pôr linha na prévia.
    if (isOfxFileName(file.name) && (await fileHoldsCardInvoice(file))) {
      setCardInvoiceFile(file);
      return;
    }
    try {
      const result = await previewMutation.mutateAsync({ householdId, accountId, file });
      setPreview(result);
    } catch (err: unknown) {
      showError(getErrorMessage(err, tx('impPreviewFileCouldNot')));
    }
  };

  /** The user chose the three columns of a CSV whose header is unknown: the file is read again with them (and they are remembered). */
  const handleApplyMapping = async () => {
    const headers = preview?.needsMapping?.headers;
    const target = queue ? queueAccountId : accountId;
    if (!headers || !file || !householdId || !target) return;
    const columns = { date: Number(mapChoice.date), description: Number(mapChoice.description), amount: Number(mapChoice.amount), ...(mapChoice.debit === '' ? {} : { debit: Number(mapChoice.debit) }) };
    if (!isValidCsvMapping(columns, headers.length)) return;
    try {
      const result = await previewMutation.mutateAsync({ householdId, accountId: target, file, mapping: { columns, headers } });
      setPreview(result);
    } catch (err: unknown) {
      showError(getErrorMessage(err, tx('impPreviewFileCouldNot')));
    }
  };

  /** "Mudar colunas": the question again, with the columns in use already chosen. */
  const handleChangeMapping = () => {
    if (!preview?.csvHeaders || !preview.mappingUsed) return;
    setPreview({ ...preview, rows: [], total: 0, newCount: 0, duplicateCount: 0, needsMapping: { headers: preview.csvHeaders, suggested: preview.mappingUsed } });
  };

  /** O arquivo da tela não tem nada novo: a fila segue, contado como "sem novidades". */
  const handleContinueNothingNew = () => {
    if (!queue || queueBusy || confirmingRef.current || applyingRef.current) return;
    if (!statementQueueControls({ busy: false, preview, confirmError }).canContinue) return;
    setQueueStop(null);
    moveQueueTo(markUpToDateCurrent(queue, STATEMENT_NOTHING_NEW_QUEUE_NOTE()));
  };

  /** "Aplicar o padrão nas restantes" a partir de um arquivo sem nada novo: ele fica de fora e o loop leva o resto. */
  const handleApplyRestFromNothingNew = async () => {
    if (!queue || queueBusy || confirmingRef.current || applyingRef.current) return;
    if (!statementQueueControls({ busy: false, preview, confirmError }).canContinue) return;
    const next = markUpToDateCurrent(queue, STATEMENT_NOTHING_NEW_QUEUE_NOTE());
    if (isQueueFinished(next)) {
      moveQueueTo(next);
      return;
    }
    setQueue(next);
    await runDefaultsLoop(next);
  };

  /** Confirma o arquivo da tela; com `thenApply`, os arquivos seguintes passam pelo loop do padrão. */
  const handleConfirm = async (thenApply = false) => {
    if (!preview || applyingRef.current) return;
    if (queue && confirmedIndexRef.current === queue.index) return;
    setFormError(null);
    if (!householdId || !accountId) {
      setFormError(tx('impSelectTargetAccount'));
      return;
    }
    // Vai o arquivo inteiro, duplicatas incluídas: o servidor reconhece o que já está na conta pela mesma regra da
    // prévia (a N-ésima linha idêntica só é duplicata se a conta já tem N) e só dá o mesmo resultado sobre a mesma lista.
    const sentRows = statementConfirmRows(preview, confirmedRepeats);
    const newTotal = statementNewCount(preview, confirmedRepeats);
    if (newTotal === 0 || confirmingRef.current) return;
    confirmingRef.current = true;
    // O dialog fica fechado do confirmar até o fim do loop.
    if (thenApply) applyingRef.current = true;
    let loopFrom: QueueState | null = null;
    try {
      const result = await confirmMutation.mutateAsync({ householdId, accountId, rows: sentRows, fileBalance: preview.fileBalance ?? undefined });
      const imported = result?.imported ?? newTotal;
      const balanceWarned = collectBalanceWarning(result?.balanceCheck, file?.name ?? '');
      success(
        imported === 1
          ? tx('impTxImportedOk1')
          : tx('impTxImportedOkMany', { count: imported }),
      );
      if (queue && !single) {
        if (!mountedRef.current) return;
        confirmedIndexRef.current = queue.index;
        setQueueImported((prev) => prev + imported);
        setQueueStop(null);
        const next = completeCurrent(queue, statementImportNote(imported));
        if (thenApply && !isQueueFinished(next)) {
          setQueue(next);
          loopFrom = next;
        } else {
          moveQueueTo(next);
        }
      } else if (balanceWarned) {
        // The balance of the file is not the account's: the dialog stays open until the user has read it.
        setResultShown(true);
      } else {
        onClose();
      }
    } catch (err: unknown) {
      const message = confirmFailureMessage(err);
      showError(message);
      // Na fila, o arquivo fica bloqueado até a pré-visualização ser atualizada (o que entrou volta como duplicada).
      if (queue && mountedRef.current) {
        setConfirmError(message);
        setQueue(failCurrent(queue, message));
      }
    } finally {
      confirmingRef.current = false;
      // Nada mais roda depois de um confirmar que falhou ou foi interrompido.
      if (!loopFrom) applyingRef.current = false;
    }
    if (loopFrom) await runDefaultsLoop(loopFrom);
  };

  const handleBack = () => {
    setPreview(null);
    setFormError(null);
  };

  const rows = preview?.rows ?? [];
  const newCount = preview ? statementImportCount(preview, confirmedRepeats) : 0;
  const repeatedRows = preview ? statementRepeatedRows(preview) : [];
  const repeatedPending = preview ? statementRepeatedPending(preview, confirmedRepeats) : 0;
  const duplicateCount = preview?.duplicateCount ?? rows.filter((row) => row.duplicate).length;
  const skippedRows = preview?.skipped ?? [];
  const skippedCount = preview?.skippedCount ?? skippedRows.length;

  const mappingValid = preview?.needsMapping
    ? isValidCsvMapping(
        { date: mapChoice.date === '' ? null : Number(mapChoice.date), description: mapChoice.description === '' ? null : Number(mapChoice.description), amount: mapChoice.amount === '' ? null : Number(mapChoice.amount), debit: mapChoice.debit === '' ? null : Number(mapChoice.debit) },
        preview.needsMapping.headers.length,
      )
    : false;
  const balanceWarningBlock = balanceWarnings.length > 0 && (
    <div role="alert" data-balance-warning className="space-y-1 rounded-md border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900 dark:border-orange-900/60 dark:bg-orange-950/30 dark:text-orange-200">
      <p className="font-medium">{tx('impStatementBalanceTitle')}</p>
      {balanceWarnings.map((item, index) => (
        <p key={`${item.name}-${index}`}>{item.name ? `${item.name}: ` : ''}{item.text}</p>
      ))}
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 animate-fade-in transition-opacity duration-300 ease-out"
        onClick={requestClose}
        aria-hidden="true"
      />

      {/* Scrollable Container */}
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative w-full sm:w-[640px] max-w-2xl p-6 border rounded-lg bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 max-h-[90vh] overflow-y-auto min-w-0 animate-slide-in-bottom">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center min-w-0">
              <Upload
                className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0"
                aria-hidden="true"
              />
              <h3 className="text-lg font-light tracking-tight text-gray-900 dark:text-white truncate">
                {tx('impTxDialogTitle')}
              </h3>
            </div>
            <button
              onClick={requestClose}
              disabled={isConfirming || applying}
              aria-label={tx('impCloseModal')}
              className="text-gray-400 dark:text-gray-500 hover:opacity-70 transition-opacity p-1 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {queue && !single && !queueFinished && (
            <div className="mb-4">
              <QueueHeader state={queue} noun={tx('impNounFile')} statusText={{ done: tx('impTxImportedStatus'), skipped: tx('impTxSkippedStatus'), uptodate: tx('impNoNews') }}
                phase={queuePhase} phaseText={{ ready: tx('impTxReady'), reconciled: tx('impNoNews') }}>
                {queueControls.note && <p role="note" data-queue-note className="text-sm text-gray-900 dark:text-white">{queueControls.note}</p>}
                <div className="flex flex-wrap gap-2">
                  {queueControls.canContinue && (
                    <button type="button" onClick={handleContinueNothingNew} className="inline-flex items-center font-light tracking-tight rounded-md transition-opacity px-3 py-1.5 text-xs text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 hover:opacity-80">
                      {tx('impTxContinueNext')}
                    </button>
                  )}
                  <button type="button" onClick={handleSkip} disabled={queueBusy} className={BTN_SECONDARY_SM}>
                    <SkipForward className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                    {tx('impTxSkipFile')}
                  </button>
                  {followingCount(queue) > 0 && (
                    <button type="button"
                      onClick={() => (queueControls.canContinue ? void handleApplyRestFromNothingNew() : void handleConfirm(true))}
                      disabled={!queueControls.applyRestEnabled}
                      title={tx('impTxConfirmFollowing', { count: followingCount(queue) })}
                      className={BTN_SECONDARY_SM}>
                      <FastForward className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                      {queueControls.canContinue ? tx('impCardOfxApplyRest') : tx('impCardOfxConfirmThisApplyRest')}
                    </button>
                  )}
                </div>
                {queueControls.blockerText && <p data-queue-blocker className="text-xs text-red-600 dark:text-red-400">{queueControls.blockerText}</p>}
              </QueueHeader>
            </div>
          )}

          {queueStop && !single && !applying && !queueFinished && (
            <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
              A aplicação do padrão parou: {queueStop}
            </p>
          )}

          {formError && (
            <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
              {formError}
            </p>
          )}

          {cardInvoiceFile && (
            <div role="alert" data-card-invoice-notice className="mb-4 space-y-2 rounded-md border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900 dark:border-orange-900/60 dark:bg-orange-950/30 dark:text-orange-200">
              <p>{tx('impTxCardInvoiceNotice')}</p>
              {creditCardChoices(accounts).length === 0 && <p data-no-card>{tx('impTxCardInvoiceNoCard')}</p>}
              <div className="flex flex-wrap gap-2">
                {creditCardChoices(accounts).map((card) => (
                  <button key={card.id} type="button" onClick={() => setCardOfx({ accountId: card.id, file: cardInvoiceFile })}
                    className="px-3 py-1.5 text-sm font-medium rounded-md border border-orange-300 dark:border-orange-800 text-orange-900 dark:text-orange-100 hover:bg-orange-100 dark:hover:bg-orange-900/40">
                    {tx('impTxCardInvoiceGo', { card: card.name })}
                  </button>
                ))}
              </div>
            </div>
          )}

          {resultShown && !queue ? (
            <div className="space-y-4 min-w-0">
              <h4 className="text-sm font-medium text-gray-900 dark:text-white">{tx('impImportDone')}</h4>
              {balanceWarningBlock}
              <div className="flex justify-end pt-2">
                <button type="button" onClick={requestClose} autoFocus
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity">
                  {tx('impClose')}
                </button>
              </div>
            </div>
          ) : resultShown && queue && single ? (
            <div className="space-y-4 min-w-0">
              <h4 className="text-sm font-medium text-gray-900 dark:text-white">{tx('impImportDone')}</h4>
              {balanceWarningBlock}
              <div className="flex justify-end pt-2">
                <button type="button" onClick={requestClose} autoFocus
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity">
                  {tx('impClose')}
                </button>
              </div>
            </div>
          ) : queue && queueFinished ? (
            <div className="space-y-4 min-w-0">
              <div>
                <h4 className="text-sm font-medium text-gray-900 dark:text-white">{tx('impImportDone')}</h4>
                <p className="mt-1 text-sm text-gray-900 dark:text-white">
                  {queueSummaryLine(queue, { done: [tx('impFileImportedOne'), tx('impFileImportedMany')], skipped: [tx('impFileSkippedOne'), tx('impFileSkippedMany')], uptodate: [tx('impNoNewsWord'), tx('impNoNewsWord')], failed: [tx('impCardOfxFailedWord'), tx('impCardOfxFailedWord')] }) || tx('impNoFileImported')}.
                </p>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Total: {statementImportNote(queueImported)}.</p>
              </div>
              <QueueProgressList state={queue} statusText={{ done: tx('impTxImportedStatus'), skipped: tx('impTxSkippedStatus'), uptodate: tx('impNoNews') }} />
              {balanceWarningBlock}
              <div className="flex justify-end pt-2">
                <button type="button" onClick={requestClose} autoFocus
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity">
                  {tx('impClose')}
                </button>
              </div>
            </div>
          ) : applying && queue ? (
            <p role="status" className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              Aplicando o padrão: {queue.items[queue.index]?.name ?? ''}…
            </p>
          ) : preview === null && queue ? (
            /* Fila: o arquivo da vez é pré-visualizado sozinho; aqui só a nova tentativa depois de um erro */
            <div className="space-y-4 min-w-0">
              <p className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                <FileUp className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                <span className="truncate">{file?.name ?? ''}</span>
              </p>
              <div className="flex flex-wrap gap-3 justify-end pt-2">
                <button type="button" onClick={requestClose}
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-md hover:opacity-70 transition-opacity">
                  {tx('impCancel')}
                </button>
                <button type="button" onClick={() => file && void runQueuePreview(file)} disabled={isPreviewing || !file}
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed">
                  {isPreviewing ? tx('impAnalyzing') : tx('impPreview')}
                </button>
              </div>
            </div>
          ) : preview === null ? (
            /* Passo 1: conta destino + arquivo */
            <div className="space-y-4 min-w-0">
              <div>
                <label
                  htmlFor="import-account"
                  className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1"
                >
                  {tx('impDestAccount')}
                </label>
                <select
                  id="import-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  disabled={isLoadingAccounts || isPreviewing || !householdId}
                  className="w-full px-3 py-2.5 text-sm border border-gray-200 dark:border-gray-800 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
                >
                  <option value="">
                    {isLoadingAccounts ? tx('impLoadingAccounts') : tx('impHubPickAccount')}
                  </option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="import-file"
                  className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1"
                >
                  Arquivo (.csv, .ofx)
                </label>
                <input
                  ref={fileInputRef}
                  id="import-file"
                  type="file"
                  accept=".csv,.ofx"
                  disabled={isPreviewing}
                  onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                  className="block w-full text-sm text-gray-700 dark:text-gray-200 file:mr-4 file:py-2.5 file:px-4 file:rounded-md file:border file:border-gray-200 dark:file:border-gray-800 file:text-sm file:font-light file:bg-gray-50 dark:file:bg-gray-800 file:text-gray-900 dark:file:text-white hover:file:opacity-80 disabled:opacity-50"
                />
                {file && (
                  <p className="mt-2 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                    <FileUp className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                    <span className="truncate">{file.name}</span>
                  </p>
                )}
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                  {tx('impTxFormatHint')}
                </p>
              </div>

              <div className="flex flex-wrap gap-3 justify-end pt-2">
                <button
                  type="button"
                  onClick={requestClose}
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-md hover:opacity-70 transition-opacity"
                >
                  {tx('impCancel')}
                </button>
                <button
                  type="button"
                  onClick={handlePreview}
                  disabled={isPreviewing || !accountId || !file || !householdId}
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isPreviewing ? tx('impAnalyzing') : tx('impPreview')}
                </button>
              </div>
            </div>
          ) : preview.needsMapping ? (
            /* CSV com cabeçalho desconhecido: quais são as colunas */
            <div className="space-y-4 min-w-0" data-csv-mapping>
              <div>
                <h4 className="text-sm font-medium text-gray-900 dark:text-white">{tx('impMappingTitle')}</h4>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{tx('impMappingHelp')}</p>
              </div>
              {(['date', 'description', 'amount'] as const).map((column) => (
                <div key={column}>
                  <label htmlFor={`import-map-${column}`} className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                    {column === 'date' ? tx('impDate') : column === 'description' ? tx('impDescription') : mapChoice.debit !== '' ? tx('impMappingCredit') : tx('impAmount')}
                  </label>
                  <select
                    id={`import-map-${column}`}
                    value={mapChoice[column]}
                    onChange={(e) => setMapChoice((prev) => ({ ...prev, [column]: e.target.value }))}
                    className="w-full px-3 py-2.5 text-sm border border-gray-200 dark:border-gray-800 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">{tx('impMappingChoose')}</option>
                    {preview.needsMapping!.headers.map((header, index) => (
                      <option key={index} value={String(index)}>{header.trim() || tx('impMappingColumn', { number: index + 1 })}</option>
                    ))}
                  </select>
                </div>
              ))}
              <div>
                <label htmlFor="import-map-debit" className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{tx('impMappingDebit')}</label>
                <select
                  id="import-map-debit"
                  value={mapChoice.debit}
                  onChange={(e) => setMapChoice((prev) => ({ ...prev, debit: e.target.value }))}
                  className="w-full px-3 py-2.5 text-sm border border-gray-200 dark:border-gray-800 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">{tx('impMappingNoDebit')}</option>
                  {preview.needsMapping!.headers.map((header, index) => (
                    <option key={index} value={String(index)}>{header.trim() || tx('impMappingColumn', { number: index + 1 })}</option>
                  ))}
                </select>
              </div>
              {mapChoice.date !== '' && mapChoice.description !== '' && mapChoice.amount !== '' && !mappingValid && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">{tx('impMappingInvalid')}</p>
              )}
              <div className="flex flex-wrap gap-3 justify-between pt-2">
                {!queue ? (
                  <button type="button" onClick={handleBack} disabled={isPreviewing}
                    className="inline-flex items-center px-4 py-2.5 text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-md hover:opacity-70 transition-opacity disabled:opacity-50">
                    <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
                    {tx('impBack')}
                  </button>
                ) : <span />}
                <button type="button" onClick={() => void handleApplyMapping()} disabled={!mappingValid || isPreviewing}
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed">
                  {isPreviewing ? tx('impAnalyzing') : tx('impMappingApply')}
                </button>
              </div>
            </div>
          ) : (
            /* Passo 2: pré-visualização */
            <div className="space-y-4 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300 font-medium">
                  {tx(newCount === 1 ? 'impTxNewOne' : 'impTxNewMany', { count: newCount })}
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-300 font-medium">
                  {tx(duplicateCount === 1 ? 'impTxDuplicateOne' : 'impTxDuplicateMany', { count: duplicateCount })}
                </span>
              </div>

              {repeatedRows.length > 0 && (
                <p role="status" data-repeated-note className="rounded-md border border-yellow-200 dark:border-yellow-800 bg-yellow-50 dark:bg-yellow-900/20 p-3 text-sm text-yellow-900 dark:text-yellow-200">
                  {tx('impStatementRepeatedNote', { count: repeatedRows.length })}
                </p>
              )}

              {preview.mappingUsed && preview.csvHeaders && (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {tx('impMappingUsed')}{' '}
                  <button type="button" onClick={handleChangeMapping} className="underline hover:opacity-70">{tx('impMappingChange')}</button>
                </p>
              )}

              {skippedCount > 0 && (
                <div
                  role="status"
                  className="rounded-md border border-yellow-200 dark:border-yellow-800 bg-yellow-50 dark:bg-yellow-900/20 p-3 text-sm text-yellow-900 dark:text-yellow-200"
                >
                  <p className="font-medium">{skippedSummary(skippedCount)}</p>
                  <ul className="mt-1 max-h-32 overflow-y-auto list-disc pl-5 space-y-0.5">
                    {skippedRows.map((item) => (
                      <li key={`${item.line}-${item.reason}`}>
                        {skippedLineLabel(item.line, file?.name)}: {skippedReasonText(item.reason)}
                      </li>
                    ))}
                  </ul>
                  {skippedCount > skippedRows.length && (
                    <p className="mt-1 text-xs">
                      {tx('impTxSkippedMore', { count: skippedCount - skippedRows.length, shown: skippedRows.length })}
                    </p>
                  )}
                </div>
              )}

              {rows.length === 0 ? (
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {tx('impTxNoRows')}
                </p>
              ) : (
                <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-md">
                  <table className="stack-table w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-gray-800/50 text-left">
                        <th className="px-2 sm:px-3 py-2 font-medium text-gray-700 dark:text-gray-200">
                          {tx('impDate')}
                        </th>
                        <th className="px-2 sm:px-3 py-2 font-medium text-gray-700 dark:text-gray-200">
                          {tx('impDescription')}
                        </th>
                        <th className="px-2 sm:px-3 py-2 font-medium text-gray-700 dark:text-gray-200 text-right">
                          {tx('impAmount')}
                        </th>
                        <th className="px-2 sm:px-3 py-2 font-medium text-gray-700 dark:text-gray-200 hidden sm:table-cell">
                          {tx('impCardOfxTypeWord')}
                        </th>
                        <th className="px-2 sm:px-3 py-2 font-medium text-gray-700 dark:text-gray-200">
                          {tx('impReviewStatusWord')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                      {rows.map((row) => (
                        <tr
                          key={row.index}
                          className={
                            row.duplicate
                              ? 'bg-yellow-50/50 dark:bg-yellow-900/10'
                              : row.repeatedInFile && !confirmedRepeats.has(row.index)
                                ? 'bg-orange-50/60 dark:bg-orange-900/10'
                                : undefined
                          }
                        >
                          <td data-label={tx('impDate')} className="px-2 sm:px-3 py-2 whitespace-nowrap text-gray-900 dark:text-white">
                            {formatDate(parseDateFromAPI(row.date))}
                          </td>
                          <td data-label={tx('impDescription')} className="px-2 sm:px-3 py-2 text-gray-900 dark:text-white max-w-[72px] sm:max-w-[220px] truncate">
                            {row.description}
                          </td>
                          <td data-label={tx('impAmount')} className="px-2 sm:px-3 py-2 whitespace-nowrap text-right text-gray-900 dark:text-white">
                            {formatCurrency(row.amount, baseCurrency)}
                          </td>
                          <td data-label={tx('impCardOfxTypeWord')} className="px-2 sm:px-3 py-2 whitespace-nowrap text-gray-600 dark:text-gray-400 hidden sm:table-cell">
                            {row.type === 'INCOME' ? tx('impIncomeCap') : tx('impExpenseCap')}
                          </td>
                          <td data-label={tx('impReviewStatusWord')} className="px-2 sm:px-3 py-2 sm:whitespace-nowrap">
                            {row.duplicate ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium uppercase bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-300">
                                {tx('impMaxfinStatusDup')}
                              </span>
                            ) : row.repeatedInFile ? (
                              <label className="inline-flex items-start gap-2 text-xs font-medium text-orange-800 dark:text-orange-300 min-w-[100px]">
                                <input
                                  type="checkbox"
                                  aria-label={tx('impStatementRepeatedConfirmLabel', { description: row.description })}
                                  checked={confirmedRepeats.has(row.index)}
                                  disabled={isConfirming}
                                  onChange={(e) => setConfirmedRepeats((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(row.index);
                                    else next.delete(row.index);
                                    return next;
                                  })}
                                  className="mt-0.5 h-4 w-4 flex-shrink-0 rounded border-gray-300 dark:border-gray-700"
                                />
                                {tx('impStatementRepeatedInFile')}
                              </label>
                            ) : (
                              <span className="text-xs text-gray-500 dark:text-gray-400">
                                {tx('impMaxfinStatusNew')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {confirmError && (
                <div className="flex flex-wrap items-center gap-3">
                  <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                    {tx('impTxRefreshBeforeConfirm', { error: confirmError })}
                  </p>
                  <button type="button" onClick={() => void handleQueueRefresh()} disabled={queueBusy} className={BTN_SECONDARY_SM}>
                    {tx('impRefreshPreview')}
                  </button>
                </div>
              )}

              <div className={`flex flex-wrap gap-3 ${queue ? 'justify-end' : 'justify-between'} pt-2`}>
                {!queue && (
                  <button
                    type="button"
                    onClick={handleBack}
                    disabled={isConfirming}
                    className="inline-flex items-center px-4 py-2.5 text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-md hover:opacity-70 transition-opacity disabled:opacity-50"
                  >
                    <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
                    {tx('impBack')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleConfirm(false)}
                  disabled={!statementCanConfirm(preview, confirmedRepeats, isConfirming) || confirmError !== null}
                  title={newCount === 0 ? (repeatedPending > 0 ? tx('impStatementRepeatedPending', { count: repeatedPending }) : tx('impNoNewTx')) : undefined}
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isConfirming ? tx('impImporting') : queue && followingCount(queue) > 0 ? tx('impConfirmAndContinue') : tx('impConfirmImport')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ImportTransactionsDialog;
