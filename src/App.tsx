import { loginUrl, postLoginTarget } from './utils/loginFlow';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { lazy, Suspense, ReactNode, Component, ErrorInfo, ReactElement, useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TransactionsProvider } from './context/TransactionsContext';
import { ToastProvider } from './context/ToastContext';
import { CommandMenuProvider } from './context/CommandMenuContext';
import { ConfettiProvider } from './context/ConfettiContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { I18nProvider } from './context/I18nContext';
import { ThemeProvider } from './context/ThemeContext';
import { useNativeBackBridge } from './native/nativeBack';
import { useLiveUpdate } from './hooks/useLiveUpdate';
import { DemoBlurProvider } from './context/DemoBlurContext';
import { OfflineCacheBoundary, OfflineCardPrefetch } from './components/OfflineCache';
import OfflineEconomiasPrefetch from './components/OfflineEconomiasPrefetch';
import { queryClient } from './lib/queryClient';
import Layout from './components/Layout';
import { AnalyticsTracker } from './components/AnalyticsTracker';
import { LoadingSpinner } from './components/LoadingSpinner';
import { VersionUpdatePrompt } from './components/VersionUpdatePrompt';
import { MaintenanceModal } from './components/MaintenanceModal';
import { useMaintenanceMode } from './hooks/useMaintenanceMode';
import { PRODUCT_PAGE_URL, publicHomeTarget } from './utils/landingRoute';

// Lazy load pages for better code splitting and initial bundle size
import { isNativeApp } from './native/captureReader';
import CaptureLocationOffer from './components/capture/CaptureLocationOffer';
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Transactions = lazy(() => import('./pages/Transactions'));
const RecurringTransactions = lazy(() => import('./pages/RecurringTransactions'));
const Accounts = lazy(() => import('./pages/Accounts'));
const SavingsGoals = lazy(() => import('./pages/SavingsGoals'));
const CreditCards = lazy(() => import('./pages/CreditCards'));
const People = lazy(() => import('./pages/People'));
const Settings = lazy(() => import('./pages/Settings'));
const Captures = lazy(() => import('./pages/Captures'));
const CashFlow = lazy(() => import('./pages/CashFlow'));
const MonthClose = lazy(() => import('./pages/MonthClose'));
const Savings = lazy(() => import('./pages/Savings'));
const Spending = lazy(() => import('./pages/Spending'));
const NetWorth = lazy(() => import('./pages/NetWorth'));
const Investments = lazy(() => import('./pages/Investments'));
const Income = lazy(() => import('./pages/Income'));
const IncomeDetail = lazy(() => import('./pages/IncomeDetail'));
const IncomeSimulator = lazy(() => import('./pages/IncomeSimulator'));
const IncomeCalendar = lazy(() => import('./pages/IncomeCalendar'));

interface PrivateRouteProps {
  children: ReactNode;
}

const PrivateRoute = ({ children }: PrivateRouteProps) => {
  const { currentUser } = useAuth();
  const location = useLocation();
  // A visit to a page without a session goes to the login, which brings the person back here after the sign-in.
  return currentUser ? <>{children}</> : <Navigate to={loginUrl({ from: `${location.pathname}${location.search}` })} replace />;
};

const PublicRoute = ({ children }: PrivateRouteProps) => {
  const { currentUser } = useAuth();
  const location = useLocation();
  // Signed in: the page asked for (?next=, internal only) or /app. The login page's own navigate would lose the race.
  return !currentUser ? <>{children}</> : <Navigate to={postLoginTarget(location.search)} replace />;
};

// Loading fallback component
const PageLoader = () => (
  <div className="flex items-center justify-center min-h-screen">
    <LoadingSpinner />
  </div>
);

// Error fallback for lazy loaded modules
const LazyLoadErrorFallback = ({ error, retry }: { error: Error; retry: () => void }) => {
  const isChunkError = 
    error.message?.includes('Failed to fetch dynamically imported module') ||
    error.message?.includes('Loading chunk') ||
    error.message?.includes('Load chunk') ||
    error.message?.includes('text/html');

  if (isChunkError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-4">
        <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 text-center">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-4">
            Nova versão disponível
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mb-6">
            Uma nova versão do aplicativo está disponível. Por favor, recarregue a página para continuar.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="w-full px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-medium"
          >
            Recarregar página
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4">
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 text-center">
        <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-4">
          Erro ao carregar página
        </h2>
        <p className="text-gray-600 dark:text-gray-400 mb-6">
          Ocorreu um erro ao carregar esta página. Tente novamente.
        </p>
        <button
          onClick={retry}
          className="w-full px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-medium"
        >
          Tentar novamente
        </button>
      </div>
    </div>
  );
};

// Error Boundary for lazy loaded modules
class LazyLoadErrorBoundary extends Component<
  { children: ReactNode; fallback?: (error: Error, retry: () => void) => ReactElement },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: ReactNode; fallback?: (error: Error, retry: () => void) => ReactElement }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(_error: Error, _errorInfo: ErrorInfo) {
    // Lazy load error
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError && this.state.error) {
      if (this.props.fallback) {
        return this.props.fallback(this.state.error, this.handleRetry);
      }
      return <LazyLoadErrorFallback error={this.state.error} retry={this.handleRetry} />;
    }

    return this.props.children;
  }
}

