import { signOutAndLeave } from "../utils/signOutFlow";
import { appTx } from "../utils/appTexts";
import { useToastContext } from "../context/ToastContext";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { Wallet, LogOut, Menu, X, User, ChevronLeft, ChevronRight } from "lucide-react";
import { useState, useEffect, useCallback, useRef } from "react";
import { StaleDataNotice } from "./OfflineCache";
import { DemoNotice } from "../demo/DemoNotice";
import { OnboardingModal } from "./OnboardingModal";
import { VerificationModal } from "./VerificationModal";
import { useUser } from "../hooks/api/useUsers";
import { useCommandMenu } from "../context/CommandMenuContext";
import { HouseholdSelector } from "./HouseholdSelector";
import { useDefaultHousehold } from "../hooks/useDefaultHousehold";
import { useCapturesCount } from "../hooks/api/useCaptures";
import { useNativeOpenRequests } from "../native/nativeOpen";
import { useNativeBacklogSync } from "../native/nativeBacklog";
import MobileShell from "./mobile/MobileShell";
import AddTransactionLauncher from "./AddTransactionLauncher";
import MonthSelector from "./mobile/MonthSelector";
import DesktopNav from "./DesktopNav";
import { shellText } from "../utils/shellTexts";
import { screenForPath } from "../utils/mobileShell";
import { AVATAR_PATH, desktopUsesMonthSelector } from "../utils/desktopShell";
import { SelectedMonthProvider } from "../context/SelectedMonthContext";
import { useIsMobileShell } from "../hooks/useIsMobileShell";

