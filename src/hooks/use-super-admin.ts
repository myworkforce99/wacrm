'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';

// Module-level cache keyed by user ID so Header, MobileHeader, and Sidebar
// share one /api/auth/super-admin lookup per signed-in user.
let cachedUserId: string | null = null;
let cachedResult = false;
let inflightUserId: string | null = null;
let inflightPromise: Promise<boolean> | null = null;

async function resolveSuperAdminStatus(userId: string): Promise<boolean> {
  if (cachedUserId === userId) {
    return cachedResult;
  }
  if (inflightPromise && inflightUserId === userId) {
    return inflightPromise;
  }

  inflightUserId = userId;
  inflightPromise = fetch('/api/auth/super-admin')
    .then((res) => (res.ok ? res.json() : { isSuperAdmin: false }))
    .then((data: { isSuperAdmin?: boolean }) => {
      const value = Boolean(data.isSuperAdmin);
      cachedUserId = userId;
      cachedResult = value;
      return value;
    })
    .catch(() => false)
    .finally(() => {
      if (inflightUserId === userId) {
        inflightUserId = null;
        inflightPromise = null;
      }
    });

  return inflightPromise;
}

/**
 * Returns whether the currently signed-in `user?.id` is a Super Admin.
 * Uses `user?.id` (not `profile?.id`) so `.env` or DB Super Admins without
 * a tenant `profiles` row still see Super Admin navigation.
 */
export function useSuperAdmin(): boolean {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [isSuperAdmin, setIsSuperAdmin] = useState(
    () => Boolean(userId) && cachedUserId === userId && cachedResult
  );

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!userId) {
        cachedUserId = null;
        cachedResult = false;
        if (!cancelled) setIsSuperAdmin(false);
        return;
      }

      void resolveSuperAdminStatus(userId).then((value) => {
        if (!cancelled) setIsSuperAdmin(value);
      });
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [userId]);

  return Boolean(userId) && isSuperAdmin;
}
