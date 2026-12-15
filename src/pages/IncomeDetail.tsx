import { useId, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import ConfirmModal from '../components/ConfirmModal';
import EmploymentFormDialog from '../components/income/EmploymentFormDialog';
import {
  DataSection,
  FgtsSection,
  ItemsSection,
  SalarySection,
  SectionInFold,
  VacationsSection,
  useNetOfMonth,
  useSectionNotes,
  useSectionSummaries,
  type DetailCtx,
} from '../components/income/DetailSections';
import { usePanelInfo } from '../components/PanelInfo';
import { useI18n } from '../context/I18nContext';
import { monthNameOf } from '../utils/incomeMonth';
import { BTN_SECONDARY_TOUCH, CARD_CLS, MUTED, SECTION_TITLE_CLS, errorText, recurrenceList, useIncomeTexts, useMoney } from '../components/income/shared';
import { useAccounts } from '../hooks/api/useAccounts';
import { useRecurringTransactions } from '../hooks/api/useRecurringTransactions';
import { usePeople } from '../hooks/api/usePeople';
import { useTransactions } from '../hooks/api/useTransactions';
import { useDeleteEmployment, useEmployment, useEmploymentEvents } from '../hooks/api/usePayroll';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { CategoryType } from '../lib/enums';
import { canWritePeople } from '../utils/people';
import { addMonthKey, employmentStatus, longDay, monthRange, type LaunchCandidate } from '../utils/income';
import { todayIso } from '../components/people/ui';
import { useToastContext } from '../context/ToastContext';

/** A local Date at midnight for a 'YYYY-MM-DD' (the transaction list formats its dates with local fields). */
const localDate = (day: string): Date => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

const CHIP_CLS = 'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-light whitespace-nowrap';

/**
 * The detail of one job: its data, the salary history, the items and benefits (with the month's count of business days),
 * the vacations and the FGTS. Editing the job and deleting it are here too.
 */
const IncomeDetail = () => {
  const tx = useIncomeTexts();
  const navigate = useNavigate();
  const { employmentId = '' } = useParams();
  const { householdId, household } = useDefaultHousehold();
  const canEdit = canWritePeople(household);
  const today = todayIso();
  const current = today.slice(0, 7);
  const { success, error: showError } = useToastContext();

  const employment = useEmployment(householdId, employmentId);
  const people = usePeople(householdId, true);
  const accounts = useAccounts({ householdId: householdId ?? '' });
  const recurrences = useRecurringTransactions({ householdId: householdId ?? '' });
  const events = useEmploymentEvents(householdId, employmentId, monthRange(addMonthKey(current, -2)).from, monthRange(addMonthKey(current, 13)).to);
  const launchesQuery = useTransactions({
    householdId,
    startDate: localDate(monthRange(addMonthKey(current, -12)).from),
    endDate: localDate(monthRange(current).to),
    type: CategoryType.INCOME,
    limit: 100,
  });
  const launches: LaunchCandidate[] = useMemo(
    () =>
      ((launchesQuery.data?.data ?? []) as Array<{ id: string; type?: string; amount: number; date: string; recurringTransactionId?: string | null }>).map((t) => ({
        id: t.id,
        type: t.type,
        amount: Number(t.amount),
        date: String(t.date).slice(0, 10),
        recurringTransactionId: t.recurringTransactionId ?? null,
      })),
    [launchesQuery.data],
  );

  const deleteMutation = useDeleteEmployment();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const accountName = useMemo(() => {
    const byId = new Map<string, string>((accounts.data?.accounts ?? []).map((a): [string, string] => [a.id, a.name]));
    return (id: string | null) => (id ? byId.get(id) ?? id : tx('incomeNone'));
  }, [accounts.data, tx]);
  const recurrenceName = useMemo(() => {
    const byId = new Map<string, string>(recurrenceList(recurrences.data).map((r): [string, string] => [r.id, r.description]));
    return (id: string | null) => (id ? byId.get(id) ?? tx('incomeItemRecurrenceMissing') : tx('incomeNone'));
  }, [recurrences.data, tx]);

  const removeEmployment = async () => {
    if (!householdId) return;
    setDeleting(true);
    try {
      await deleteMutation.mutateAsync({ householdId, id: employmentId });
      success(tx('incomeDeleted'));
      navigate('/app/income', { replace: true });
    } catch (error: unknown) {
      showError(errorText(error, tx));
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  let body: ReactNode;
  if (employment.isPending || !householdId) {
    body = <p role="status" className={`text-sm ${MUTED}`}>{tx('incomeLoading')}</p>;
  } else if (employment.isError) {
    const notFound = (employment.error as { status?: number } | null)?.status === 404;
    body = (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">{notFound ? tx('incomeNotFound') : tx('incomeErrLoad')}</p>
        <Link to="/app/income" className="text-sm text-primary-600 dark:text-primary-400 hover:underline">{tx('incomeBack')}</Link>
      </div>
    );
  } else {
    const e = employment.data;
    const status = employmentStatus(e, today);
    const owner = (people.data ?? []).find((p) => p.id === e.personId)?.name ?? '';
    const ctx: DetailCtx = {
      householdId,
      employment: e,
      events: events.data,
      canEdit,
      today,
      launches,
      accountName,
      recurrenceName,
      ownerName: owner,
    };
    const statusTone = status === 'active' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
    const statusLabel = status === 'active' ? tx('incomeStatusActive') : status === 'ended' ? tx('incomeStatusEnded') : tx('incomeStatusInactive');
    body = <JobBody ctx={ctx} statusTone={statusTone} statusLabel={statusLabel} canEdit={canEdit} onEdit={() => setEditing(true)} onDelete={() => setConfirmDelete(true)} loadError={events.isError} />;
  }

  return (
    <div className="pb-8">
      <div className="mb-4">
        <Link to="/app/income" className="inline-flex min-h-[44px] items-center gap-1 text-sm text-gray-600 hover:underline dark:text-gray-400">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {tx('incomeBack')}
        </Link>
      </div>
      <div className="max-w-2xl">{body}</div>
      {editing && employment.data && householdId && (
        <EmploymentFormDialog open={editing} onClose={() => setEditing(false)} householdId={householdId} employment={employment.data} />
      )}
      <ConfirmModal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => void removeEmployment()}
        title={tx('incomeDeleteTitle')}
        message={tx('incomeDeleteMessage')}
        confirmText={tx('incomeDeleteConfirm')}
        cancelText={tx('incomeFormCancel')}
        variant="danger"
        isLoading={deleting}
      />
    </div>
  );
};

export default IncomeDetail;

/** P47 #18: one section of the detail, closed with its summary; it opens with a tap, its notes in the "i". */
function DetailFold({ title, summary, notes, children }: { title: string; summary: string; notes?: string[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const info = usePanelInfo(notes && notes.length > 0 ? <>{notes.map((n) => <p key={n}>{n}</p>)}</> : null, title, { compact: true });
  return (
    <section aria-label={title} className={`${CARD_CLS} space-y-3`}>
      <div className="flex items-start gap-1">
        <h2 className="min-w-0 flex-1">
          <button
            type="button"
            data-testid="detail-fold"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={() => setOpen((v) => !v)}
            className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
          >
            <span className="min-w-0">
              <span className={`block ${SECTION_TITLE_CLS}`}>{title}</span>
              <span className={`block text-xs ${MUTED}`}>{summary}</span>
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        </h2>
        {notes && notes.length > 0 && info.button}
      </div>
      {notes && notes.length > 0 && info.text}
      {open && (
        <div id={id}>
          <SectionInFold.Provider value={true}>{children}</SectionInFold.Provider>
        </div>
      )}
    </section>
  );
}

function JobBody({ ctx, statusTone, statusLabel, canEdit, onEdit, onDelete, loadError }: {
  ctx: DetailCtx; statusTone: string; statusLabel: string; canEdit: boolean; onEdit: () => void; onDelete: () => void; loadError: boolean;
}) {
  const tx = useIncomeTexts();
  const money = useMoney();
  const { locale } = useI18n();
  const e = ctx.employment;
  const net = useNetOfMonth(ctx);
  const summary = useSectionSummaries(ctx);
  const notes = useSectionNotes(ctx);
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsId = useId();
  return (
    <div className="space-y-4">
      {/* P47 #18: the net forecast of the month in sight; the actions in the actions menu */}
      <header className={`${CARD_CLS} space-y-2`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-xl font-light text-gray-900 dark:text-white">{e.employer}</h1>
            <p className={`text-sm ${MUTED}`}>{ctx.ownerName || tx('incomeOwnerNone')}</p>
          </div>
          <div className="flex items-center gap-1">
            <span className={`${CHIP_CLS} ${statusTone}`}>{statusLabel}</span>
            <button
              type="button"
              onClick={() => setActionsOpen((v) => !v)}
              aria-expanded={actionsOpen}
              aria-controls={actionsOpen ? actionsId : undefined}
              aria-label={tx('incomeMoreActions')}
              data-testid="job-actions"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <MoreVertical className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        {!e.isActive && <p className="text-sm text-amber-700 dark:text-amber-300">{tx('incomeInactiveNotice')}</p>}
        {actionsOpen && (
          <div id={actionsId} className="flex flex-wrap gap-2 pt-1">
            <Link to={`/app/income/simulator?employmentId=${e.id}`} className={BTN_SECONDARY_TOUCH}>{tx('incomeSimRaiseButton')}</Link>
            {canEdit && (
              <>
                <button type="button" onClick={onEdit} className={BTN_SECONDARY_TOUCH}>
                  <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                  {tx('incomeEdit')}
                </button>
                <button type="button" onClick={onDelete} className={`${BTN_SECONDARY_TOUCH} text-red-600 dark:text-red-400`}>
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  {tx('incomeDelete')}
                </button>
              </>
            )}
          </div>
        )}
        {net && (
          <div className="pt-1" data-testid="job-net">
            <p className={`text-xs ${MUTED}`}>{tx('incomeDetailNetMonth', { month: monthNameOf(net.paymentDate.slice(0, 7), locale) })}</p>
            <p className="text-2xl font-light text-emerald-600 dark:text-emerald-400 tabular-nums">{money(net.netCents / 100)}</p>
            <p className={`text-xs ${MUTED}`}>{tx('incomeSalaryForecastPaid', { date: longDay(net.paymentDate) })}</p>
            {net.vacationDays > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">{tx('incomeSalaryForecastReduced', { days: net.vacationDays })}</p>}
          </div>
        )}
      </header>
      <DetailFold title={tx('incomeSectionSalary')} summary={summary.salary} notes={notes.salary}><SalarySection ctx={ctx} /></DetailFold>
      <DetailFold title={tx('incomeSectionItems')} summary={summary.items} notes={notes.items}><ItemsSection ctx={ctx} /></DetailFold>
      <DetailFold title={tx('incomeSectionVacations')} summary={summary.vacations}><VacationsSection ctx={ctx} /></DetailFold>
      <DetailFold title={tx('incomeSectionFgts')} summary={summary.fgts} notes={notes.fgts}><FgtsSection ctx={ctx} /></DetailFold>
      <DetailFold title={tx('incomeSectionData')} summary={summary.data}><DataSection ctx={ctx} /></DetailFold>
      {loadError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{tx('incomeLoadError')}</p>}
    </div>
  );
}
