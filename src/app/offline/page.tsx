'use client';

import { useTranslations } from 'next-intl';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorIllustration } from '@/components/visuals';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export default function OfflinePage() {
  const t = useTranslations('OfflinePage');

  const handleReconnect = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  return (
    <div className="bg-background flex min-h-screen items-center justify-center px-4">
      <Card className="border-border bg-card w-full max-w-md text-center">
        <CardHeader className="items-center pb-2">
          <ErrorIllustration variant="offline" className="mb-2 h-24 md:h-28" />
          <CardTitle className="text-foreground text-xl">
            <h1>{t('title')}</h1>
          </CardTitle>
          <CardDescription className="text-muted-foreground mt-1 text-sm">
            {t('desc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <Button
            onClick={handleReconnect}
            className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-[44px] w-full items-center justify-center gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            {t('tryReconnecting')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
