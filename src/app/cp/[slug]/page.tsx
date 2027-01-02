import { notFound } from 'next/navigation';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import { extractWorkspaceSettings } from '@/lib/workspace/branding';
import { CpRegisterForm } from '@/components/cp/cp-register-form';

export const dynamic = 'force-dynamic';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

export default async function ChannelPartnerPortalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const normalizedSlug = slug?.trim().toLowerCase();
  if (!normalizedSlug || !SLUG_RE.test(normalizedSlug)) {
    notFound();
  }

  const admin = supabaseAdmin();
  const { data: account } = await admin
    .from('accounts')
    .select(
      'id, name, slug, cp_protection_days, settings, subscription_status, current_period_end'
    )
    .eq('slug', normalizedSlug)
    .maybeSingle();

  if (!account) {
    notFound();
  }

  if (
    isSubscriptionBlocked(
      account.subscription_status as string | null,
      account.current_period_end as string | null
    )
  ) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 text-center">
        <h1 className="text-foreground text-lg font-semibold">
          {account.name}
        </h1>
        <p className="text-muted-foreground mt-2 text-sm">
          This Channel Partner portal is temporarily unavailable.
        </p>
      </main>
    );
  }

  const { data: propsRows } = await admin
    .from('properties')
    .select('id, title, location, configuration, price, listing_status')
    .eq('account_id', account.id)
    .neq('listing_status', 'sold')
    .order('created_at', { ascending: false })
    .limit(50);

  const ws = extractWorkspaceSettings(account.settings);

  return (
    <CpRegisterForm
      slug={normalizedSlug}
      workspaceName={account.name}
      logoUrl={ws.logo_url}
      protectionDays={account.cp_protection_days ?? 45}
      properties={(propsRows ?? []).map((p) => ({
        id: p.id as string,
        title: p.title as string,
        location: (p.location as string | null) ?? null,
        configuration: (p.configuration as string | null) ?? null,
        price: (p.price as number | null) ?? null,
      }))}
    />
  );
}
