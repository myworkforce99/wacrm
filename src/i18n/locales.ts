export const SUPPORTED_LOCALES = ['en', 'es', 'ko', 'pt', 'hi'] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_COOKIE_NAME = 'NEXT_LOCALE';

export const LOCALE_LABELS: Record<SupportedLocale, string> = {
  en: 'English',
  es: 'Español',
  ko: '한국어',
  pt: 'Português',
  hi: 'हिन्दी',
};

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return (
    typeof value === 'string' &&
    (SUPPORTED_LOCALES as readonly string[]).includes(value)
  );
}

export function resolveLocale(value: unknown): SupportedLocale {
  if (isSupportedLocale(value)) return value;
  const envFallback = process.env.NEXT_PUBLIC_APP_LOCALE;
  if (isSupportedLocale(envFallback)) return envFallback;
  return 'en';
}
