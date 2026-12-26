import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { scrubSecrets } from '@/lib/super-admin/scrub';
import { getPlatformInboundEmailConfig } from '@/lib/platform/config';

type Params = { params: Promise<{ accountId: string }> };

/**
 * GET /api/super-admin/support/portals/[accountId]
 *
 * Inspect a workspace's inbound-email forwarding prefix, portal connections,
 * scoped API key prefixes (never hashes), and active `lead_routing_rules`.
 */
export async function GET(_request: Request, { params }: Params) {
  try {
    const { admin } = await requireSuperAdmin();
    const { accountId } = await params;

    const [accRes, keysRes, rulesRes] = await Promise.all([
      admin
        .from('accounts')
        .select('id, name, inbound_email_prefix, portal_connections')
        .eq('id', accountId)
        .maybeSingle(),
      admin
        .from('api_keys')
        .select(
          'id, name, key_prefix, scopes, last_used_at, expires_at, revoked_at, created_at'
        )
        .eq('account_id', accountId)
        .order('created_at', { ascending: false }),
      admin
        .from('lead_routing_rules')
        .select(
          'id, account_id, priority, condition_type, condition_value, action_type, action_value, is_active, created_at'
        )
        .eq('account_id', accountId)
        .order('priority', { ascending: true }),
    ]);

    if (accRes.error || keysRes.error || rulesRes.error) {
      console.error('[super-admin/support/portals GET] error:', {
        accountError: accRes.error,
        keysError: keysRes.error,
        rulesError: rulesRes.error,
      });
      return NextResponse.json(
        { error: 'Failed to load portal configuration' },
        { status: 500 }
      );
    }

    if (!accRes.data) {
      return NextResponse.json(
        { error: 'Workspace not found' },
        { status: 404 }
      );
    }

    const inboundCfg = await getPlatformInboundEmailConfig();
    const domain = inboundCfg.domain;
    const prefix =
      accRes.data.inbound_email_prefix || accRes.data.id.slice(0, 8);
    const captureEmail = domain ? `leads+${prefix}@${domain}` : null;

    return NextResponse.json(
      scrubSecrets({
        account: {
          id: accRes.data.id,
          name: accRes.data.name,
          inbound_email_prefix: accRes.data.inbound_email_prefix,
          capture_email: captureEmail,
          portal_connections: accRes.data.portal_connections ?? {},
        },
        api_keys: keysRes.data ?? [],
        routing_rules: rulesRes.data ?? [],
      })
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
