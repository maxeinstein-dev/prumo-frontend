import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import LoadFailureNotice from '../components/LoadFailureNotice';
import PositionDetailView from '../components/investments/PositionDetailView';
import PortfolioView from '../components/investments/PortfolioView';
import { BTN_PRIMARY } from '../components/people/ui';
import { useI18n } from '../context/I18nContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useAccounts } from '../hooks/api/useAccounts';
import { useSavingsGoals } from '../hooks/api/useSavingsGoals';
import { isLoadFailure } from '../utils/loadFailure';
import { invText } from '../utils/investmentsTexts';
import { investmentsPath, pickInvestmentAccount, type GoalRef } from '../utils/investments';

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const BTN_P = `${BTN_PRIMARY} min-h-[44px]`;

/** The Investimentos page: positions of an investment account, by goal; the detail of a position at /:accountId/:positionId. */
const Investments = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { accountId, positionId } = useParams();
  const { householdId } = useDefaultHousehold();
  const accounts = useAccounts({ householdId: householdId ?? '' });
  const goalsQuery = useSavingsGoals({ householdId: householdId ?? '' });

  const { account, options } = useMemo(
    () => pickInvestmentAccount(accounts.data?.accounts ?? [], accountId),
    [accounts.data, accountId],
  );
  const goals: GoalRef[] = useMemo(
    () =>
      (goalsQuery.data ?? []).map((g) => ({
        id: g.id,
        name: g.name,
        targetAmount: Number(g.targetAmount),
        currentAmount: Number(g.currentAmount),
        remaining: g.remaining === undefined ? undefined : Number(g.remaining),
        fromPositions: g.fromPositions === true,
      })),
    [goalsQuery.data],
  );

  let body;
  if (accounts.isLoading || (!accounts.data && !accounts.isError)) {
    body = <p role="status" className="py-8 text-center text-sm text-rc-ink2">{invText(t, 'invAccountsLoading')}</p>;
  } else if (isLoadFailure({ isError: accounts.isError, data: accounts.data })) {
    body = <LoadFailureNotice message={invText(t, 'invLoadError')} onRetry={() => void accounts.refetch()} />;
  } else if (options.length === 0) {
    body = (
      <div className={`${CARD} space-y-3 text-center`}>
        <h2 className="text-base font-medium text-rc-ink">{invText(t, 'invNoAccountTitle')}</h2>
        <p className="text-sm text-rc-ink2">{invText(t, 'invNoAccount')}</p>
        <Link to="/app/accounts" className={`${BTN_P} mx-auto max-w-xs`}>{invText(t, 'invGoToAccounts')}</Link>
      </div>
    );
  } else if (!account) {
    body = (
      <div className={`${CARD} space-y-3 text-center`}>
        <p role="alert" className="text-sm text-rc-red">{invText(t, 'invAccountNotFound')}</p>
        <Link to={investmentsPath()} className="inline-flex min-h-[44px] items-center text-sm text-rc-accentInk">{invText(t, 'invBack')}</Link>
      </div>
    );
  } else {
    body = (
      <>
        {positionId ? (
          <PositionDetailView key={positionId} accountId={account.id} positionId={positionId} goals={goals} />
        ) : (
          <PortfolioView
            householdId={householdId ?? undefined}
            accountId={accountId}
            accounts={options.map((a) => ({ id: a.id, name: a.name }))}
            goals={goals}
            onAccountChange={(id) => navigate(investmentsPath(id))}
          />
        )}
      </>
    );
  }

  return (
    // P47 #20: one central column; wider on the computer, where the table of the assets compares them side by side
    <div className="mx-auto max-w-2xl space-y-4 lg:max-w-5xl">
      <PageHeader title={invText(t, 'invTitle')} description={invText(t, 'invLine')} info={invText(t, 'invDescription')} />
      {body}
    </div>
  );
};

export default Investments;
