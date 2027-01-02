// ============================================================
// GET /api/account/export
//
// GDPR / Data Portability full workspace export.
// Admin+ only (`requireRole('admin')`).
//
// Exports tenant-scoped entities (account metadata, contacts +
// lead_details, conversations, messages, properties, site_visits,
// deals, pipelines + stages, tasks, social_posts) while explicitly
// stripping encrypted secrets (`access_token_enc`, `pin_enc`,
// `key_hash`). Records an immutable `workspace.exported` audit log.
// ============================================================

import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { recordAuditLog } from '@/lib/audit/log';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('admin');

    const limit = checkRateLimit(
      `admin:export:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const admin = supabaseAdmin();

    const [
      accountRes,
      contactsRes,
      conversationsRes,
      propertiesRes,
      siteVisitsRes,
      dealsRes,
      pipelinesRes,
      tasksRes,
      socialPostsRes,
      shareLinksRes,
      channelPartnersRes,
      cpRegistrationsRes,
    ] = await Promise.all([
      admin
        .from('accounts')
        .select(
          'id, name, default_currency, plan_tier, subscription_status, settings, created_at'
        )
        .eq('id', ctx.accountId)
        .maybeSingle(),
      admin
        .from('contacts')
        .select('*, lead_details(*)')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: true }),
      admin
        .from('conversations')
        .select('*')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: true }),
      admin
        .from('properties')
        .select('*')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: true }),
      admin
        .from('site_visits')
        .select('*')
        .eq('account_id', ctx.accountId)
        .order('scheduled_at', { ascending: true }),
      admin
        .from('deals')
        .select('*')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: true }),
      admin
        .from('pipelines')
        .select('*, pipeline_stages(*)')
        .eq('account_id', ctx.accountId),
      admin
        .from('tasks')
        .select('*')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: true }),
      admin
        .from('social_posts')
        .select(
          'id, social_account_id, caption, media_url, media_storage_path, status, scheduled_at, platform_post_id, failure_reason, retry_count, last_attempt_at, created_by, created_at, updated_at, social_account:social_accounts(platform, display_name)'
        )
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: true }),
      admin
        .from('property_share_links')
        .select('*')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: true }),
      admin
        .from('channel_partners')
        .select('*')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: true }),
      admin
        .from('cp_registrations')
        .select('*')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: true }),
    ]);

    const conversations = conversationsRes.data ?? [];
    const conversationIds = conversations
      .map((c) => c.id as string)
      .filter(Boolean);

    const messages: Record<string, unknown>[] = [];
    const CHUNK_SIZE = 200;
    for (let i = 0; i < conversationIds.length; i += CHUNK_SIZE) {
      const chunk = conversationIds.slice(i, i + CHUNK_SIZE);
      const { data: msgRows } = await admin
        .from('messages')
        .select('*')
        .in('conversation_id', chunk)
        .order('created_at', { ascending: true });
      if (msgRows) {
        messages.push(...(msgRows as Record<string, unknown>[]));
      }
    }

    const exportedAt = new Date().toISOString();
    const payload = {
      exported_at: exportedAt,
      account: accountRes.data ?? { id: ctx.accountId, name: ctx.account.name },
      counts: {
        contacts: (contactsRes.data ?? []).length,
        conversations: conversations.length,
        messages: messages.length,
        properties: (propertiesRes.data ?? []).length,
        site_visits: (siteVisitsRes.data ?? []).length,
        deals: (dealsRes.data ?? []).length,
        tasks: (tasksRes.data ?? []).length,
        social_posts: (socialPostsRes.data ?? []).length,
        property_share_links: (shareLinksRes.data ?? []).length,
        channel_partners: (channelPartnersRes.data ?? []).length,
        cp_registrations: (cpRegistrationsRes.data ?? []).length,
      },
      data: {
        contacts: contactsRes.data ?? [],
        conversations,
        messages,
        properties: propertiesRes.data ?? [],
        site_visits: siteVisitsRes.data ?? [],
        deals: dealsRes.data ?? [],
        pipelines: pipelinesRes.data ?? [],
        tasks: tasksRes.data ?? [],
        social_posts: socialPostsRes.data ?? [],
        property_share_links: shareLinksRes.data ?? [],
        channel_partners: channelPartnersRes.data ?? [],
        cp_registrations: cpRegistrationsRes.data ?? [],
      },
    };

    await recordAuditLog({
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'workspace.exported',
      entityType: 'account',
      entityId: ctx.accountId,
      metadata: payload.counts,
      request,
    });

    const dateSlug = exportedAt.slice(0, 10);
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="workspace-export-${dateSlug}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