const Layout = () => {
  const { logout, currentUser } = useAuth();
  const { warning } = useToastContext();
  const { t } = useI18n();
  const { setDisabled: setCommandMenuDisabled } = useCommandMenu();
  // The captures waiting for a decision: the badge of the "Capturas" item.
  const { householdId } = useDefaultHousehold();
  const { data: pendingCaptures } = useCapturesCount(householdId);
  const isMobile = useIsMobileShell();
  const { pathname } = useLocation();
  const showMonth = desktopUsesMonthSelector(screenForPath(pathname));
  const navigate = useNavigate();
  // P01 D3: a tap on the "compra capturada" notice opens the capture box.
  useNativeOpenRequests(navigate);
  // P50 10: the phone warns when the Caixa piled up (and takes the warning away below the limit).
  useNativeBacklogSync(householdId);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [checkingOnboarding, setCheckingOnboarding] = useState<boolean>(true);
  const [displayName, setDisplayName] = useState<string>("");

  const handleLogout = useCallback(async (): Promise<void> => {
    await signOutAndLeave(logout, () => navigate("/login"), () => warning(appTx("appAuthSignOutFailed")));
  }, [logout, navigate, warning]);

  const { data: user } = useUser();

  // Sincronizar o estado do CMDK com o onboarding
  useEffect(() => {
    setCommandMenuDisabled(showOnboarding);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOnboarding]); // setCommandMenuDisabled deve ser estável

  // Usar refs para rastrear valores anteriores e evitar loops
  const prevUserRef = useRef<typeof user>();
  const prevCurrentUserRef = useRef<typeof currentUser>();
  const hasInitializedRef = useRef(false);

  // Verificar se precisa mostrar onboarding e carregar displayName
  useEffect(() => {
    if (!currentUser) {
      if (hasInitializedRef.current) return; // Já foi inicializado, não fazer nada
      setCheckingOnboarding(false);
      setDisplayName("");
      setShowOnboarding(false);
      hasInitializedRef.current = true;
      return;
    }

    // Verificar se user realmente mudou (comparando IDs)
    const userChanged = user?.id !== prevUserRef.current?.id;
    const currentUserChanged = currentUser?.uid !== prevCurrentUserRef.current?.uid;
    // Verificar se onboardingCompleted mudou (importante para refazer onboarding)
    const onboardingStatusChanged = user?.onboardingCompleted !== prevUserRef.current?.onboardingCompleted;
    
    if (!currentUserChanged && !userChanged && !onboardingStatusChanged && hasInitializedRef.current) {
      return; // Nada mudou, não fazer nada
    }

    // Atualizar refs
    prevUserRef.current = user;
    prevCurrentUserRef.current = currentUser;

    if (user) {
      // Carregar displayName
      const newDisplayName = user.displayName || "";
      setDisplayName(newDisplayName);
      
      // Mostrar onboarding se não estiver completado
      setShowOnboarding(!user.onboardingCompleted);
      setCheckingOnboarding(false);
    } else {
      // Se não há dados do usuário ainda, aguardar
      if (!hasInitializedRef.current) {
        setCheckingOnboarding(false);
      }
    }
    
    hasInitializedRef.current = true;
  }, [currentUser, user, user?.onboardingCompleted]); // Adicionar user?.onboardingCompleted como dependência

  const handleOnboardingComplete = () => {
    setShowOnboarding(false);
  };

  const avatar = (
    <Link
      to={AVATAR_PATH}
      aria-label="Abrir Ajustes"
      className="relative h-10 w-10 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center"
    >
      <User className="h-5 w-5 text-primary-600 dark:text-primary-400" aria-hidden="true" />
    </Link>
  );

  // Modals shared by the desktop layout and the mobile shell.
  const modals = (
    <>
      {/* Onboarding Modal */}
      {!checkingOnboarding && (
        <OnboardingModal
          isOpen={showOnboarding}
          onComplete={handleOnboardingComplete}
        />
      )}

      {/* Verification Modal */}
      <VerificationModal />

    </>
  );

  // Below 768 px the mobile shell replaces the sidebar and the header; from 768 px up, nothing below changes.
  if (isMobile) {
    return (
      <SelectedMonthProvider>
        <MobileShell
          pendingCaptures={pendingCaptures ?? 0}
          onLogout={handleLogout}
          householdSelector={<HouseholdSelector collapsed={false} />}
        >
          <DemoNotice />
          <StaleDataNotice />
          <Outlet />
        </MobileShell>
        {modals}
      </SelectedMonthProvider>
    );
  }

  return (
    <SelectedMonthProvider>
    <div className="h-screen bg-gray-50 dark:bg-gray-900 flex overflow-hidden">
      {/* Sidebar */}
      <aside
        aria-label={t.landingNavAriaLabel || shellText(t, 'shellMainNav')}
        className={`
          fixed inset-y-0 left-0 z-50 bg-white dark:bg-gray-800 border-r border-gray-100 dark:border-gray-800 transform transition-all duration-300 ease-in-out h-screen
          ${sidebarCollapsed ? 'w-20' : 'w-64'}
          xl:translate-x-0
          ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}
        `}
      >
        <div className="flex flex-col h-screen">
          {/* Logo */}
          <div className={`flex items-center justify-between h-16 border-b border-gray-100 dark:border-gray-800 ${sidebarCollapsed ? 'px-4' : 'px-6'}`}>
            {!sidebarCollapsed && (
              <Link to="/app" className="flex items-center hover:opacity-80 transition-opacity">
                <Wallet className="h-8 w-8 text-primary-600" />
                <span className="ml-2 text-xl font-light text-gray-900 dark:text-white">{t.appNameWithBeta}</span>
              </Link>
            )}
            {sidebarCollapsed && (
              <Link to="/app" className="flex items-center justify-center hover:opacity-80 transition-opacity">
                <Wallet className="h-8 w-8 text-primary-600" />
              </Link>
            )}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                aria-label={sidebarCollapsed ? shellText(t, 'shellExpandMenu') : shellText(t, 'shellCollapseMenu')}
                className="hidden xl:flex text-gray-400 dark:text-gray-500 hover:opacity-70 transition-opacity p-1.5"
                title={sidebarCollapsed ? shellText(t, 'shellExpandMenu') : shellText(t, 'shellCollapseMenu')}
              >
                {sidebarCollapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
              </button>
              <button
                onClick={() => setSidebarOpen(false)}
                aria-label={t.closeMenu}
                className="xl:hidden text-gray-900 dark:text-white hover:opacity-70 transition-opacity p-2"
              >
                <X className="h-6 w-6" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Navigation: the five destinations and the Mais, the same lists as the phone (DesktopNav) */}
          <nav aria-label={shellText(t, 'shellMainNav')} className={`flex-1 py-6 overflow-y-auto ${sidebarCollapsed ? 'px-2' : 'px-4'}`}>
            <DesktopNav pendingCaptures={pendingCaptures ?? 0} collapsed={sidebarCollapsed} onNavigate={() => setSidebarOpen(false)} />
          </nav>

          {/* User Section */}
          <div 
            className={`border-t border-gray-100 dark:border-gray-800 flex-shrink-0 ${sidebarCollapsed ? 'p-2' : 'p-4'} xl:pb-4`}
            style={{ 
              paddingBottom: 'max(2rem, calc(1.5rem + env(safe-area-inset-bottom, 0px) + 20px))'
            }}
          >
            {/* Household Selector */}
            <div className="mb-3">
              <HouseholdSelector collapsed={sidebarCollapsed} />
            </div>

            {!sidebarCollapsed && (
              <div className="flex items-center mb-3">
                <div className="flex-shrink-0">
                  {avatar}
                </div>
                <div className="ml-3 flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                    {displayName || currentUser?.email?.split("@")[0] || t.user}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                    {currentUser?.email || ""}
                  </p>
                </div>
              </div>
            )}
            {sidebarCollapsed && (
              <div className="flex justify-center mb-3">
                {avatar}
              </div>
            )}
            <button
              onClick={handleLogout}
              aria-label={t.logout}
              className={`w-full flex items-center justify-center text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity ${sidebarCollapsed ? 'px-2 py-2.5' : 'px-4 py-2.5'}`}
              title={sidebarCollapsed ? t.logout : undefined}
            >
              <LogOut className={`h-4 w-4 ${sidebarCollapsed ? '' : 'mr-2'}`} aria-hidden="true" />
              {!sidebarCollapsed && t.logout}
            </button>
          </div>
        </div>
      </aside>

      {/* Overlay for mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-gray-600 bg-opacity-75 z-40 xl:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Content */}
      <div className={`flex-1 flex flex-col overflow-hidden transition-all duration-300 ${sidebarCollapsed ? 'xl:ml-20' : 'xl:ml-64'}`}>
        {/* Top Navbar - Always visible */}
        <header className="bg-white dark:bg-gray-800 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div className="flex items-center justify-between h-16 px-4 xl:px-6">
            {/* Left side - Menu button (mobile) */}
            <div className="flex w-10 flex-none items-center">
              <button
                onClick={() => setSidebarOpen(true)}
                aria-label={t.openMenu}
                aria-expanded={sidebarOpen}
                className="xl:hidden text-gray-900 dark:text-white hover:opacity-70 transition-opacity p-2"
              >
                <Menu className="h-6 w-6" aria-hidden="true" />
              </button>
            </div>

            {/* Center - the month of the screens that read it (same rule as the phone, utils/desktopShell) */}
            {showMonth ? <MonthSelector /> : <div className="flex-1" />}

            {/* P27 L9: the bell left the header; the invites are in Ajustes and the avatar carries the dot */}
            <div className="w-10 flex-none" aria-hidden="true" />
          </div>
        </header>

        {/* Cmd+K Hint - Hidden during onboarding */}
        {!showOnboarding && (
          <div className="hidden xl:block fixed bottom-4 right-4 z-30">
            <div className="bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-lg px-3 py-2 shadow-md flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
              <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded text-xs font-mono text-gray-900 dark:text-gray-100">
                {navigator.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl"}
              </kbd>
              <span>+</span>
              <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded text-xs font-mono text-gray-900 dark:text-gray-100">
                K
              </kbd>
            </div>
          </div>
        )}

        {/* P47 #23: the same "+" as the phone, above the Ctrl+K hint (from xl up); hidden during the first use, like the
            hint. The page keeps room at its end for both: 24 + 56 px, and 80 + 56 px from xl up */}
        {!showOnboarding && <AddTransactionLauncher className="fixed bottom-6 right-6 xl:bottom-20" />}

        {/* Page Content */}
        <main id="main-content" className="flex-1 overflow-y-auto pb-24 xl:pb-40" role="main">
          <DemoNotice />
          <StaleDataNotice />
          <div className="max-w-7xl mx-auto py-8 px-5 sm:px-6 xl:px-8">
            <Outlet />
          </div>
        </main>
        
        {/* Mobile Banner: on the web only; inside the Android app it says the site is not the app, which is not true there */}
      </div>
      
      {modals}
    </div>
    </SelectedMonthProvider>
  );
};

export default Layout;
