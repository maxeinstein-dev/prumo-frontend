import { useState, useEffect } from 'react';
import { Command } from 'cmdk';
import { useNavigate } from 'react-router-dom';
import { 
  Plus, 
  Target, 
  CreditCard, 
  Wallet,
  FileText,
  BarChart3,
  Calendar,
  Sun,
  Moon,
  Trophy,
  House,
  TrendingUp,
  PiggyBank,
  ClipboardCheck,
  Users,
  Settings,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { analyticsHelpers } from '../utils/analytics';
import { commandDestinations } from '../utils/commandDestinations';
import { SHELL_TABS, MORE_ITEMS } from '../utils/mobileShell';
import { shellTx } from '../utils/shellTexts';

/** The icon of each destination of the menu (the same destinations as the phone's and the desktop's menu). */
const DESTINATION_ICONS: Record<string, typeof FileText> = {
  '/app': House,
  '/app/cash-flow': TrendingUp,
  '/app/credit-cards': CreditCard,
  '/app/transactions': FileText,
  '/app/savings': PiggyBank,
  '/app/spending': BarChart3,
  '/app/month-close': ClipboardCheck,
  '/app/people': Users,
  '/app/settings': Settings,
};

interface CommandMenuProps {
  onNewTransaction: () => void;
  onNewRecurring: () => void;
  onNewBudget: () => void;
  onNewAccount: () => void;
  onNewGoal: () => void;
  onShowMonthlyRecap?: () => void;
  disabled?: boolean;
}

const CommandMenu = ({
  onNewTransaction,
  onNewRecurring,
  onNewBudget,
  onNewAccount,
  onNewGoal,
  onShowMonthlyRecap,
  disabled = false,
}: CommandMenuProps) => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { t } = useI18n();
  const sx = shellTx(t);
  const { theme, toggleTheme } = useTheme();

  // Toggle the menu when Cmd+K (Mac) or Ctrl+K (Windows/Linux) is pressed
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (disabled) return;
      
      // Cmd+K (Mac) ou Ctrl+K (Windows/Linux)
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => {
          const newOpen = !open;
          if (newOpen) {
            analyticsHelpers.logCommandMenuOpened();
          }
          return newOpen;
        });
      }
      // ESC para fechar
      if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
      }
    };

    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, [open, disabled]);

  /** The label of a destination in the language in effect (the list itself comes from utils/commandDestinations). */
  const destinationLabel = (path: string): string => {
    const tab = SHELL_TABS.find((x) => x.path === path);
    if (tab) return sx(tab.labelKey);
    const more = MORE_ITEMS.find((x) => x.path === path);
    return more?.labelKey ? sx(more.labelKey) : '';
  };

  const runCommand = (command: () => void, commandName?: string) => {
    setOpen(false);
    if (commandName) {
      analyticsHelpers.logCommandMenuCommandExecuted(commandName);
    }
    command();
  };

  const handleNewTransaction = () => {
    const currentPath = window.location.pathname;
    if (currentPath !== '/transactions') {
      // Navega para a página de transações
      navigate('/app/transactions');
      // Aguarda a navegação e então chama o handler
      setTimeout(() => {
        onNewTransaction();
      }, 200);
    } else {
      onNewTransaction();
    }
  };

  const handleNewRecurring = () => {
    const currentPath = window.location.pathname;
    if (currentPath !== '/recurring') {
      navigate('/app/recurring');
      setTimeout(() => {
        onNewRecurring();
      }, 200);
    } else {
      onNewRecurring();
    }
  };

  const handleNewBudget = () => {
    const currentPath = window.location.pathname;
    if (currentPath !== '/app/spending') {
      navigate('/app/spending');
      setTimeout(() => {
        onNewBudget();
      }, 200);
    } else {
      onNewBudget();
    }
  };

  const handleNewAccount = () => {
    const currentPath = window.location.pathname;
    if (currentPath !== '/accounts') {
      navigate('/app/accounts');
      setTimeout(() => {
        onNewAccount();
      }, 200);
    } else {
      onNewAccount();
    }
  };

  const handleNewGoal = () => {
    const currentPath = window.location.pathname;
    if (currentPath !== '/goals') {
      navigate('/app/goals');
      setTimeout(() => {
        onNewGoal();
      }, 200);
    } else {
      onNewGoal();
    }
  };

  return (
    <>
      {/* Backdrop com blur */}
      {open && (
        <div 
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[99] transition-opacity"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}
      
      <Command.Dialog 
        open={open} 
        onOpenChange={setOpen}
        className="fixed top-[50%] left-[50%] z-[100] translate-x-[-50%] translate-y-[-50%] w-full max-w-lg"
        label={t.commandMenuPlaceholder}
      >
        <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg">
          <h2 className="sr-only">{t.commandMenuPlaceholder}</h2>
          <p className="sr-only">{t.commandMenuDescription}</p>
          <Command.Input 
            placeholder={t.commandMenuPlaceholder}
            className="w-full px-4 py-3 text-sm border-0 focus:outline-none focus:ring-0 bg-transparent text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400"
          />
          <Command.List className="max-h-[300px] overflow-y-auto p-2">
          <Command.Empty className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
            {t.commandMenuNoResults}
          </Command.Empty>

          <Command.Group heading={t.commandMenuTransactionsGroup} className="px-2 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
            <Command.Item 
              onSelect={() => runCommand(handleNewTransaction)}
              className="flex items-center px-2 py-1.5 rounded cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 aria-selected:bg-primary-50 dark:aria-selected:bg-primary-900/30 aria-selected:text-primary-700 dark:aria-selected:text-primary-400"
            >
              <Plus className="mr-2 h-4 w-4" />
              <span>{t.newTransaction}</span>
            </Command.Item>
            <Command.Item 
              onSelect={() => runCommand(handleNewRecurring)}
              className="flex items-center px-2 py-1.5 rounded cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 aria-selected:bg-primary-50 dark:aria-selected:bg-primary-900/30 aria-selected:text-primary-700 dark:aria-selected:text-primary-400"
            >
              <Calendar className="mr-2 h-4 w-4" />
              <span>{t.newRecurring}</span>
            </Command.Item>
          </Command.Group>

          <Command.Group heading={t.commandMenuManagementGroup} className="px-2 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
            <Command.Item 
              onSelect={() => runCommand(handleNewBudget)}
              className="flex items-center px-2 py-1.5 rounded cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 aria-selected:bg-primary-50 dark:aria-selected:bg-primary-900/30 aria-selected:text-primary-700 dark:aria-selected:text-primary-400"
            >
              <Target className="mr-2 h-4 w-4" />
              <span>{t.newBudget}</span>
            </Command.Item>
            <Command.Item 
              onSelect={() => runCommand(handleNewAccount)}
              className="flex items-center px-2 py-1.5 rounded cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 aria-selected:bg-primary-50 dark:aria-selected:bg-primary-900/30 aria-selected:text-primary-700 dark:aria-selected:text-primary-400"
            >
              <Wallet className="mr-2 h-4 w-4" />
              <span>{t.newAccount}</span>
            </Command.Item>
            <Command.Item 
              onSelect={() => runCommand(handleNewGoal)}
              className="flex items-center px-2 py-1.5 rounded cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 aria-selected:bg-primary-50 dark:aria-selected:bg-primary-900/30 aria-selected:text-primary-700 dark:aria-selected:text-primary-400"
            >
              <Target className="mr-2 h-4 w-4" />
              <span>{t.commandMenuNewSavingsGoal}</span>
            </Command.Item>
          </Command.Group>

          <Command.Group heading={t.commandMenuNavigationGroup} className="px-2 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
            {commandDestinations().map((destination) => {
              const Icon = DESTINATION_ICONS[destination.path] ?? FileText;
              return (
                <Command.Item
                  key={destination.path}
                  onSelect={() => runCommand(() => navigate(destination.path))}
                  className="flex items-center px-2 py-1.5 rounded cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 aria-selected:bg-primary-50 dark:aria-selected:bg-primary-900/30 aria-selected:text-primary-700 dark:aria-selected:text-primary-400"
                >
                  <Icon className="mr-2 h-4 w-4" />
                  <span>{destinationLabel(destination.path)}</span>
                </Command.Item>
              );
            })}
            {onShowMonthlyRecap && (
              <Command.Item 
                onSelect={() => runCommand(onShowMonthlyRecap, 'showMonthlyRecap')}
                className="flex items-center px-2 py-1.5 rounded cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 aria-selected:bg-primary-50 dark:aria-selected:bg-primary-900/30 aria-selected:text-primary-700 dark:aria-selected:text-primary-400"
              >
                <Trophy className="mr-2 h-4 w-4" />
                <span>{t.commandMenuMonthlyRecap || sx('shellMonthlyRecap')}</span>
              </Command.Item>
            )}
          </Command.Group>

          <Command.Group heading={t.commandMenuManagementGroup} className="px-2 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
            <Command.Item 
              onSelect={() => runCommand(toggleTheme)}
              className="flex items-center px-2 py-1.5 rounded cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 aria-selected:bg-primary-50 dark:aria-selected:bg-primary-900/30 aria-selected:text-primary-700 dark:aria-selected:text-primary-400"
            >
              {theme === 'dark' ? (
                <Sun className="mr-2 h-4 w-4" />
              ) : (
                <Moon className="mr-2 h-4 w-4" />
              )}
              <span>{theme === 'dark' ? t.lightMode : t.darkMode}</span>
            </Command.Item>
          </Command.Group>

        </Command.List>
      </div>
    </Command.Dialog>
    </>
  );
};

export default CommandMenu;