// "/" goes to the app when signed in, to the login in the Android app, and to the product page on the portfolio
// otherwise (utils/landingRoute.ts).
const HomeRedirect = () => {
  const { currentUser } = useAuth();
  const target = publicHomeTarget({ signedIn: !!currentUser, native: isNativeApp() });
  if (target === 'product-page') return <LeaveForProductPage />;
  return <Navigate to={target} replace />;
};

// Signed out on the site: the product page lives on the portfolio. replace() keeps "/" out of the history, so Back
// does not bounce between the two.
const LeaveForProductPage = () => {
  useEffect(() => {
    window.location.replace(PRODUCT_PAGE_URL);
  }, []);
  return <PageLoader />;
};

// Legacy route redirect component that preserves query strings
const LegacyRouteRedirect = ({ to }: { to: string }) => {
  const location = useLocation();
  const search = location.search;
  return <Navigate to={`${to}${search}`} replace />;
};

// Wrapper component for private routes that need TransactionsProvider
const PrivateRoutesWrapper = ({ children }: { children: ReactNode }) => {
  return (
    <OfflineCacheBoundary>
      <TransactionsProvider>
        <OfflineCardPrefetch />
        <OfflineEconomiasPrefetch />
        {/* P46 #05: the one-time notice about the location of the captures (Android app only) */}
        <CaptureLocationOffer />
        {children}
      </TransactionsProvider>
    </OfflineCacheBoundary>
  );
};

function AppRoutes() {
  const { isMaintenanceMode, endTime } = useMaintenanceMode();
  // The Android back button goes to Início and shows "toque de novo para sair" (see native/nativeBack.ts).
  useNativeBackBridge();
  // Over-the-air screen updates, only inside the Android app (P42; hooks/useLiveUpdate.ts).
  useLiveUpdate();

  // Em manutenção, o modal cobre todas as rotas (a landing page saiu, P32 L3)
  if (isMaintenanceMode) {
    return <MaintenanceModal endTime={endTime} />;
  }

  return (
    <>
      <AnalyticsTracker />
      <VersionUpdatePrompt />
      <LazyLoadErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/" element={<HomeRedirect />} />
          {/* The marketing, support and legal pages left the app (P32 L3): their paths go to "/" */}
          <Route path="/home" element={<LegacyRouteRedirect to="/" />} />
          <Route path="/terms" element={<LegacyRouteRedirect to="/" />} />
          <Route path="/privacy" element={<LegacyRouteRedirect to="/" />} />
          <Route path="/support" element={<LegacyRouteRedirect to="/" />} />
          {/* Legacy route redirects - redirect old routes to new /app/* routes (preserves query strings) */}
          <Route path="/transactions" element={<LegacyRouteRedirect to="/app/transactions" />} />
          <Route path="/budgets" element={<LegacyRouteRedirect to="/app/spending" />} />
          <Route path="/recurring" element={<LegacyRouteRedirect to="/app/recurring" />} />
          <Route path="/accounts" element={<LegacyRouteRedirect to="/app/accounts" />} />
          <Route path="/goals" element={<LegacyRouteRedirect to="/app/goals" />} />
          <Route path="/reports" element={<LegacyRouteRedirect to="/app/spending" />} />
          <Route path="/settings" element={<LegacyRouteRedirect to="/app/settings" />} />
          <Route
            path="/app"
            element={
              <PrivateRoute>
                <PrivateRoutesWrapper>
                  <Layout />
                </PrivateRoutesWrapper>
              </PrivateRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="transactions" element={<Transactions />} />
            <Route path="captures" element={<Captures />} />
            <Route path="budgets" element={<LegacyRouteRedirect to="/app/spending" />} />
            <Route path="recurring" element={<RecurringTransactions />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="cash-flow" element={<CashFlow />} />
            <Route path="month-close" element={<MonthClose />} />
            <Route path="review" element={<LegacyRouteRedirect to="/app/spending" />} />
            <Route path="savings" element={<Savings />} />
            <Route path="spending" element={<Spending />} />
            <Route path="net-worth" element={<NetWorth />} />
            <Route path="investments" element={<Investments />} />
            <Route path="investments/:accountId" element={<Investments />} />
            <Route path="investments/:accountId/:positionId" element={<Investments />} />
            <Route path="income" element={<Income />} />
            <Route path="income/simulator" element={<IncomeSimulator />} />
            <Route path="income/calendar" element={<IncomeCalendar />} />
            <Route path="income/:employmentId" element={<IncomeDetail />} />
            <Route path="credit-cards" element={<CreditCards />} />
            <Route path="people" element={<People />} />
            <Route path="goals" element={<SavingsGoals />} />
            <Route path="reports" element={<LegacyRouteRedirect to="/app/spending" />} />
            <Route path="reports/classic" element={<LegacyRouteRedirect to="/app/spending" />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      </LazyLoadErrorBoundary>
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <AuthProvider>
          <ThemeProvider>
            <I18nProvider>
              <ToastProvider>
                <CurrencyProvider>
                  <DemoBlurProvider>
                    <CommandMenuProvider>
                      <ConfettiProvider>
                        <AppRoutes />
                      </ConfettiProvider>
                    </CommandMenuProvider>
                  </DemoBlurProvider>
                </CurrencyProvider>
              </ToastProvider>
            </I18nProvider>
          </ThemeProvider>
        </AuthProvider>
      </Router>
      {/* React Query DevTools - só aparece em desenvolvimento */}
    </QueryClientProvider>
  );
}

export default App;

