'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, TriangleAlert, WifiOff } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import {
  isNetworkErrorMessage,
  useOnlineStatus,
} from '@/hooks/use-online-status';
import { Button } from '@/components/ui/button';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';

/**
 * Tells the user when their account context didn't resolve or when the
 * browser has lost network connectivity.
 *
 * Without it the app looks completely normal and simply refuses to
 * save anything: RLS denies every write whose `is_account_member`
 * check has no account to test, and `useCan` returns false for every
 * capability when the role is null, so buttons sit disabled with no
 * explanation. Issue #471 was reported as "nothing saves, nothing
 * changes, all blocked" — which was accurate, and invisible.
 *
 * Renders nothing on the happy path while online.
 */
export function AccountAccessAlert() {
  const { accountStatus, accountStatusDetail, refreshProfile } = useAuth();
  const isOnline = useOnlineStatus();
  const t = useTranslations('AccountAccess');
  const [retrying, setRetrying] = useState(false);

  const isOfflineOutage =
    !isOnline ||
    (accountStatus === 'error' && isNetworkErrorMessage(accountStatusDetail));

  if (
    !isOfflineOutage &&
    (accountStatus === 'loading' || accountStatus === 'ready')
  ) {
    return null;
  }

  const retry = async () => {
    setRetrying(true);
    try {
      await refreshProfile();
    } finally {
      setRetrying(false);
    }
  };

  if (isOfflineOutage) {
    return (
      <Alert className="mb-4 border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 [&>svg]:text-amber-600 dark:[&>svg]:text-amber-400">
        <WifiOff />
        <AlertTitle>{t('offlineTitle')}</AlertTitle>
        <AlertDescription className="text-amber-700 dark:text-amber-300">
          {t('offlineBody')}
        </AlertDescription>
        <AlertAction>
          <Button
            size="sm"
            variant="outline"
            onClick={retry}
            disabled={retrying}
          >
            {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {t('retry')}
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  return (
    <Alert variant="destructive" className="mb-4">
      <TriangleAlert />
      <AlertTitle>
        {accountStatus === 'unlinked' ? t('unlinkedTitle') : t('errorTitle')}
      </AlertTitle>
      <AlertDescription>
        {accountStatus === 'unlinked' ? t('unlinkedBody') : t('errorBody')}
        {accountStatusDetail ? (
          // The raw reason, so a self-hoster reading a bug report has
          // something to act on instead of just "it's broken".
          <span className="mt-1 block font-mono text-xs opacity-70">
            {accountStatusDetail}
          </span>
        ) : null}
      </AlertDescription>
      <AlertAction>
        <Button size="sm" variant="outline" onClick={retry} disabled={retrying}>
          {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {t('retry')}
        </Button>
      </AlertAction>
    </Alert>
  );
}
