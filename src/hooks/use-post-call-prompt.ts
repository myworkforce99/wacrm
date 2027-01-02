'use client';

import { useCallback, useEffect, useState } from 'react';

export interface PendingCallPrompt {
  phone: string;
  contactId?: string | null;
  contactName?: string | null;
  startedAt: number;
}

const STORAGE_KEY = 'smartshift:pending-call';
const MIN_CALL_MS = 5000;
const MAX_CALL_AGE_MS = 30 * 60 * 1000;

function readPendingCall(): PendingCallPrompt | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingCallPrompt>;
    if (!parsed.phone || typeof parsed.startedAt !== 'number') return null;
    return {
      phone: parsed.phone,
      contactId: parsed.contactId ?? null,
      contactName: parsed.contactName ?? null,
      startedAt: parsed.startedAt,
    };
  } catch {
    return null;
  }
}

function clearPendingCall() {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage access errors in private contexts
  }
}

function writePendingCall(entry: PendingCallPrompt) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

/**
 * Tracks outbound `tel:` link clicks across the CRM and surfaces an optional
 * 5-second post-call quick-log sheet when the agent returns to the app after
 * at least 5 seconds.
 */
export function usePostCallPrompt() {
  const [activeCall, setActiveCall] = useState<PendingCallPrompt | null>(null);

  const checkPending = useCallback(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const pending = readPendingCall();
    if (!pending) return;

    const elapsed = Date.now() - pending.startedAt;
    if (elapsed > MAX_CALL_AGE_MS) {
      clearPendingCall();
      return;
    }

    if (elapsed >= MIN_CALL_MS) {
      clearPendingCall();
      setActiveCall(pending);
    }
  }, []);

  useEffect(() => {
    function handleDocumentClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.(
        'a[href^="tel:"]'
      ) as HTMLAnchorElement | null;
      if (!anchor) return;

      const href = anchor.getAttribute('href') ?? '';
      const phone = href.replace(/^tel:/i, '').trim();
      if (!phone) return;

      const holder = target?.closest?.(
        '[data-contact-id]'
      ) as HTMLElement | null;
      const contactId =
        anchor.dataset.contactId ?? holder?.dataset.contactId ?? null;
      const contactName =
        anchor.dataset.contactName ?? holder?.dataset.contactName ?? null;

      writePendingCall({
        phone,
        contactId,
        contactName,
        startedAt: Date.now(),
      });
    }

    document.addEventListener('click', handleDocumentClick, true);
    document.addEventListener('visibilitychange', checkPending);
    window.addEventListener('focus', checkPending);

    return () => {
      document.removeEventListener('click', handleDocumentClick, true);
      document.removeEventListener('visibilitychange', checkPending);
      window.removeEventListener('focus', checkPending);
    };
  }, [checkPending]);

  const dismissCall = useCallback(() => {
    clearPendingCall();
    setActiveCall(null);
  }, []);

  return {
    activeCall,
    dismissCall,
  };
}
