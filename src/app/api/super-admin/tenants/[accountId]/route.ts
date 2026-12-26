import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';
import { scrubSecrets } from '@/lib/super-admin/scrub';

const UpdateTenantSchema = z.object({
  subscription_status: z
    .enum(['trialing', 'active', 'past_due', 'canceled', 'paused'])
    .optional(),
  plan_tier: z.enum(['starter', 'growth', 'pro']).optional(),
  seat_limit: z.number().int().min(1).max(1000).optional(),
  current_period_end: z.string().datetime().nullable().optional(),
  ai_monthly_token_limit: z.number().int().min(0).nullable().optional(),
});

type Params = { params: Promise<{ accountId: string }> };

/**
 * GET /api/super-admin/tenants/[accountId]?export=1
 *
 * Returns a 360-degree non-secret workspace snapshot:
 *   - Account billing, limits, inbound email prefix, portal connection flags
 *   - Profiles roster & pending invitations (no token hashes)
 *   - Operational entity counts (contacts, conversations, properties, visits, deals)
 *   - Active API key prefixes (no hashes), social accounts (no tokens), safe WA metadata
 *   - Last 20 tenant `audit_logs`
 *
 * When `?export=1` is passed, also bundles recent failed messages,
 * automation_logs, and flow_runs (strictly scrubbed of secrets) with
 * `Content-Disposition: attachment` for bug reproduction.
 */
