import { createContext, useContext } from 'react';
import type { Locale, Translations } from './I18nContext';

/**
 * The language context and its hook, without the provider. The provider (I18nContext.tsx) reads the account and the
 * API to keep the language on the account; the *Texts.ts files only need the hook, and importing the provider from
 * them pulled the API (and import.meta.env) into every pure utility that uses a text.
 */
export interface I18nContextType {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translations;
}

export const I18nContext = createContext<I18nContextType | undefined>(undefined);

export const useI18n = (): I18nContextType => {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return context;
};
