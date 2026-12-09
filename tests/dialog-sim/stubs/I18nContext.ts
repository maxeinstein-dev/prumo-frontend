import { createContext } from 'react';
// The People page only reads `t.peoplePage` (with a Portuguese fallback) and PageHeader `t.moreOptions`.
// A scenario may put the real translations of a locale in `globalThis.__translations`.
export const useI18n = () => ({ t: ((globalThis as any).__translations ?? {}) as Record<string, string>, locale: 'pt-BR' });
// DialogShell (people/ui.tsx) reads the context directly, so it also works without a provider.
export const I18nContext = createContext<{ t: Record<string, string>; locale: string }>({
  get t() {
    return ((globalThis as any).__translations ?? {}) as Record<string, string>;
  },
  locale: 'pt-BR',
});
