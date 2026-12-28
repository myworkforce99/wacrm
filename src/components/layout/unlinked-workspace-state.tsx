'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { LogOut, ShieldCheck } from 'lucide-react';
import { SpotIllustration } from '@/components/visuals';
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
          <SpotIllustration
            variant="workspace-unlinked"
            className="mb-2 h-12 w-12 md:h-14 md:w-14"
          />
          <CardTitle className="text-foreground text-xl">
            {t('title')}
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {isSuperAdmin ? t('descriptionSuperAdmin') : t('description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {isSuperAdmin ? (
            <Button
              nativeButton={false}
              render={<Link href="/super-admin" />}
              className="w-full gap-2"
            >
              <ShieldCheck className="h-4 w-4" />
              {t('openSuperAdmin')}
            </Button>
          ) : null}
          {showDashboardLink ? (
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href="/dashboard" />}
              className="w-full"
            >
              {t('backToDashboard')}
            </Button>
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
