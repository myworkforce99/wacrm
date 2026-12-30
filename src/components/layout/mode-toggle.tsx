'use client';

import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';

import { useTheme } from '@/hooks/use-theme';
import { cn } from '@/lib/utils';

import { useTranslations } from 'next-intl';

const emptySubscribe = () => () => {};

/**
 * Light/dark mode toggle — a single icon button that flips the app
 * between the two modes. Sun shows in light mode (click → go dark),
 * moon shows in dark mode (click → go light); the label always names
 * the destination so screen-reader users hear what the click does.
 *
 * 44×44 touch target on mobile, 36×36 on md+ desktop.
 */
export function ModeToggle({ className }: { className?: string }) {
  const t = useTranslations('ModeToggle');
  const { mode, toggleMode } = useTheme();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const effectiveMode = mounted ? mode : 'light';
  const goingTo = effectiveMode === 'dark' ? 'light' : 'dark';
  const switchLabel = t('switchMode', { mode: goingTo });

  return (
    <button
      type="button"
      onClick={toggleMode}
      aria-label={switchLabel}
      title={switchLabel}
      className={cn(
        'text-muted-foreground hover:bg-muted hover:text-foreground flex h-11 w-11 items-center justify-center rounded-md transition-colors md:h-9 md:w-9',
        className
      )}
    >
      {effectiveMode === 'dark' ? (
        <Moon className="h-5 w-5" />
      ) : (
        <Sun className="h-5 w-5" />
      )}
    </button>
  );
}
