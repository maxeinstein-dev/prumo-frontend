import { useCurrency } from "../context/CurrencyContext";
import { useI18n, Locale } from "../context/I18nContext";
import { useTheme } from "../context/ThemeContext";
import { useToastContext } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { useReferral } from "../hooks/useReferral";
import { usePWAInstall } from "../hooks/usePWAInstall";
import {
  CurrencyCode,
  CURRENCY_LIST,
  CURRENCIES,
} from "../context/CurrencyContext";
import {
  Settings,
  DollarSign,
  Languages,
  Info,
  User,
  Lock,
  Moon,
  Sun,
  UserPlus,
  Copy,
  Check,
  Globe,
  RefreshCcw,
  Download,
  Smartphone,
  Monitor,
  Trash2,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { useState, useEffect, useMemo, useCallback, type ReactNode } from "react";
import { Link } from "react-router-dom";
import packageJson from "../../package.json";
import { PageHeader } from "../components/PageHeader";
import SelectCombobox from "../components/SelectCombobox";
import {
  COUNTRIES,
  LANGUAGES,
  COUNTRY_CURRENCY_MAP,
} from "../utils/onboardingData";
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
import CaptureDevicesCard from "../components/capture/CaptureDevicesCard";
import OpenFinanceCard from "../components/openFinance/OpenFinanceCard";
import { isNativeApp } from "../native/captureReader";
import { canWritePeople } from "../utils/people";
import ImportHubDialog from "../components/ImportHubDialog";
import { InvitesModal } from "../components/InvitesModal";
import { InvitesNotification } from "../components/InvitesNotification";
import { usePendingInvites } from "../hooks/api/useHouseholds";
import { useOpenFinanceLinks } from "../hooks/api/useOpenFinance";
import { useIncomeBase } from "../hooks/api/useBudgets";
import { useIsMobileShell } from "../hooks/useIsMobileShell";
import { useReaderStatus } from "../hooks/useReaderStatus";
import { formatCurrency } from "../utils/format";
import { incomeBaseAmount } from "../utils/spendingScreen";
import { monthKeyOf } from "../utils/mobileShell";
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

const SettingsPage = () => {
  const { baseCurrency, setBaseCurrency, getCurrencyInfo } = useCurrency();
  const { locale, setLocale, t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const { success, error: showError } = useToastContext();
  const { currentUser } = useAuth();
  const { referralCount, getInviteLink } = useReferral();
  const { install, isInstalled, canInstall } = usePWAInstall();
  const [linkCopied, setLinkCopied] = useState(false);
  const { data: user } = useUser();
  const updatePreferences = useUpdateUserPreferences();
  const deleteUserAccount = useDeleteUserAccount();
  const resetUserAccount = useResetUserAccount();
  const [selectedCountry, setSelectedCountry] = useState<string>("");
  const [displayName, setDisplayName] = useState<string>("");
  const [isSavingName, setIsSavingName] = useState(false);
  const [isRestartingOnboarding, setIsRestartingOnboarding] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isResetAccountModalOpen, setIsResetAccountModalOpen] = useState(false);
  const currencyInfo = getCurrencyInfo();
  const { householdId, household } = useDefaultHousehold();
  const isMobile = useIsMobileShell();
  const [openEntry, setOpenEntry] = useState<SettingsEntryId | null>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isInvitesOpen, setIsInvitesOpen] = useState(false);
  const [selectedInviteId, setSelectedInviteId] = useState<string | null>(null);
  const pendingInvites = usePendingInvites();
  const waitingInvites = pendingInvites.data?.filter((invite) => invite.status === "PENDING").length ?? 0;
  const openFinanceLinks = useOpenFinanceLinks(householdId ?? undefined);
  const readerStatus = useReaderStatus();
  // "Tetos por categoria" shows the income base of the month once its entry is open (one cheap request).
  const incomeBase = useIncomeBase({
    householdId: openEntry === "recurring" ? householdId ?? undefined : undefined,
    month: monthKeyOf(new Date()),
  });
  const pendency = settingsPendency({
    invites: waitingInvites,
    openFinanceProblems: openFinanceProblems(openFinanceLinks.data ?? []),
    readerStatus,
  });

  // Memoizar opções para performance
  const countryOptions = useMemo(
    () => COUNTRIES.map((c) => ({ value: c.code, label: c.name })),
    []
  );

  const languageOptions = useMemo(
    () =>
      LANGUAGES.map((lang) => ({
        value: lang.code,
        label: `${lang.name} (${lang.nativeName})`,
      })),
    []
  );

  const currencyOptions = useMemo(
    () =>
      CURRENCY_LIST.map((currency) => ({
        value: currency.code,
        label: `${currency.symbol} - ${currency.name} (${currency.code})`,
      })),
    []
  );

  // Carregar país e nome do usuário
  useEffect(() => {
    if (user) {
      if (user.country) {
        setSelectedCountry(user.country);
      }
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
      success(t.accountUpdated || "Perfil atualizado com sucesso");
      const { analyticsHelpers } = await import('../utils/analytics');
      analyticsHelpers.logDisplayNameUpdated();
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Erro ao atualizar perfil";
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
  ]);

  const handleBaseCurrencyChange = useCallback(
    async (currency: string) => {
      const code = currency as CurrencyCode;
      setBaseCurrency(code);
      const newCurrencyInfo = CURRENCIES[code] || CURRENCIES["BRL"];
      success(`${t.currencyChanged}: ${newCurrencyInfo.name}`);
      const { analyticsHelpers } = await import('../utils/analytics');
      analyticsHelpers.logCurrencyChanged(code);
    },
    [setBaseCurrency, success, t.currencyChanged]
  );

  const handleLocaleChange = useCallback(
    async (newLocale: string) => {
      const code = newLocale as Locale;
      setLocale(code);
      success(t.languageChanged);
      const { analyticsHelpers } = await import('../utils/analytics');
      analyticsHelpers.logLanguageChanged(code);
    },
    [setLocale, success, t.languageChanged]
  );

  const handleCountryChange = useCallback(
    async (countryCode: string) => {
      if (!currentUser) return;

      setSelectedCountry(countryCode);

      try {
        const updateData: { country: string; baseCurrency?: CurrencyCode } = {
          country: countryCode,
        };

        const suggestedCurrency = COUNTRY_CURRENCY_MAP[countryCode];
        if (suggestedCurrency) {
          updateData.baseCurrency = suggestedCurrency;
          setBaseCurrency(suggestedCurrency);
        }

        await updatePreferences.mutateAsync(updateData);
        success(t.update);
        const { analyticsHelpers } = await import('../utils/analytics');
        analyticsHelpers.logCountryChanged(countryCode);
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Erro ao atualizar país";
        showError(message);
      }
    },
    [
      currentUser,
      setBaseCurrency,
      updatePreferences,
      showError,
      success,
      t.update,
    ]
  );

  const handleRestartOnboarding = useCallback(async () => {
    if (!currentUser) return;

    setIsRestartingOnboarding(true);
    try {
      await updatePreferences.mutateAsync({
        onboardingCompleted: false,
        onboardingRestartedAt: new Date().toISOString(),
      });

      success(t.onboardingRestarted);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Erro ao reiniciar onboarding";
      showError(message);
    } finally {
      setIsRestartingOnboarding(false);
    }
  }, [
    currentUser,
    updatePreferences,
    success,
    t.onboardingRestarted,
    showError,
  ]);

  const handleCopyInviteLink = useCallback(() => {
    const inviteLink = getInviteLink();
    if (inviteLink) {
      navigator.clipboard.writeText(inviteLink);
      setLinkCopied(true);
      success(t.inviteLinkCopied);
      setTimeout(() => setLinkCopied(false), 2000);
    }
  }, [getInviteLink, success, t.inviteLinkCopied]);

  const handleDeleteUserAccount = useCallback(
    async (email: string) => {
      if (!currentUser || !currentUser.email) {
        showError("Usuário não está autenticado");
        return;
      }

      // Verificar se o email digitado corresponde ao email do usuário
      if (email.toLowerCase() !== currentUser.email.toLowerCase()) {
        showError(
          t.emailDoesNotMatch ||
          "O e-mail digitado não corresponde ao seu e-mail."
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
              "Por favor, faça logout e login novamente antes de deletar sua conta. Isso é necessário por segurança do Firebase."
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
          localStorage.clear();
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
            "Por favor, faça login novamente antes de deletar sua conta"
          );
        } else if (error.code === "auth/user-mismatch") {
          showError(
            "Erro de autenticação. Por favor, faça logout e login novamente."
          );
        } else if (
          error.code === "auth/popup-closed-by-user" ||
          error.code === "auth/cancelled-popup-request"
        ) {
          // Usuário cancelou o popup do Google
          showError(t.cancel || "Operação cancelada");
        } else {
          const message =
            error?.message || "Erro ao deletar conta. Tente novamente.";
          showError(message);
        }
      }
    },
    [currentUser, deleteUserAccount, showError, t.cancel, t.emailDoesNotMatch, t.requiresRecentLogin]
  );

  const handleResetPrumoAccount = useCallback(
    async () => {
      if (!currentUser) {
        showError("Usuário não está autenticado");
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
          localStorage.clear();
          sessionStorage.clear();
        } catch (error) {
          // Error clearing storage
        }

        // Reload page to trigger onboarding
        window.location.reload();
      } catch (error: any) {
        const message =
          error?.message || "Erro ao resetar conta. Tente novamente.";
        showError(message);
      }
    },
    [currentUser, resetUserAccount, showError]
  );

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
            {/* Avatar */}
            <div>
              <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                {t.avatar}
              </label>
              <div className="flex items-center gap-4">
                <div className="flex-shrink-0">
                  <div className="h-16 w-16 rounded-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 flex items-center justify-center">
                    <User className="h-8 w-8 text-gray-400 dark:text-gray-500" />
                  </div>
                </div>
                <div className="flex-1">
                  <div className="relative">
                    <input
                      type="text"
                      value=""
                      disabled
                      className="block w-full px-3 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400 cursor-not-allowed pr-10 font-light"
                      placeholder={t.avatar}
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                      <Lock className="h-4 w-4 text-gray-400 dark:text-gray-500" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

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

            {/* Aviso de Privacidade */}
            <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
              <div className="border border-blue-200 dark:border-blue-800 p-4 rounded-lg">
                <div className="flex items-start">
                  <div className="flex-shrink-0">
                    <Info className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5" />
                  </div>
                  <div className="ml-3">
                    <h3 className="text-sm font-medium text-blue-600 dark:text-blue-400 mb-1">
                      {t.privacyNotice}
                    </h3>
                    <p className="text-sm font-light text-blue-600 dark:text-blue-400">
                      {t.privacyNoticeDescription}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    case 'install':
      if (isNativeApp()) return null; // browser only: in the Android app "install from the browser" does not apply
      return (
        <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <Download className="h-5 w-5 mr-2" />
            {t.installApp || "Instalar App"}
          </h2>
          <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">
            {t.pwaInfoDescription ||
              "Instale o Prumo na tela inicial do seu celular ou computador para acesso rápido e melhor experiência!"}
          </p>

          {isInstalled ? (
            <div className="border border-green-200 dark:border-green-800 rounded-lg p-4">
              <div className="flex items-center">
                <Check className="h-5 w-5 text-green-500 dark:text-green-400 mr-2" />
                <p className="text-sm font-light text-green-600 dark:text-green-400">
                  {t.pwaInstalled || "App instalado com sucesso!"}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {canInstall ? (
                <button
                  onClick={async () => {
                    const installed = await install();
                    if (installed) {
                      success(t.installApp || "App instalado com sucesso!");
                    }
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-lg hover:opacity-80 transition-opacity flex items-center justify-center gap-2"
                >
                  <Download className="h-5 w-5" />
                  {t.installNow || "Instalar Agora"}
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start space-x-3 p-3 border border-gray-100 dark:border-gray-800 rounded-lg">
                    <Smartphone className="h-5 w-5 text-primary-600 dark:text-primary-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <h3 className="font-medium text-gray-900 dark:text-white text-sm mb-1">
                        {t.pwaInfoMobileTitle || "No celular"}
                      </h3>
                      <p className="text-xs font-light text-gray-500 dark:text-gray-400">
                        {t.pwaInfoMobileDescription ||
                          'Toque no menu do navegador e selecione "Adicionar à tela inicial"'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-3 p-3 border border-gray-100 dark:border-gray-800 rounded-lg">
                    <Monitor className="h-5 w-5 text-primary-600 dark:text-primary-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <h3 className="font-medium text-gray-900 dark:text-white text-sm mb-1">
                        {t.pwaInfoDesktopTitle || "No computador"}
                      </h3>
                      <p className="text-xs font-light text-gray-500 dark:text-gray-400">
                        {t.pwaInfoDesktopDescription ||
                          "Clique no ícone de instalação na barra de endereços ou no menu do navegador"}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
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
          </h2>
          <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">
            {t.themeDescription}
          </p>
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
    case 'spendingGroups':
      return (
        <SpendingGroupsManager householdId={householdId ?? undefined} canEdit={canWritePeople(household)} />
      );
    case 'baseCurrency':
      return (
        <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <DollarSign className="h-5 w-5 mr-2" />
            {t.baseCurrency}
          </h2>
          <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">
            {t.baseCurrencyDescription}
          </p>
          <SelectCombobox
            value={baseCurrency}
            onValueChange={handleBaseCurrencyChange}
            options={currencyOptions}
            placeholder={t.selectCurrency}
            searchable={true}
          />
          <p className="mt-2 text-xs font-light text-gray-400 dark:text-gray-500">
            {t.baseCurrency}:{" "}
            <span className="font-light text-gray-900 dark:text-white">
              {currencyInfo.symbol} {currencyInfo.name}
            </span>
          </p>
        </div>
      );
    case 'language':
      return (
        <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <Languages className="h-5 w-5 mr-2" />
            {t.language}
          </h2>
          <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">
            {t.languageDescription}
          </p>
          <SelectCombobox
            value={locale}
            onValueChange={handleLocaleChange}
            options={languageOptions}
            placeholder={t.selectLanguage}
            searchable={true}
          />
          <p className="mt-2 text-xs font-light text-gray-400 dark:text-gray-500">
            {t.language}:{" "}
            <span className="font-light text-gray-900 dark:text-white">
              {LANGUAGES.find((l) => l.code === locale)?.name || "Português"}
            </span>
          </p>
        </div>
      );
    case 'country':
      return (
        <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <Globe className="h-5 w-5 mr-2" />
            {t.country}
          </h2>
          <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">
            {t.onboardingStep3Description}
          </p>
          <SelectCombobox
            value={selectedCountry}
            onValueChange={handleCountryChange}
            options={countryOptions}
            placeholder={t.selectCountry}
            searchable={true}
          />
          <p className="mt-2 text-xs font-light text-gray-400 dark:text-gray-500">
            {t.country}:{" "}
            <span className="font-light text-gray-900 dark:text-white">
              {COUNTRIES.find((c) => c.code === selectedCountry)?.name || "-"}
            </span>
          </p>
        </div>
      );
    case 'restartOnboarding':
      return (
        <div className="bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <RefreshCcw className="h-5 w-5 mr-2 text-amber-500" />
            {t.restartOnboarding}
          </h2>
          <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">
            {t.restartOnboardingDescription}
          </p>
          <button
            onClick={handleRestartOnboarding}
            disabled={isRestartingOnboarding}
            className="inline-flex items-center px-4 py-2.5 text-sm font-light tracking-tight text-white bg-amber-500 dark:bg-amber-500 border border-amber-500 dark:border-amber-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isRestartingOnboarding ? (
              <Check className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <RefreshCcw className="h-4 w-4 mr-2" />
            )}
            {t.restartOnboardingButton}
          </button>
        </div>
      );
    case 'referrals':
      return (
        <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4 sm:p-6 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-light tracking-tight text-gray-900 dark:text-white mb-4 flex items-center">
            <UserPlus className="h-5 w-5 mr-2" />
            {t.referralCount}
          </h2>
          <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">
            {t.referralCountDescription}
          </p>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                {t.yourInviteLink}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={getInviteLink()}
                  readOnly
                  className="flex-1 block w-full px-3 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 text-sm font-light tracking-tight"
                />
                <button
                  onClick={handleCopyInviteLink}
                  className="inline-flex items-center px-3 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 hover:opacity-70 transition-opacity"
                  aria-label={t.copyInviteLink}
                >
                  {linkCopied ? (
                    <>
                      <Check className="h-4 w-4 mr-2" />
                      {t.inviteLinkCopied}
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 mr-2" />
                      {t.copyInviteLink}
                    </>
                  )}
                </button>
              </div>
            </div>
            <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-300">
                    {t.referralCount}
                  </p>
                  <p className="text-xs font-light text-gray-400 dark:text-gray-500 mt-1">
                    {referralCount === 0
                      ? t.noReferralsYet
                      : `${referralCount} ${referralCount === 1 ? t.person : t.people
                      }`}
                  </p>
                </div>
                <div className="text-3xl font-light tracking-tight text-primary-600 dark:text-primary-400">
                  {referralCount}
                </div>
              </div>
            </div>
          </div>
        </div>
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
      return amount === null ? "sem renda-base neste mês" : `renda-base ${money(amount)}`;
    }
    return null;
  }

  function renderItem(item: SettingsItem) {
    const detail = itemDetail(item);
    const label = (
      <span className="min-w-0">
        <span className="block">{item.label}</span>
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
            {item.action === "invites" && (
              <div className="mb-4 rounded-lg border border-gray-100 p-4 dark:border-gray-800">
                <p className="text-sm font-medium text-gray-500 dark:text-gray-300">
                  {waitingInvites > 0 ? pendency.appearance : "Nenhum convite esperando"}
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsInvitesOpen(true)}
                    className="min-h-[44px] rounded-md border border-gray-200 px-4 text-sm font-light text-gray-900 dark:border-gray-800 dark:text-white"
                  >
                    Ver convites
                  </button>
                  <div className="flex items-center gap-2 text-xs text-rc-ink3">
                    <span>Avisos</span>
                    <InvitesNotification onInviteClick={(inviteId) => setSelectedInviteId(inviteId)} />
                  </div>
                </div>
              </div>
            )}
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
          description={t.preferences}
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
                    {entry.title}
                    {reason && (
                      <span role="img" aria-label="tem pendência" data-testid="entry-dot" className="h-2.5 w-2.5 flex-none rounded-full bg-rc-red" />
                    )}
                  </span>
                  <span className={`block text-sm ${reason ? "font-medium text-rc-red" : "text-rc-ink3"}`}>{entryDescription(entry, reason)}</span>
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

      <InvitesModal
        isOpen={isInvitesOpen || !!selectedInviteId}
        onClose={() => {
          setIsInvitesOpen(false);
          setSelectedInviteId(null);
        }}
        selectedInviteId={selectedInviteId}
      />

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