export async function GET(request: Request, { params }: Params) {
  try {
    const { admin } = await requireSuperAdmin();
    const { accountId } = await params;
    const isExport = new URL(request.url).searchParams.get('export') === '1';

    const { data: account, error: accErr } = await admin
      .from('accounts')
      .select(
        'id, name, owner_user_id, subscription_status, plan_tier, seat_limit, current_period_end, default_currency, stripe_customer_id, stripe_subscription_id, ai_monthly_token_limit, inbound_email_prefix, portal_connections, settings, created_at, updated_at'
      )
      .eq('id', accountId)
      .maybeSingle();

    if (accErr) {
      console.error('[super-admin/tenants/[id] GET] error:', accErr);
      return NextResponse.json(
        { error: 'Failed to load workspace details' },
        { status: 500 }
      );
    }

    if (!account) {
      return NextResponse.json(
        { error: 'Workspace not found' },
        { status: 404 }
      );
    }

    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
    ).toISOString();

    const [
      membersRes,
      invitesRes,
      contactsCountRes,
      conversationsCountRes,
      propertiesCountRes,
      visitsCountRes,
      dealsCountRes,
      apiKeysRes,
      socialAccountsRes,
      waConfigRes,
      auditLogsRes,
      aiUsageRes,
    ] = await Promise.all([
      admin
        .from('profiles')
        .select(
          'id, user_id, full_name, email, account_role, is_available, preferred_locale, created_at'
        )
        .eq('account_id', accountId)
        .order('created_at', { ascending: true }),
      admin
        .from('account_invitations')
        .select(
          'id, role, label, created_by_user_id, created_at, expires_at, accepted_at'
        )
        .eq('account_id', accountId)
        .is('accepted_at', null)
        .order('created_at', { ascending: false }),
      admin
        .from('contacts')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', accountId),
      admin
        .from('conversations')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', accountId),
      admin
        .from('properties')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', accountId),
      admin
        .from('site_visits')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', accountId),
      admin
        .from('deals')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', accountId),
      admin
        .from('api_keys')
        .select(
          'id, name, key_prefix, scopes, last_used_at, expires_at, revoked_at, created_at'
        )
        .eq('account_id', accountId)
        .is('revoked_at', null)
        .order('created_at', { ascending: false }),
      admin
        .from('social_accounts')
        .select(
          'id, platform, display_name, platform_user_id, token_expires_at, avatar_url, is_active, created_at, updated_at'
        )
        .eq('account_id', accountId)
        .order('created_at', { ascending: false }),
      admin
        .from('whatsapp_config')
        .select(
          'id, phone_number_id, waba_id, business_id, onboarding_method, status, connected_at, registered_at, subscribed_apps_at, webhook_subscribed_at, embedded_signup_completed_at, last_registration_error, mirror_inbound_media, access_token, verify_token, pin_enc, updated_at'
        )
        .eq('account_id', accountId)
        .maybeSingle(),
      admin
        .from('audit_logs')
        .select(
          'id, actor_user_id, actor_email, action, entity_type, entity_id, metadata, ip_address, created_at'
        )
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(20),
      admin
        .from('ai_usage_log')
        .select('total_tokens')
        .eq('account_id', accountId)
        .gte('created_at', monthStart),
    ]);

    const detailErrors = [
      membersRes.error,
      invitesRes.error,
      contactsCountRes.error,
      conversationsCountRes.error,
      propertiesCountRes.error,
      visitsCountRes.error,
      dealsCountRes.error,
      apiKeysRes.error,
      socialAccountsRes.error,
      waConfigRes.error,
      auditLogsRes.error,
      aiUsageRes.error,
    ].filter(Boolean);

    if (detailErrors.length > 0) {
      console.error(
        '[super-admin/tenants/[id] GET] sub-query error:',
        detailErrors[0]
      );
      return NextResponse.json(
        { error: 'Failed to load workspace details' },
        { status: 500 }
      );
    }

    const waRaw = waConfigRes.data;
    const whatsappSafe = waRaw
      ? {
          configured: true,
          id: waRaw.id,
          phone_number_id: waRaw.phone_number_id,
          waba_id: waRaw.waba_id,
          business_id: waRaw.business_id,
          onboarding_method: waRaw.onboarding_method ?? 'manual',
          status: waRaw.status,
          connected_at: waRaw.connected_at,
          registered_at: waRaw.registered_at,
          subscribed_apps_at: waRaw.subscribed_apps_at,
          webhook_subscribed_at: waRaw.webhook_subscribed_at,
          embedded_signup_completed_at: waRaw.embedded_signup_completed_at,
          last_registration_error: waRaw.last_registration_error,
          mirror_inbound_media: waRaw.mirror_inbound_media !== false,
          has_access_token: Boolean(waRaw.access_token),
          has_verify_token: Boolean(waRaw.verify_token),
          has_pin: Boolean(waRaw.pin_enc),
          updated_at: waRaw.updated_at,
        }
      : { configured: false };

    const aiTokensThisMonth = (aiUsageRes.data ?? []).reduce(
      (sum, row) => sum + (row.total_tokens ?? 0),
      0
    );

    const snapshot = scrubSecrets({
      tenant: {
        ...account,
        ai_tokens_this_month: aiTokensThisMonth,
      },
      members: membersRes.data ?? [],
      pending_invitations: invitesRes.data ?? [],
      counts: {
        contacts: contactsCountRes.count ?? 0,
        conversations: conversationsCountRes.count ?? 0,
        properties: propertiesCountRes.count ?? 0,
        site_visits: visitsCountRes.count ?? 0,
        deals: dealsCountRes.count ?? 0,
      },
      api_keys: apiKeysRes.data ?? [],
      social_accounts: socialAccountsRes.data ?? [],
      whatsapp: whatsappSafe,
      audit_logs: auditLogsRes.data ?? [],
    });

    if (!isExport) {
      return NextResponse.json(snapshot);
    }

    const [failedMessagesRes, failedAutosRes, flowRunsRes] = await Promise.all([
      admin
        .from('messages')
        .select(
          'id, conversation_id, content_type, template_name, status, error_code, error_title, error_details, created_at, conversation:conversations!inner(account_id, contact_id)'
        )
        .eq('conversation.account_id', accountId)
        .eq('status', 'failed')
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('automation_logs')
        .select(
          'id, automation_id, contact_id, trigger_event, status, error_message, created_at'
        )
        .eq('account_id', accountId)
        .eq('status', 'failed')
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('flow_runs')
        .select(
          'id, flow_id, contact_id, conversation_id, status, current_node_key, reprompt_count, end_reason, started_at, last_advanced_at, ended_at'
        )
        .eq('account_id', accountId)
        .in('status', ['failed', 'active', 'timed_out'])
        .order('last_advanced_at', { ascending: false })
        .limit(50),
    ]);

    if (failedMessagesRes.error || failedAutosRes.error || flowRunsRes.error) {
      console.error(
        '[super-admin/tenants/[id] GET] export query error:',
        failedMessagesRes.error ?? failedAutosRes.error ?? flowRunsRes.error
      );
      return NextResponse.json(
        { error: 'Failed to export workspace diagnostics' },
        { status: 500 }
      );
    }

    const diagnosticBundle = scrubSecrets({
      exported_at: now.toISOString(),
      ...snapshot,
      diagnostics: {
        failed_messages: failedMessagesRes.data ?? [],
        failed_automation_logs: failedAutosRes.data ?? [],
        recent_flow_runs: flowRunsRes.data ?? [],
      },
    });

    const safeFileId = accountId.replace(/[^a-zA-Z0-9_-]/g, '');
    return new NextResponse(JSON.stringify(diagnosticBundle, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="diagnostic-${safeFileId}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * PATCH /api/super-admin/tenants/[accountId]
 *
 * Manual billing/plan/trial/quota overrides for customer support and ops.
 */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();
    const { accountId } = await params;

    const body = await request.json().catch(() => null);
    const parsed = UpdateTenantSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const updates = parsed.data;
    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: 'No fields to update' },
        { status: 400 }
      );
    }

    const { data, error } = await admin
      .from('accounts')
      .update(updates)
      .eq('id', accountId)
      .select(
        'id, name, subscription_status, plan_tier, seat_limit, current_period_end, ai_monthly_token_limit'
      )
      .maybeSingle();

    if (error) {
      console.error('[super-admin/tenants PATCH] error:', error);
      return NextResponse.json(
        { error: 'Failed to update workspace' },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: 'Workspace not found' },
        { status: 404 }
      );
    }

    const isTrialExtension =
      updates.subscription_status === 'trialing' &&
      Boolean(updates.current_period_end) &&
      Object.keys(updates).length === 2;

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: isTrialExtension ? 'tenant.trial_extended' : 'tenant.updated',
      targetAccountId: accountId,
      targetEntity: 'account',
      targetId: accountId,
      metadata: updates,
      request,
    });

    return NextResponse.json({ tenant: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
