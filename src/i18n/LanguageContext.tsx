import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { translations, type Lang } from './translations';
import { extractErrorCode } from '../lib/format';

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  t: (typeof translations)['en'] | (typeof translations)['id'];
  translateError: (err: unknown) => string;
}

const STORAGE_KEY = 'cutside_booking_lang';

function getInitialLang(): Lang {
  if (typeof window === 'undefined') return 'id';
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'en' || stored === 'id') return stored;
  return navigator.language.toLowerCase().startsWith('en') ? 'en' : 'id';
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getInitialLang);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'id' ? 'en' : 'id');
  }, [lang, setLang]);

  const t = translations[lang];

  const translateError = useCallback(
    (err: unknown): string => {
      const code = extractErrorCode(err);
      const dict = translations[lang].errors;
      if (code in dict) return dict[code];
      return code || dict.UNKNOWN_ERROR;
    },
    [lang],
  );

  const value = useMemo(
    () => ({ lang, setLang, toggleLang, t, translateError }),
    [lang, setLang, toggleLang, t, translateError],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
