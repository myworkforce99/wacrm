import { NextResponse } from 'next/server';
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import { sendPushToUser } from '@/lib/push';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';

const BeaconSchema = z.object({
  event: z.enum(['view', 'duration']),
  delta_seconds: z.number().int().min(0).max(300).optional(),
});

const TOKEN_RE = /^[a-f0-9]{16,64}$/;
const NOTIFY_DEBOUNCE_MS = 15 * 60 * 1000;

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

/**
 * POST /api/public/property-share/[token]/beacon
 *
 * Unauthenticated engagement beacon fired from `/p/[token]`.
 * Never returns contact PII; debounces agent alerts to at most once
 * every 15 minutes per link so page refreshes never spam push alerts.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const ip = clientIp(request);
  const limit = checkRateLimit(`pub-beacon:${ip}`, RATE_LIMITS.publicBeacon);
  if (!limit.success) return rateLimitResponse(limit);

  const { token } = await params;
  if (!token || !TOKEN_RE.test(token)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = BeaconSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid beacon payload' },
      { status: 400 }
    );
  }

  const { event, delta_seconds: rawDelta = 0 } = parsed.data;
  const deltaSeconds = Math.min(300, Math.max(0, rawDelta));
  const admin = supabaseAdmin();

  const { data: link, error: linkErr } = await admin
    .from('property_share_links')
    .select(
      'id, account_id, property_id, contact_id, created_by, view_count, total_seconds, first_viewed_at, last_notified_at'
    )
    .eq('token', token)
    .maybeSingle();

  if (linkErr || !link) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const { data: account } = await admin
    .from('accounts')
    .select('owner_user_id, subscription_status, current_period_end')
    .eq('id', link.account_id)
    .maybeSingle();

  if (
    !account ||
    isSubscriptionBlocked(
      account.subscription_status as string | null,
      account.current_period_end as string | null
    )
  ) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const nowIso = new Date().toISOString();
  const nextViewCount =
    event === 'view' ? (link.view_count ?? 0) + 1 : (link.view_count ?? 0);
  const nextTotalSeconds = (link.total_seconds ?? 0) + deltaSeconds;

  const updates: Record<string, unknown> = {
    view_count: nextViewCount,
    total_seconds: nextTotalSeconds,
    last_viewed_at: nowIso,
  };
  if (!link.first_viewed_at) {
    updates.first_viewed_at = nowIso;
  }

  // Debounce notifications on initial view / re-opens >15 min apart
  const lastNotifiedMs = link.last_notified_at
    ? Date.parse(link.last_notified_at as string)
    : 0;
  const shouldNotify =
    event === 'view' &&
    (!lastNotifiedMs || Date.now() - lastNotifiedMs >= NOTIFY_DEBOUNCE_MS);

  if (shouldNotify) {
    updates.last_notified_at = nowIso;
  }

  const { error: updateErr } = await admin
    .from('property_share_links')
    .update(updates)
    .eq('id', link.id);

  if (updateErr) {
    console.error('[public beacon] update failed:', updateErr);
    return NextResponse.json(
      { error: 'Failed to record view' },
      { status: 500 }
    );
  }

  if (shouldNotify) {
    try {
      const [propRes, contactRes, convRes] = await Promise.all([
        admin
          .from('properties')
          .select('title')
          .eq('id', link.property_id)
          .maybeSingle(),
        link.contact_id
          ? admin
              .from('contacts')
              .select('name, phone')
              .eq('id', link.contact_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        link.contact_id
          ? admin
              .from('conversations')
              .select('id, assigned_agent_id')
              .eq('account_id', link.account_id)
              .eq('contact_id', link.contact_id)
              .order('created_at', { ascending: true })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const propertyTitle =
        (propRes.data?.title as string | undefined) || 'Property Brochure';
      const contactLabel =
        (contactRes.data?.name as string | undefined) ||
        (contactRes.data?.phone as string | undefined) ||
        'A prospective buyer';
      const convId = (convRes.data?.id as string | undefined) ?? null;
      const recipientUserId =
        (convRes.data?.assigned_agent_id as string | null) ||
        (link.created_by as string | null) ||
        (account.owner_user_id as string | null);

      if (recipientUserId) {
        const title =
          nextViewCount > 1
            ? `${contactLabel} reopened ${propertyTitle} (${nextViewCount}x)`
            : `${contactLabel} opened ${propertyTitle}`;
        const body =
          'Buyer is viewing your shared property showcase right now.';
        const deepLink = convId
          ? `/inbox?c=${convId}`
          : `/properties/${link.property_id}`;

        await admin.from('notifications').insert({
          account_id: link.account_id,
          user_id: recipientUserId,
          type: 'property_viewed',
          conversation_id: convId,
          contact_id: link.contact_id ?? null,
          title,
          body,
        });

        await sendPushToUser(recipientUserId, {
          title,
          body,
          url: deepLink,
        });
      }
    } catch (notifyErr) {
      // Best-effort: view recording already succeeded
      console.warn('[public beacon] notification warning:', notifyErr);
    }
  }

  return NextResponse.json({ ok: true });
}
