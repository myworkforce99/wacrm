'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AlertTriangle, LogOut, ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export function UnlinkedWorkspaceState({
  isSuperAdmin = false,
  showDashboardLink = true,
}: {
  isSuperAdmin?: boolean;
  showDashboardLink?: boolean;
}) {
  const t = useTranslations('UnlinkedWorkspace');
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.push('/login');
      router.refresh();
    }
  };

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <Card className="border-border bg-card w-full max-w-md">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <CardTitle className="text-foreground text-xl">
            {t('title')}
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {isSuperAdmin ? t('descriptionSuperAdmin') : t('description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {isSuperAdmin ? (
            <Link href="/super-admin" className="w-full">
              <Button className="w-full gap-2">
                <ShieldCheck className="h-4 w-4" />
                {t('openSuperAdmin')}
              </Button>
            </Link>
          ) : null}
          {showDashboardLink ? (
            <Link href="/dashboard" className="w-full">
              <Button variant="outline" className="w-full">
                {t('backToDashboard')}
              </Button>
            </Link>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            onClick={handleSignOut}
            disabled={signingOut}
            className="text-muted-foreground hover:text-foreground w-full gap-2"
          >
            <LogOut className="h-4 w-4" />
            {signingOut ? t('signingOut') : t('signOut')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
