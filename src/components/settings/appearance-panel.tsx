'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check,
  Globe,
  Loader2,
  Moon,
  Palette,
  Sun,
  SunMoon,
} from 'lucide-react';
import { toast } from 'sonner';

import { useTheme } from '@/hooks/use-theme';
import { MODES, THEMES, type Mode, type ThemeId } from '@/lib/themes';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';
import {
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from '@/i18n/locales';
import { SettingsPanelHead } from './settings-panel-head';
import { VisualSetToggle } from '@/components/visuals';

/**
 * Appearance panel — light/dark mode, accent-color picker, and
 * runtime interface language selector.
 */
export function AppearancePanel() {
  const { theme, setTheme, mode, setMode } = useTheme();
  const t = useTranslations('Settings.appearance');
  const currentLocale = useLocale();
  const router = useRouter();
  const [updatingLocale, setUpdatingLocale] = useState<SupportedLocale | null>(
    null
  );

  const handleSelectLocale = async (nextLocale: SupportedLocale) => {
    if (nextLocale === currentLocale || updatingLocale) return;
    setUpdatingLocale(nextLocale);
    try {
      const res = await fetch('/api/account/locale', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locale: nextLocale }),
      });
      if (!res.ok) {
        throw new Error('Failed to update language');
      }
      toast.success(
        t('languageUpdated', { language: LOCALE_LABELS[nextLocale] })
      );
      router.refresh();
    } catch {
      toast.error(t('languageUpdateError'));
    } finally {
      setUpdatingLocale(null);
    }
  };

  return (
    <section className="animate-in fade-in-50 max-w-3xl duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />

      <div className="space-y-4">
        <h3 className="text-foreground flex items-center gap-2 text-sm font-semibold">
          <SunMoon className="text-muted-foreground size-4" />
          {t('mode')}
        </h3>

        <div
          role="radiogroup"
          aria-label={t('colorMode')}
          className="grid max-w-md grid-cols-2 gap-3"
        >
          {MODES.map((m) => (
            <ModeCard
              key={m}
              mode={m}
              isActive={m === mode}
              onPick={() => setMode(m)}
            />
          ))}
        </div>
      </div>

      <div className="mt-8 space-y-4">
        <h3 className="text-foreground flex items-center gap-2 text-sm font-semibold">
          <Globe className="text-muted-foreground size-4" />
          {t('language')}
        </h3>
        <p className="text-muted-foreground text-xs">{t('languageDesc')}</p>

        <div
          role="radiogroup"
          aria-label={t('language')}
          className="grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        >
          {SUPPORTED_LOCALES.map((loc) => {
            const isActive = loc === currentLocale;
            const isBusy = updatingLocale === loc;
            return (
              <button
                key={loc}
                type="button"
                role="radio"
                aria-checked={isActive}
                disabled={updatingLocale !== null}
                onClick={() => handleSelectLocale(loc)}
                className={cn(
                  'bg-card flex items-center justify-between gap-2 rounded-lg border px-3.5 py-3 text-left text-sm font-medium transition-colors',
                  isActive
                    ? 'border-primary/60 ring-primary/40 ring-2'
                    : 'border-border hover:bg-muted/40'
                )}
              >
                <span className="text-foreground truncate">
                  {LOCALE_LABELS[loc]}
                </span>
                {isBusy ? (
                  <Loader2 className="text-primary size-3.5 shrink-0 animate-spin" />
                ) : isActive ? (
                  <Check className="text-primary size-3.5 shrink-0" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-8 space-y-4">
        <h3 className="text-foreground flex items-center gap-2 text-sm font-semibold">
          <Palette className="text-muted-foreground size-4" />
          {t('accentColor')}
        </h3>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {THEMES.map((tObj) => (
            <ThemeCard
              key={tObj.id}
              id={tObj.id}
              name={tObj.name}
              tagline={tObj.tagline}
              swatch={tObj.swatch}
              isActive={tObj.id === theme}
              onPick={() => setTheme(tObj.id)}
            />
          ))}
        </div>
      </div>

      <AppearanceVisualSetSection />
    </section>
  );
}

function ModeCard({
  mode,
  isActive,
  onPick,
}: {
  mode: Mode;
  isActive: boolean;
  onPick: () => void;
}) {
  const t = useTranslations('Settings.appearance');
  const isLight = mode === 'light';
  const Icon = isLight ? Sun : Moon;
  return (
    <button
      type="button"
      role="radio"
      onClick={onPick}
      aria-checked={isActive}
      aria-label={t('useMode', { mode })}
      className={cn(
        'bg-card flex items-center gap-3 rounded-lg border p-4 text-left transition-colors',
        isActive
          ? 'border-primary/60 ring-primary/40 ring-2'
          : 'border-border hover:border-border hover:bg-muted/40'
      )}
    >
      <span
        aria-hidden
        className="bg-muted text-foreground flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="text-foreground flex-1 text-sm font-semibold capitalize">
        {mode}
      </span>
      {isActive && (
        <span className="bg-primary/15 text-primary inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium">
          <Check className="h-3 w-3" />
          {t('active')}
        </span>
      )}
    </button>
  );
}

function ThemeCard({
  id,
  name,
  tagline,
  swatch,
  isActive,
  onPick,
}: {
  id: ThemeId;
  name: string;
  tagline: string;
  swatch: string;
  isActive: boolean;
  onPick: () => void;
}) {
  const t = useTranslations('Settings.appearance');
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={isActive}
      aria-label={t('useTheme', { name })}
      className={cn(
        'bg-card flex flex-col gap-3 rounded-lg border p-4 text-left transition-colors',
        isActive
          ? 'border-primary/60 ring-primary/40 ring-2'
          : 'border-border hover:border-border hover:bg-muted/40'
      )}
    >
      <div className="flex items-center justify-between">
        <span
          aria-hidden
          className="h-8 w-8 shrink-0 rounded-full"
          style={{
            background: swatch,
            boxShadow: 'inset 0 0 0 1px oklch(1 0 0 / 0.15)',
          }}
        />
        {isActive && (
          <span className="bg-primary/15 text-primary inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium">
            <Check className="h-3 w-3" />
            {t('active')}
          </span>
        )}
      </div>
      <div>
        <div className="text-foreground text-sm font-semibold">{name}</div>
        <div className="text-muted-foreground mt-1 text-xs leading-relaxed">
          {tagline}
        </div>
      </div>
      <div className="mt-1 flex h-2 overflow-hidden rounded-full" aria-hidden>
        <span className="flex-1" style={{ background: swatch }} />
        <span className="bg-muted-foreground/60 w-3" />
        <span className="bg-muted w-3" />
        <span className="bg-card w-3" />
      </div>
      <span className="sr-only">Theme id: {id}</span>
    </button>
  );
}

function AppearanceVisualSetSection() {
  const tv = useTranslations('Visuals.switcher');
  return (
    <div className="mt-8 space-y-3">
      <h3 className="text-foreground text-sm font-semibold">{tv('title')}</h3>
      <p className="text-muted-foreground text-xs">{tv('description')}</p>
      <VisualSetToggle />
    </div>
  );
}
