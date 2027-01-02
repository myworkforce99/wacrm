import { redirect } from 'next/navigation';
import { getCurrentAccount, UnauthorizedError } from '@/lib/auth/account';
import { canAccessGrowthTools } from '@/lib/auth/roles';
import { createClient } from '@/lib/supabase/server';

/**
 * Server-side route guard for Growth/Builder segments (`/broadcasts`,
 * `/automations`, `/flows`, `/agents`). Agents are redirected back to
 * `/dashboard` with a friendly notice while Owner/Admin/Viewer pass through.
 */
export async function enforceGrowthToolsAccess(
  nextPath: string
): Promise<void> {
  let ctx;
  try {
    ctx = await getCurrentAccount();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect(`/login?next=${encodeURIComponent(nextPath)}`);
    }
    const db = await createClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) {
      redirect(`/login?next=${encodeURIComponent(nextPath)}`);
    }
    return;
  }

  if (!canAccessGrowthTools(ctx.role)) {
    redirect('/dashboard?notice=growth_tools_restricted');
  }
}
