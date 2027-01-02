import { notFound } from 'next/navigation';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import { decrypt } from '@/lib/whatsapp/encryption';
import { verifyPhoneNumber } from '@/lib/whatsapp/meta-api';
import { extractWorkspaceSettings } from '@/lib/workspace/branding';
import { PublicPropertyShowcase } from '@/components/properties/public-property-showcase';
import type { Property } from '@/types';

export const dynamic = 'force-dynamic';

const TOKEN_RE = /^[a-f0-9]{16,64}$/;

export default async function PublicPropertyPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!token || !TOKEN_RE.test(token)) {
    notFound();
  }

  const admin = supabaseAdmin();
  const { data: link } = await admin
    .from('property_share_links')
    .select('id, account_id, property_id, token')
    .eq('token', token)
    .maybeSingle();

  if (!link) {
    notFound();
  }

  const [propRes, accRes, waRes] = await Promise.all([
    admin
      .from('properties')
      .select(
        'id, account_id, title, location, price, property_type, bedrooms, tags, configuration, builder_name, project_name, rera_id, possession_status, possession_date, carpet_area, facing, maps_url, listing_status, units_available, images, documents, created_at, updated_at'
      )
      .eq('id', link.property_id)
      .eq('account_id', link.account_id)
      .maybeSingle(),
    admin
      .from('accounts')
      .select(
        'name, default_currency, settings, subscription_status, current_period_end'
      )
      .eq('id', link.account_id)
      .maybeSingle(),
    admin
      .from('whatsapp_config')
      .select('phone_number_id, access_token')
      .eq('account_id', link.account_id)
      .eq('status', 'connected')
      .maybeSingle(),
  ]);

  if (
    !propRes.data ||
    !accRes.data ||
    isSubscriptionBlocked(
      accRes.data.subscription_status as string | null,
      accRes.data.current_period_end as string | null
    )
  ) {
    notFound();
  }

  let whatsappDisplayPhone: string | null = null;
  if (waRes.data?.phone_number_id && waRes.data?.access_token) {
    try {
      const accessToken = decrypt(waRes.data.access_token as string);
      const info = await verifyPhoneNumber({
        phoneNumberId: waRes.data.phone_number_id as string,
        accessToken,
      });
      whatsappDisplayPhone = info.display_phone_number ?? null;
    } catch {
      // Non-fatal: page still renders without direct WhatsApp CTA fallback
      whatsappDisplayPhone = null;
    }
  }

  const ws = extractWorkspaceSettings(
    accRes.data.settings as Record<string, unknown> | null
  );

  return (
    <PublicPropertyShowcase
      token={token}
      property={propRes.data as Property}
      agencyName={accRes.data.name as string}
      agencyAddress={ws.business_address}
      agencyReraNo={ws.rera_registration_no}
      defaultCurrency={(accRes.data.default_currency as string) || 'INR'}
      whatsappPhone={whatsappDisplayPhone}
    />
  );
}
