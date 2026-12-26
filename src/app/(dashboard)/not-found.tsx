'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { FileQuestion, Home, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function DashboardNotFound() {
  const t = useTranslations('Errors');

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <div className="border-border bg-card w-full max-w-md rounded-2xl border p-6 text-center shadow-sm">
        <div className="bg-muted text-muted-foreground mx-auto mb-4 flex size-12 items-center justify-center rounded-full">
          <FileQuestion className="size-6" />
        </div>
        <h2 className="text-foreground text-lg font-semibold">
          {t('notFoundTitle')}
        </h2>
        <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
          {t('notFoundDesc')}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            size="sm"
            nativeButton={false}
            render={<Link href="/dashboard" />}
            className="gap-1.5"
          >
            <Home className="size-3.5" />
            {t('backToDashboard')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href="/contacts" />}
            className="gap-1.5"
          >
            <Users className="size-3.5" />
            Leads
          </Button>
        </div>
      </div>
    </div>
  );
}
