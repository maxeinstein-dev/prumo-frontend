import { useEffect, useId, useMemo, useState } from 'react';
import { ListChecks, Plus, Users } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { usePeople, usePeopleBalances, useUpdatePerson } from '../hooks/api/usePeople';
import type { Person } from '../hooks/api/usePeople';
import { formatCurrency } from '../utils/format';
import { balanceStatus, canWritePeople, mergePeopleRows, moneyText, myPerson, personMeFailureMessage, summarizeBalances } from '../utils/people';
import { useToastContext } from '../context/ToastContext';
import { usePeopleTx } from '../utils/peopleTexts';
import { PageHeader } from '../components/PageHeader';
import { PageButton } from '../components/PageButton';
import PersonFormDialog from '../components/people/PersonFormDialog';
import PersonDetail from '../components/people/PersonDetail';
import SettlementDialog from '../components/people/SettlementDialog';
import OrganizeSharesDialog from '../components/people/OrganizeSharesDialog';
import { CHECKBOX_CLS, Chip, ERROR_CLS, LINK_CLS, MUTED_CLS, getErrorMessage } from '../components/people/ui';

const TONE = {
  'owes-me': 'text-green-600 dark:text-green-400',
  'i-owe': 'text-red-600 dark:text-red-400',
  settled: 'text-gray-500 dark:text-gray-400',
} as const;

