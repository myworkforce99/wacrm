import { redirect } from 'next/navigation';
import { getCurrentAccount, UnauthorizedError } from '@/lib/auth/account';
import { canEditSettings } from '@/lib/auth/roles';
import { isSuperAdminUser } from '@/lib/auth/super-admin';
import { createClient } from '@/lib/supabase/server';
import { UnlinkedWorkspaceState } from '@/components/layout/unlinked-workspace-state';
import { getPlatformInboundEmailConfig } from '@/lib/platform/config';

import { IntegrationsClient, type PortalConfig } from './integrations-client';

export const metadata = {
  title: 'Integrations',
};

export default async function IntegrationsPage() {
  let ctx;
  try {
    ctx = await getCurrentAccount();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect('/login?next=%2Fintegrations');
    }
    const db = await createClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) {
      redirect('/login?next=%2Fintegrations');
    }
    const isSuperAdmin = await isSuperAdminUser(user);
    return <UnlinkedWorkspaceState isSuperAdmin={isSuperAdmin} />;
  }

  const { account, accountId, role } = ctx;
  if (!canEditSettings(role)) {
    redirect('/dashboard?notice=integrations_admin_only');
  }
  const canManage = canEditSettings(role);

  const db = await createClient();
  const [{ data: whatsappConfig }, { data: socialAccounts }, inboundCfg] =
    await Promise.all([
      db
        .from('whatsapp_config')
        .select('phone_number_id, status')
        .eq('account_id', accountId)
        .maybeSingle(),
      db
        .from('social_accounts')
        .select('platform, is_active, display_name')
        .eq('account_id', accountId),
      getPlatformInboundEmailConfig(),
    ]);

  const rawDomain = inboundCfg.domain;
  const inboundDomainConfigured =
    Boolean(rawDomain) && rawDomain !== 'capture.example.com';
  const domain = rawDomain || 'capture.example.com';
  const capture_email = `leads+${accountId.slice(0, 8)}@${domain}`;
  const portalConnections = (account.portal_connections || {}) as Record<
    string,
    {
      connected?: boolean;
      test_lead_received?: boolean;
      key_prefix?: string;
      last_lead_at?: string;
      page_name?: string;
      gmail_verification?: {
        confirmation_url?: string | null;
        confirmation_code?: string | null;
        received_at?: string;
      };
    }
  >;

  const igAccount = (socialAccounts ?? []).find(
    (s) => s.platform === 'instagram' && s.is_active
  );
  const fbAccount = (socialAccounts ?? []).find(
    (s) => s.platform === 'facebook' && s.is_active
  );

  const portals: PortalConfig[] = [
    {
      name: '99acres',
      slug: '99acres',
      icon: 'Home',
      status: portalConnections['99acres']?.connected
        ? 'connected'
        : 'not_connected',
      test_lead: !!portalConnections['99acres']?.test_lead_received,
      keyPrefix: portalConnections['99acres']?.key_prefix,
      lastLeadAt: portalConnections['99acres']?.last_lead_at,
    },
    {
      name: 'MagicBricks',
      slug: 'MagicBricks',
      icon: 'Home',
      status: portalConnections['MagicBricks']?.connected
        ? 'connected'
        : 'not_connected',
      test_lead: !!portalConnections['MagicBricks']?.test_lead_received,
      keyPrefix: portalConnections['MagicBricks']?.key_prefix,
      lastLeadAt: portalConnections['MagicBricks']?.last_lead_at,
    },
    {
      name: 'Housing.com',
      slug: 'HousingCom',
      icon: 'Home',
      status: portalConnections['HousingCom']?.connected
        ? 'connected'
        : 'not_connected',
      test_lead: !!portalConnections['HousingCom']?.test_lead_received,
      keyPrefix: portalConnections['HousingCom']?.key_prefix,
      lastLeadAt: portalConnections['HousingCom']?.last_lead_at,
    },
    {
      name: 'Meta Lead Ads',
      slug: 'MetaLeadAds',
      icon: 'Layers',
      status:
        portalConnections['MetaLeadAds']?.connected || Boolean(fbAccount)
          ? 'connected'
          : 'not_connected',
      test_lead: !!portalConnections['MetaLeadAds']?.test_lead_received,
      keyPrefix: portalConnections['MetaLeadAds']?.key_prefix,
      lastLeadAt: portalConnections['MetaLeadAds']?.last_lead_at,
      metaPageName:
        portalConnections['MetaLeadAds']?.page_name ||
        fbAccount?.display_name ||
        undefined,
    },
    {
      name: 'Custom Webhooks',
      slug: 'CustomWebhooks',
      icon: 'Webhook',
      status: portalConnections['CustomWebhooks']?.connected
        ? 'connected'
        : 'not_connected',
      test_lead: !!portalConnections['CustomWebhooks']?.test_lead_received,
      keyPrefix: portalConnections['CustomWebhooks']?.key_prefix,
      lastLeadAt: portalConnections['CustomWebhooks']?.last_lead_at,
    },
    {
      name: 'Gmail',
      slug: 'Gmail',
      icon: 'Mail',
      status: portalConnections['Gmail']?.connected
        ? 'connected'
        : 'not_connected',
      test_lead: !!portalConnections['Gmail']?.test_lead_received,
      gmailVerification: portalConnections['Gmail']?.gmail_verification,
      lastLeadAt: portalConnections['Gmail']?.last_lead_at,
      defaultTab: 'email',
    },
    {
      name: 'NoBroker',
      slug: 'NoBroker',
      icon: 'Home',
      status: portalConnections['NoBroker']?.connected
        ? 'connected'
        : 'not_connected',
      test_lead: !!portalConnections['NoBroker']?.test_lead_received,
      keyPrefix: portalConnections['NoBroker']?.key_prefix,
      lastLeadAt: portalConnections['NoBroker']?.last_lead_at,
    },
    {
      name: 'WhatsApp Business',
      slug: 'WhatsApp Business',
      icon: 'MessageCircle',
      status:
        whatsappConfig?.phone_number_id &&
        whatsappConfig?.status === 'connected'
          ? 'connected'
          : 'not_connected',
      test_lead: false,
      isNative: true,
    },
    {
      name: 'JustDial',
      slug: 'JustDial',
      icon: 'Home',
      status: portalConnections['JustDial']?.connected
        ? 'connected'
        : 'not_connected',
      test_lead: !!portalConnections['JustDial']?.test_lead_received,
      keyPrefix: portalConnections['JustDial']?.key_prefix,
      lastLeadAt: portalConnections['JustDial']?.last_lead_at,
    },
    {
      name: 'Instagram',
      slug: 'Instagram',
      icon: 'Instagram',
      status: igAccount ? 'connected' : 'not_connected',
      test_lead: false,
      link: '/social-media',
    },
  ];

  return (
    <IntegrationsClient
      accountId={accountId}
      captureEmail={capture_email}
      inboundDomainConfigured={inboundDomainConfigured}
      gmailVerification={portalConnections['Gmail']?.gmail_verification}
      portals={portals}
      canManage={canManage}
      role={role}
    />
  );
}
