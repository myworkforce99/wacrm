'use client';

import { useEffect, useState } from 'react';

const NETWORK_ERROR_PATTERNS = [
  'failed to fetch',
  'fetch failed',
  'networkerror',
  'load failed',
  'eai_again',
  'enotfound',
  'etimedout',
  'econnrefused',
  'err_internet_disconnected',
  'err_name_not_resolved',
  'network request failed',
] as const;

/**
 * Detect transient network / DNS / offline fetch error strings so UI
 * banners and auth retries treat offline outages calmly instead of
 * surfacing raw hostnames or triggering dev error overlays.
 */
export function isNetworkErrorMessage(
  message: string | null | undefined
): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return NETWORK_ERROR_PATTERNS.some((pattern) => lower.includes(pattern));
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (typeof err === 'string') return isNetworkErrorMessage(err);
  if (err && typeof err === 'object') {
    const record = err as { message?: unknown; details?: unknown };
    return (
      (typeof record.message === 'string' &&
        isNetworkErrorMessage(record.message)) ||
      (typeof record.details === 'string' &&
        isNetworkErrorMessage(record.details))
    );
  }
  return false;
}

/**
 * SSR-safe browser connectivity state. Initializes to `true` so server
 * and initial client renders match, then syncs with `navigator.onLine`
 * and `online` / `offline` events.
 */
export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const sync = () => {
      if (typeof navigator !== 'undefined') {
        setIsOnline(navigator.onLine);
      }
    };

    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  return isOnline;
}
