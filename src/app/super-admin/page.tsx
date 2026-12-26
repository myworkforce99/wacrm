import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ForbiddenError, UnauthorizedError } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { SuperAdminClient } from '@/components/super-admin/super-admin-client';

export const metadata: Metadata = {
  title: 'Super Admin Console',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function SuperAdminPage() {
  let email: string | null = null;
  try {
    const ctx = await requireSuperAdmin();
    email = ctx.email;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect('/login?next=%2Fsuper-admin');
    }
    if (err instanceof ForbiddenError) {
      redirect('/dashboard');
    }
    redirect('/dashboard');
  }

  return <SuperAdminClient operatorEmail={email} />;
}
