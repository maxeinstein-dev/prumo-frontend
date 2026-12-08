import { isDemoActive } from './boot';
import { leaveDemo } from './demoMode';

/** The strip on top of every screen of the demo: invented data, nothing is saved, and the way out. */
export function DemoNotice() {
  if (!isDemoActive()) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 border-b border-rc-line bg-blue-50 px-4 py-1.5 text-xs text-blue-900 dark:bg-blue-950/40 dark:text-blue-200"
    >
      <span>Demonstração com dados fictícios. Nada é salvo.</span>
      <button
        type="button"
        onClick={() => leaveDemo(window)}
        className="min-h-[32px] shrink-0 rounded-md px-2 font-medium underline underline-offset-2 hover:no-underline"
      >
        Sair da demonstração
      </button>
    </div>
  );
}
