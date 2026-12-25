'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('Errors');

  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <div className="border-border bg-card w-full max-w-md rounded-2xl border p-6 text-center shadow-sm">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-red-500/10 text-red-600 dark:text-red-400">
          <AlertTriangle className="size-6" />
        </div>
        <h2 className="text-foreground text-lg font-semibold">
          {t('boundaryTitle')}
        </h2>
        <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
          {t('boundaryDesc')}
        </p>
        {error.digest && (
          <p className="text-muted-foreground mt-3 font-mono text-[11px]">
            {t('errorCode', { digest: error.digest })}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button onClick={reset} size="sm" className="gap-1.5">
            <RotateCcw className="size-3.5" />
            {t('tryAgain')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href="/dashboard" />}
            className="gap-1.5"
          >
            <Home className="size-3.5" />
            {t('backToDashboard')}
          </Button>
        </div>
      </div>
    </div>
  );
}