/** People page: balances (she owes me / I owe / net), the person's ledger, settlements and the organize wizard. */
const People = () => {
  const { t } = useI18n();
  const tx = usePeopleTx();
  const { baseCurrency } = useCurrency();
  const { householdId, household } = useDefaultHousehold();
  // Writing needs EDITOR or more; a viewer only reads.
  const canEdit = canWritePeople(household);
  const money = (cents: number): string => formatCurrency(cents / 100, baseCurrency);

  const [showInactive, setShowInactive] = useState(false);
  const balancesQuery = usePeopleBalances(householdId);
  const peopleQuery = usePeople(householdId, showInactive);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [settling, setSettling] = useState<Person | null>(null);
  const [organizeOpen, setOrganizeOpen] = useState(false);
  const { success, error: showError } = useToastContext();
  const updatePerson = useUpdatePerson();
  // "You" is not in the list (nobody splits with herself); this line is where she is seen and unlinked.
  const me = useMemo(() => myPerson(peopleQuery.data), [peopleQuery.data]);
  const handleNotMe = async () => {
    if (!me) return;
    try {
      await updatePerson.mutateAsync({ id: me.id, isMe: false });
      success(tx('pplPageNotMeDone'));
    } catch (err: unknown) {
      showError(personMeFailureMessage(err));
    }
  };

  const balances = useMemo(() => balancesQuery.data ?? [], [balancesQuery.data]);
  const rows = useMemo(() => mergePeopleRows(balances, peopleQuery.data ?? [], showInactive), [balances, peopleQuery.data, showInactive]);
  const summary = useMemo(() => summarizeBalances(balances), [balances]);
  const selected = rows.find((row) => row.person.id === selectedId) ?? null;

  // Another household: the person selected there does not exist here.
  useEffect(() => {
    setSelectedId(null);
  }, [householdId]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const loading = balancesQuery.isLoading || peopleQuery.isLoading;
  const netStatus = balanceStatus(summary.netCents / 100);
  // P47 #10: the summary is one number (the net); the two sides add something only when both are there
  const [sidesOpen, setSidesOpen] = useState(false);
  const bothSides = summary.owedToMeCents > 0 && summary.iOweCents > 0;
  const netLabel = netStatus.kind === 'owes-me' ? tx('pplPageToReceive') : netStatus.kind === 'i-owe' ? tx('pplPageToPay') : tx('pplPageSettled');
  const sidesId = useId();
  const netFigure = (
    <>
      <span className={`block text-xs ${MUTED_CLS}`}>{netLabel}</span>
      <span className={`block text-2xl font-light ${TONE[netStatus.kind]}`}>{money(Math.abs(summary.netCents))}</span>
    </>
  );
  // The line of a person: the balance with her, without her name (it is beside it)
  const rowBalance = (balance: number): string => {
    const status = balanceStatus(balance);
    if (status.kind === 'owes-me') return tx('pplRowOwesMe', { amount: moneyText(status.cents) });
    if (status.kind === 'i-owe') return tx('pplRowIOwe', { amount: moneyText(status.cents) });
    return status.label;
  };

  return (
    <div className="pb-8">
      <PageHeader title={t.peoplePage || tx('pplPageTitle')} description={tx('pplPageDescription')}>
        {canEdit && (
          <PageButton variant="secondary" icon={ListChecks} onClick={() => setOrganizeOpen(true)}>
            {tx('pplPageOrganize')}
          </PageButton>
        )}
        {canEdit && (
          <PageButton icon={Plus} onClick={openCreate}>
            {tx('pplPageNewPerson')}
          </PageButton>
        )}
      </PageHeader>

      {me && (
        <p data-testid="people-me" className={`mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${MUTED_CLS}`}>
          <span>{tx('pplPageYou')} <span className="text-gray-900 dark:text-white">{me.name}</span></span>
          {canEdit && (
            <button type="button" onClick={() => void handleNotMe()} disabled={updatePerson.isPending} className={LINK_CLS}>
              {tx('pplPageNotMe')}
            </button>
          )}
        </p>
      )}

      <section aria-label={tx('pplPageSummary')} id="people-net" data-testid="people-net" className="mb-6 rounded-md border border-gray-100 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
        {bothSides ? (
          <button type="button" onClick={() => setSidesOpen((v) => !v)} aria-expanded={sidesOpen} aria-controls={sidesOpen ? sidesId : undefined} id="people-net-toggle" data-testid="people-net-toggle" className="block min-h-[44px] w-full text-left">
            {netFigure}
          </button>
        ) : (
          <div>{netFigure}</div>
        )}
        {bothSides && sidesOpen && (
          <dl id={sidesId} className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className={`text-xs ${MUTED_CLS}`}>{tx('pplPageTheyOweMe')}</dt>
              <dd className="mt-1 text-green-600 dark:text-green-400">{money(summary.owedToMeCents)}</dd>
            </div>
            <div>
              <dt className={`text-xs ${MUTED_CLS}`}>{tx('pplPageIOwe')}</dt>
              <dd className="mt-1 text-red-600 dark:text-red-400">{money(summary.iOweCents)}</dd>
            </div>
          </dl>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] gap-6">
        <section aria-label={tx('pplPagePeopleLabel')} className="space-y-3 min-w-0">
          <label htmlFor="people-show-inactive" className="inline-flex items-center gap-2 text-sm text-gray-900 dark:text-gray-100 cursor-pointer">
            <input id="people-show-inactive" type="checkbox" checked={showInactive} className={CHECKBOX_CLS} onChange={(e) => setShowInactive(e.target.checked)} />
            {tx('pplPageShowInactive')}
          </label>
          {loading && <p className={`text-sm ${MUTED_CLS}`} role="status">{tx('pplPageLoading')}</p>}
          {balancesQuery.isError && <p role="alert" className={ERROR_CLS}>{getErrorMessage(balancesQuery.error, tx('pplPageErrBalances'))}</p>}
          {!loading && !balancesQuery.isError && rows.length === 0 && (
            <div className="px-4 py-8 text-center bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-md">
              <Users className="h-8 w-8 mx-auto text-gray-400" aria-hidden="true" />
              <p className="mt-2 text-sm text-gray-900 dark:text-white">{tx('pplPageNobody')}</p>
              <p className={`text-xs ${MUTED_CLS}`}>{tx('pplPageNobodyHint')}</p>
            </div>
          )}
          <ul className="space-y-2">
            {rows.map((row) => {
              const status = balanceStatus(row.balance?.balance ?? 0);
              const active = row.person.id === selectedId;
              return (
                <li key={row.person.id}>
                  <button type="button" onClick={() => setSelectedId(row.person.id)} aria-pressed={active}
                    className={`w-full text-left p-4 rounded-md border transition-colors ${active ? 'border-primary-500 bg-primary-50/40 dark:bg-primary-900/10' : 'border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800/50'}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-base font-light text-gray-900 dark:text-white truncate">{row.person.name}</span>
                      {!row.person.isActive && <Chip tone="gray">{tx('pplPageInactive')}</Chip>}
                    </span>
                    <span className={`block text-sm ${TONE[status.kind]}`}>{rowBalance(row.balance?.balance ?? 0)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="min-w-0">
          {selected ? (
            <PersonDetail key={selected.person.id} householdId={householdId} person={selected.person} balance={selected.balance} canEdit={canEdit}
              onEdit={(person) => { setEditing(person); setFormOpen(true); }} onSettle={setSettling} onDeleted={() => setSelectedId(null)} />
          ) : null}
        </div>
      </div>

      {formOpen && (
        <PersonFormDialog open={formOpen} onClose={() => setFormOpen(false)} householdId={householdId} person={editing}
          onSaved={(person) => { if (!editing) setSelectedId(person.id); }} />
      )}
      {settling && (
        <SettlementDialog open onClose={() => setSettling(null)} householdId={householdId} person={settling}
          balance={rows.find((row) => row.person.id === settling.id)?.balance?.balance ?? 0} />
      )}
      {organizeOpen && <OrganizeSharesDialog open onClose={() => setOrganizeOpen(false)} householdId={householdId} />}
    </div>
  );
};

export default People;
