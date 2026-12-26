import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSuperAdminUser } from '@/lib/auth/super-admin';

/**
 * Returns whether the signed-in user has platform Super Admin access.
 * Always responds HTTP 200 so client chrome checks avoid spurious console errors.
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json({ isSuperAdmin: false });
    }

    const isSuperAdmin = await isSuperAdminUser(user);
    return NextResponse.json({ isSuperAdmin });
  } catch {
    return NextResponse.json({ isSuperAdmin: false });
  }
}
