import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getPlatformBranding } from '@/lib/platform/config';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getPlatformBranding();
  return {
    title: `${brand.appName} — ${brand.appDescription}`,
    description: brand.appDescription,
    robots: {
      index: false,
      follow: false,
    },
  };
}

/**
 * Application host root (`app.smartshiftnow.com/`).
 * Public marketing and legal pages live on `smartshiftnow.com`;
 * this host serves exclusively as the CRM application entrypoint.
 */
export default async function RootPage() {
  let isAuthenticated = false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = Boolean(user);
  } catch {
    isAuthenticated = false;
  }

  redirect(isAuthenticated ? '/dashboard' : '/login');
}
