// ============================================================
// Super Admin authorization — platform-level operator access.
//
// Strictly separate from tenant `account_role` (`owner`/`admin`/...).
// Managed ONLY via the `platform_admins` database table (service-role /
// SQL-only writes) or verified `SUPER_ADMIN_EMAILS` bootstrap env var.
// Tenant users can never grant themselves super-admin privileges.
// ============================================================

import { createClient as createAdminClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { ForbiddenError, UnauthorizedError } from './account';
import { isSuperAdminEmail } from './super-admin-edge';

export { parseSuperAdminEmails, isSuperAdminEmail } from './super-admin-edge';

export interface SuperAdminContext {
  userId: string;
  email: string | null;
  admin: SupabaseClient;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _adminClient: any = null;
export function getSuperAdminClient(): SupabaseClient {
  if (!_adminClient) {
    _adminClient = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }
  return _adminClient;
}

export async function isSuperAdminUser(user: {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
}): Promise<boolean> {
  if (isSuperAdminEmail(user.email, user.email_confirmed_at)) {
    return true;
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return false;
  }

  const admin = getSuperAdminClient();
  const { data, error } = await admin
    .from('platform_admins')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    console.error('[super-admin] platform_admins lookup error:', error);
    return false;
  }

  return Boolean(data?.user_id);
}

/**
 * Enforce platform Super Admin privileges for `/super-admin` pages
 * and `/api/super-admin/*` routes.
 *
 * Throws `UnauthorizedError` (401) if unauthenticated or
 * `ForbiddenError` (403) if authenticated but not a platform admin.
 */
export async function requireSuperAdmin(): Promise<SuperAdminContext> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new UnauthorizedError();
  }

  const ok = await isSuperAdminUser(user);
  if (!ok) {
    throw new ForbiddenError('Super admin access required');
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    admin: getSuperAdminClient(),
  };
}
