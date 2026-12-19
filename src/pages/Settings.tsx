import { useCurrency } from "../context/CurrencyContext";
import { getErrorMessage } from "../utils/apiError";
import { usePanelInfo } from '../components/PanelInfo';
import { useI18n } from "../context/I18nContext";
import { useTheme } from "../context/ThemeContext";
import { useToastContext } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import {
  Settings,
  Info,
  User,
  Moon,
  Sun,
  RefreshCcw,
  Trash2,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { useState, useEffect, useCallback, type ReactNode } from "react";
import { Link } from "react-router-dom";
import packageJson from "../../package.json";
import { PageHeader } from "../components/PageHeader";
import {
  useUser,
  useUpdateUserPreferences,
  useDeleteUserAccount,
  useResetUserAccount,
} from "../hooks/api/useUsers";
import DeleteUserAccountModal from "../components/DeleteUserAccountModal";
import ResetAccountModal from "../components/ResetAccountModal";
import {
  useDefaultHousehold,
} from "../hooks/useDefaultHousehold";
import CategoryManager from "../components/categories/CategoryManager";
import SpendingGroupsManager from "../components/spending-groups/SpendingGroupsManager";
import CaptureDiagnostics from "../components/capture/CaptureDiagnostics";
import CaptureRulesCard from "../components/capture/CaptureRulesCard";
import CaptureReaderCard from "../components/capture/CaptureReaderCard";
import LiveUpdateAbout from "../components/liveUpdate/LiveUpdateAbout";
import { getLiveUpdate } from "../native/liveUpdate";
import CaptureDevicesCard from "../components/capture/CaptureDevicesCard";
import OpenFinanceCard from "../components/openFinance/OpenFinanceCard";
import { canWritePeople } from "../utils/people";
import ImportHubDialog from "../components/ImportHubDialog";
import { useOpenFinanceLinks } from "../hooks/api/useOpenFinance";
import { useIncomeBase } from "../hooks/api/useBudgets";
import { IncomeBaseCard } from "../components/spending/IncomeBaseCard";
import { useIsMobileShell } from "../hooks/useIsMobileShell";
import { useReaderStatus } from "../hooks/useReaderStatus";
import { formatCurrency } from "../utils/format";
import { incomeBaseAmount } from "../utils/spendingScreen";
import { monthKeyOf } from "../utils/mobileShell";
import { clearStorageKeepingLiveUpdate } from "../utils/liveUpdate";
import {
  SETTINGS_ENTRIES,
  entryDescription,
  openFinanceProblems,
  settingsPendency,
  type SettingsBlockId,
  type SettingsEntryId,
  type SettingsItem,
} from "../utils/settingsMap";
import {
  deleteUser,
  GoogleAuthProvider,
  reauthenticateWithPopup,
} from "firebase/auth";
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { homeTx } from "../utils/homeTexts";

const SettingsPage = () => {
  const { baseCurrency } = useCurrency();
  const { t } = useI18n();
  const hx = homeTx(t);
  const { theme, toggleTheme } = useTheme();
  const { success, error: showError } = useToastContext();
  const { currentUser } = useAuth();
  const { data: user } = useUser();
  const updatePreferences = useUpdateUserPreferences();
  const deleteUserAccount = useDeleteUserAccount();
  const resetUserAccount = useResetUserAccount();
  const [displayName, setDisplayName] = useState<string>("");
  const [isSavingName, setIsSavingName] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isResetAccountModalOpen, setIsResetAccountModalOpen] = useState(false);
  const { householdId, household } = useDefaultHousehold();
  const isMobile = useIsMobileShell();
  const [openEntry, setOpenEntry] = useState<SettingsEntryId | null>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const openFinanceLinks = useOpenFinanceLinks(householdId ?? undefined);
  const readerStatus = useReaderStatus();
  // "Tetos por categoria" shows the income base of the month once its entry is open (one cheap request).
  const incomeBase = useIncomeBase({
    householdId: openEntry === "recurring" ? householdId ?? undefined : undefined,
    month: monthKeyOf(new Date()),
  });
  const pendency = settingsPendency({
    openFinanceProblems: openFinanceProblems(openFinanceLinks.data ?? []),
    readerStatus,
  }, hx);

  // Carregar país e nome do usuário
  useEffect(() => {
    if (user) {
      if (user.displayName) {
        setDisplayName(user.displayName);
      } else if (currentUser?.displayName) {
        setDisplayName(currentUser.displayName);
      }
    }
  }, [user, currentUser]);

  const handleUpdateName = useCallback(async () => {
    if (!currentUser || !displayName.trim()) return;

    setIsSavingName(true);
    try {
      await updatePreferences.mutateAsync({ displayName: displayName.trim() });
      success(t.accountUpdated || hx('settingsProfileUpdated'));
      const { analyticsHelpers } = await import('../utils/analytics');
      analyticsHelpers.logDisplayNameUpdated();
    } catch (error: unknown) {
      const message = getErrorMessage(error, hx('settingsProfileError'));
      showError(message);
    } finally {
      setIsSavingName(false);
    }
  }, [
    currentUser,
    displayName,
    updatePreferences,
    success,
    showError,
    t.accountUpdated,
    hx,
  ]);

  const handleDeleteUserAccount = useCallback(
    async (email: string) => {
      if (!currentUser || !currentUser.email) {
        showError(hx('settingsNotSignedIn'));
        return;
      }

      // Verificar se o email digitado corresponde ao email do usuário
      if (email.toLowerCase() !== currentUser.email.toLowerCase()) {
        showError(
          t.emailDoesNotMatch ||
          hx('settingsEmailMismatch')
        );
        return;
      }

      try {
        // 1. Reautenticar o usuário antes de deletar (requisito do Firebase)
        // Verificar se o usuário fez login com Google
        const isGoogleUser =
          currentUser.providerData?.some(
            (provider) => provider.providerId === "google.com"
          ) ?? false;

        if (isGoogleUser) {
          // Para usuários Google, fazer reautenticação com Google
          const provider = new GoogleAuthProvider();
          await reauthenticateWithPopup(currentUser, provider);
        }
        // Para usuários com email/senha, tentar deletar diretamente
        // O Firebase pode exigir reautenticação, mas vamos tentar primeiro

        // 2. Deletar conta no backend primeiro
        await deleteUserAccount.mutateAsync();

        // 3. Depois deletar conta no Firebase Auth
        // Tentar deletar - se exigir reautenticação, o erro será capturado abaixo
        try {
          await deleteUser(currentUser);
        } catch (deleteError: any) {
          // Se o Firebase exigir reautenticação recente para email/senha
          if (
            deleteError.code === "auth/requires-recent-login" &&
            !isGoogleUser
          ) {
            showError(
              t.requiresRecentLogin ||
              hx('settingsRequiresRecentLoginLong')
            );
            return;
          }
          throw deleteError; // Re-lançar outros erros
        }

        // 4. Limpar cache do Service Worker
        if ("caches" in window) {
          try {
            const cacheNames = await caches.keys();
            await Promise.all(
              cacheNames.map((cacheName) => caches.delete(cacheName))
            );
          } catch (error) {
            // Error clearing cache
          }
        }

        // 5. Limpar localStorage e sessionStorage
        try {
          clearStorageKeepingLiveUpdate(localStorage);
          sessionStorage.clear();
        } catch (error) {
          // Error clearing storage
        }

        // Redirecionar para login será automático pelo AuthContext quando o usuário for deletado
      } catch (error: any) {

        // Se o erro for de reautenticação, mostrar mensagem específica
        if (error.code === "auth/requires-recent-login") {
          showError(
            t.requiresRecentLogin ||
            hx('settingsRequiresRecentLogin')
          );
        } else if (error.code === "auth/user-mismatch") {
          showError(hx('settingsAuthError'));
        } else if (
          error.code === "auth/popup-closed-by-user" ||
          error.code === "auth/cancelled-popup-request"
        ) {
          // Usuário cancelou o popup do Google
          showError(t.cancel || hx('settingsCancelled'));
        } else {
          const message = getErrorMessage(error, hx('settingsDeleteError'));
          showError(message);
        }
      }
    },
    [currentUser, deleteUserAccount, showError, t.cancel, t.emailDoesNotMatch, t.requiresRecentLogin, hx]
  );

  const handleResetPrumoAccount = useCallback(
    async () => {
      if (!currentUser) {
        showError(hx('settingsNotSignedIn'));
        return;
      }

      try {
        // Reset account data (deletes all data but keeps user)
        await resetUserAccount.mutateAsync();

        // Clear cache
        if ("caches" in window) {
          try {
            const cacheNames = await caches.keys();
            await Promise.all(
              cacheNames.map((cacheName) => caches.delete(cacheName))
            );
          } catch (error) {
            // Error clearing cache
          }
        }

        // Clear localStorage and sessionStorage
        try {
          clearStorageKeepingLiveUpdate(localStorage);
          sessionStorage.clear();
        } catch (error) {
          // Error clearing storage
        }

        // Reload page to trigger onboarding
        window.location.reload();
      } catch (error: any) {
        const message = getErrorMessage(error, hx('settingsResetError'));
        showError(message);
      }
    },
    [currentUser, resetUserAccount, showError, hx]
  );

  // Only inside the Android app: null in the browser and the PWA (native/liveUpdate.ts).
  const liveUpdate = getLiveUpdate();
  // P47 #14: the sentence of the panel Tema opens with the "i" of its title
  const themeInfo = usePanelInfo(t.themeDescription, t.appearance);

  function renderBlock(id: SettingsBlockId): ReactNode {
    switch (id) {
    case 'profile':
      return (
        <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <User className="h-5 w-5 mr-2" />
            {t.profile}
          </h2>

          <div className="space-y-4">
            {/* Nome */}
            <div>
              <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                {t.name}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    onBlur={handleUpdateName}
                    onKeyDown={(e) => e.key === "Enter" && handleUpdateName()}
                    className="block w-full px-3 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 pr-10 font-light tracking-tight"
                    placeholder={t.name}
                  />
                  {isSavingName && (
                    <div className="absolute inset-y-0 right-0 flex items-center pr-3">
                      <RefreshCcw className="h-4 w-4 text-primary-500 animate-spin" />
                    </div>
                  )}
                </div>
                <button
                  onClick={handleUpdateName}
                  disabled={isSavingName || !displayName.trim()}
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t.save}
                </button>
              </div>
            </div>

          </div>
        </div>
      );
    case 'theme':
      return (
        <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            {theme === "dark" ? (
              <Moon className="h-5 w-5 mr-2" />
            ) : (
              <Sun className="h-5 w-5 mr-2" />
            )}
            {t.appearance}
            {themeInfo.button}
          </h2>
          {themeInfo.text}
          <div className="mb-4 flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-gray-500 dark:text-gray-300">{t.languageLabel}:</span>
            <LanguageSwitcher />
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-gray-500 dark:text-gray-300">
                {t.theme}:
              </span>
              <span className="text-sm font-light text-gray-500 dark:text-gray-400">
                {theme === "dark" ? t.darkMode : t.lightMode}
              </span>
            </div>
            <button
              onClick={toggleTheme}
              className={`
                relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2
                ${theme === "dark" ? "bg-primary-600" : "bg-gray-300"}
              `}
              aria-label={t.theme}
            >
              <span
                className={`
                  inline-block h-4 w-4 transform rounded-full bg-white transition-transform
                  ${theme === "dark" ? "translate-x-6" : "translate-x-1"}
                `}
              />
            </button>
          </div>
        </div>
      );
    case 'captureDiagnostics':
      return (
        <CaptureDiagnostics />
      );
    case 'captureRules':
      return (
        <CaptureRulesCard householdId={householdId ?? undefined} canEdit={canWritePeople(household)} />
      );
    case 'captureReader':
      return (
        <CaptureReaderCard householdId={householdId ?? undefined} canEdit={canWritePeople(household)} />
      );
    case 'captureDevices':
      return (
        <CaptureDevicesCard />
      );
    case 'openFinance':
      return (
        <OpenFinanceCard householdId={householdId ?? undefined} canEdit={canWritePeople(household)} />
      );
    case 'categories':
      return (
        <CategoryManager householdId={householdId ?? undefined} canEdit={canWritePeople(household)} />
      );
    case 'incomeBase':
      return (
        <IncomeBaseCard householdId={householdId ?? undefined} month={monthKeyOf(new Date())} canEdit={canWritePeople(household)} />
      );
    case 'spendingGroups':
      return (
        <SpendingGroupsManager householdId={householdId ?? undefined} canEdit={canWritePeople(household)} />
      );
    case 'resetAccount':
      return (
        <div className="bg-white dark:bg-gray-900 border border-orange-200 dark:border-orange-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <RefreshCcw className="h-5 w-5 mr-2 text-orange-500" />
            {t.resetPrumoAccount}
          </h2>
          <div className="space-y-4">
            <div>
              <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">
                {t.resetPrumoAccountDescription}
              </p>
              <button
                onClick={() => setIsResetAccountModalOpen(true)}
                className="inline-flex items-center px-4 py-2.5 text-sm font-light tracking-tight text-white bg-orange-500 dark:bg-orange-500 border border-orange-500 dark:border-orange-500 rounded-md hover:opacity-80 transition-opacity"
              >
                <RefreshCcw className="h-4 w-4 mr-2" />
                {t.resetPrumoAccount}
              </button>
            </div>
          </div>
        </div>
      );
    case 'deleteAccount':
      return (
        <div className="bg-white dark:bg-gray-900 border border-red-200 dark:border-red-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <Trash2 className="h-5 w-5 mr-2 text-red-500" />
            {t.confirmDelete}
          </h2>
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-medium text-gray-500 dark:text-gray-300 mb-2">
                {t.deleteUserAccount}
              </h3>
              <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">
                {t.deleteUserAccountWarning}
              </p>
              <button
                onClick={() => setIsDeleteModalOpen(true)}
                className="inline-flex items-center px-4 py-2.5 text-sm font-light tracking-tight text-white bg-red-500 dark:bg-red-500 border border-red-500 dark:border-red-500 rounded-md hover:opacity-80 transition-opacity"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                {t.delete}
              </button>
            </div>
          </div>
        </div>
      );
    case 'appInfo':
      return (
        <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <Info className="h-5 w-5 mr-2" />
            {t.appInfo}
          </h2>
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-sm font-light text-gray-500 dark:text-gray-400">
                {t.appVersion}:
              </span>
              <span className="text-sm font-light text-gray-900 dark:text-white">
                v{packageJson.version}
              </span>
            </div>
          </div>
          {liveUpdate && <LiveUpdateAbout controller={liveUpdate} />}
        </div>
      );
    }
  }

  const money = (reais: number): string => formatCurrency(reais, baseCurrency);

  function toggleEntry(id: SettingsEntryId) {
    setOpenEntry((current) => (current === id ? null : id));
    setOpenItem(null);
  }

  const rowCls = "flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2 text-left text-[15px] text-rc-ink";

  function itemDetail(item: SettingsItem): string | null {
    if (item.id === "ceilings" && !incomeBase.isError && !incomeBase.isPending) {
      const amount = incomeBaseAmount(incomeBase.data);
      return amount === null ? hx('settingsIncomeBaseNone') : hx('settingsIncomeBase', { amount: money(amount) });
    }
    return null;
  }

  function renderItem(item: SettingsItem) {
    const detail = itemDetail(item);
    const label = (
      <span className="min-w-0">
        <span className="block">{hx(item.labelKey)}</span>
        {detail && <span className="block text-xs text-rc-ink3">{detail}</span>}
      </span>
    );
    if (item.to) {
      return (
        <Link to={item.to} className={rowCls}>
          {label}
          <ChevronRight className="h-4 w-4 flex-none text-rc-ink3" aria-hidden="true" />
        </Link>
      );
    }
    if (item.action === "import") {
      return (
        <button type="button" onClick={() => setIsImportOpen(true)} className={rowCls}>
          {label}
          <ChevronRight className="h-4 w-4 flex-none text-rc-ink3" aria-hidden="true" />
        </button>
      );
    }
    const open = openItem === item.id;
    return (
      <>
        <button type="button" onClick={() => setOpenItem(open ? null : item.id)} aria-expanded={open} className={rowCls}>
          {label}
          <ChevronDown className={`h-4 w-4 flex-none text-rc-ink3 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        {open && (
          <div className="px-3 pb-3 pt-1" data-testid={`settings-item-${item.id}`}>
            {(item.blocks ?? []).map((block) => (
              <div key={block}>{renderBlock(block)}</div>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8">
      {!isMobile && (
        <PageHeader
          title={
            <span className="flex items-center">
              <Settings className="h-6 w-6 sm:h-8 sm:w-8 mr-2 sm:mr-3" />
              {t.settings}
            </span>
          }
        />
      )}

      <div className="space-y-3 pb-6" data-testid="settings-entries">
        {SETTINGS_ENTRIES.map((entry) => {
          const open = openEntry === entry.id;
          const reason = pendency[entry.id];
          const panelId = `settings-entry-${entry.id}`;
          return (
            <section key={entry.id} className="overflow-hidden rounded-2xl border border-rc-line bg-rc-card" data-open={open}>
              <button
                type="button"
                onClick={() => toggleEntry(entry.id)}
                aria-expanded={open}
                aria-controls={panelId}
                className="flex min-h-[64px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-base font-semibold text-rc-ink">
                    {hx(entry.titleKey)}
                    {reason && (
                      <span role="img" aria-label={hx('settingsPendingDot')} data-testid="entry-dot" className="h-2.5 w-2.5 flex-none rounded-full bg-rc-red" />
                    )}
                  </span>
                  <span className={`block text-sm ${reason ? "font-medium text-rc-red" : "text-rc-ink3"}`}>{entryDescription(entry, reason, hx)}</span>
                </span>
                <ChevronDown className={`h-5 w-5 flex-none text-rc-ink3 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              {open && (
                <ul id={panelId} className="divide-y divide-rc-line border-t border-rc-line">
                  {entry.items.map((item) => (
                    <li key={item.id}>{renderItem(item)}</li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {isImportOpen && <ImportHubDialog open={isImportOpen} onClose={() => setIsImportOpen(false)} householdId={householdId ?? undefined} />}

      {/* Modal de Resetar Conta */}
      <ResetAccountModal
        isOpen={isResetAccountModalOpen}
        onClose={() => setIsResetAccountModalOpen(false)}
        onConfirm={handleResetPrumoAccount}
        isResetting={resetUserAccount.isPending}
      />

      {/* Modal de Deletar Conta */}
      <DeleteUserAccountModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleDeleteUserAccount}
        userEmail={currentUser?.email || user?.email || ""}
        isDeleting={deleteUserAccount.isPending}
      />
    </div>
  );
};

export default SettingsPage;
