import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { findActiveKeyByHash } from '@/lib/api-keys/store';
import { hashApiKey, looksLikeApiKey } from '@/lib/api-keys/keys';
import { parseInboundEmailEvent } from '@/lib/inbound-email/parser';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { ContactError } from '@/lib/api/v1/contacts';
import { ingestPortalLead } from '@/lib/integrations/ingest-lead';
import { checkAccountSubscriptionBlocked } from '@/lib/billing/entitlements';
import { getPlatformInboundEmailConfig } from '@/lib/platform/config';

interface ParsedInboundPayload {
  to: string;
  from: string;
  subject: string;
  text: string;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Extract account prefix from capture address (`leads+<8charOrUuid>@domain`).
 */
export function extractAccountPrefixFromRecipient(to: string): string | null {
  const match = to.match(/leads\+([a-f0-9-]{8,36})@/i);
  return match ? match[1].toLowerCase() : null;
}

async function resolveAccountIdByPrefix(
  prefix: string
): Promise<string | null> {
  const db = supabaseAdmin();
  if (prefix.length === 36) {
    const { data } = await db
      .from('accounts')
      .select('id')
      .eq('id', prefix)
      .maybeSingle();
    return (data?.id as string) ?? null;
  }

  // O(1) indexed lookup via accounts.inbound_email_prefix (migration 137).
  const { data } = await db
    .from('accounts')
    .select('id')
    .eq('inbound_email_prefix', prefix.slice(0, 8))
    .limit(1)
    .maybeSingle();

  const id = (data?.id as string) ?? null;
  if (!id || !id.toLowerCase().startsWith(prefix)) {
    return null;
  }
  return id;
}

async function parseIncomingEmailPayload(
  request: Request
): Promise<ParsedInboundPayload | null> {
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';

  if (contentType.includes('application/json')) {
    const json = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!json) return null;
    return {
      to: String(json.to ?? json.recipient ?? json.OriginalRecipient ?? ''),
      from: String(json.from ?? json.sender ?? json.From ?? ''),
      subject: String(json.subject ?? json.Subject ?? ''),
      text: String(
        json.text ?? json.TextBody ?? json.html ?? json.HtmlBody ?? ''
      ),
    };
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) return null;
  return {
    to:
      formData.get('to')?.toString() ||
      formData.get('recipient')?.toString() ||
      '',
    from:
      formData.get('from')?.toString() ||
      formData.get('sender')?.toString() ||
      '',
    subject: formData.get('subject')?.toString() || '',
    text:
      formData.get('text')?.toString() ||
      formData.get('html')?.toString() ||
      '',
  };
}

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const queryToken = url.searchParams.get('token');
    const bearerToken = request.headers
      .get('authorization')
      ?.replace(/^Bearer\s+/i, '');
    const headerSecret = request.headers.get('x-webhook-secret');

    const inboundSecret = (await getPlatformInboundEmailConfig()).webhookSecret;
    const suppliedSecret = headerSecret || bearerToken || '';

    const secretMatched =
      Boolean(inboundSecret) &&
      Boolean(suppliedSecret) &&
      safeEqual(suppliedSecret, inboundSecret!);

    let accountId: string | null = null;

    if (!secretMatched) {
      const apiToken = queryToken || bearerToken;
      if (!apiToken || !looksLikeApiKey(apiToken)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const keyRow = await findActiveKeyByHash(hashApiKey(apiToken));
      if (!keyRow) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      if (!keyRow.scopes.includes('contacts:write')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      accountId = keyRow.account_id;
    }

    const payload = await parseIncomingEmailPayload(request);
    if (!payload) {
      return NextResponse.json({ error: 'Bad Request' }, { status: 400 });
    }

    if (!accountId) {
      const prefix = extractAccountPrefixFromRecipient(payload.to);
      if (!prefix) {
        return NextResponse.json(
          { error: 'Missing capture recipient address (leads+<id>@...)' },
          { status: 400 }
        );
      }
      accountId = await resolveAccountIdByPrefix(prefix);
      if (!accountId) {
        return NextResponse.json(
          { error: 'Unknown capture recipient account' },
          { status: 404 }
        );
      }
    }

    const db = supabaseAdmin();
    const subCheck = await checkAccountSubscriptionBlocked(db, accountId);
    if (subCheck?.blocked) {
      return NextResponse.json(
        {
          error: 'Account subscription is inactive or suspended.',
          code:
            subCheck.subscriptionStatus === 'trialing'
              ? 'trial_expired'
              : 'subscription_inactive',
        },
        { status: 402 }
      );
    }

    if (!payload.text && !payload.subject) {
      return NextResponse.json({ ok: true });
    }

    const event = await parseInboundEmailEvent(
      accountId,
      payload.subject,
      payload.text,
      payload.from
    );

    if (!event) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    if (event.kind === 'gmail_confirmation') {
      const { data: acc } = await db
        .from('accounts')
        .select('portal_connections')
        .eq('id', accountId)
        .maybeSingle();

      const currentConns =
        (acc?.portal_connections as Record<string, Record<string, unknown>>) ||
        {};
      await db
        .from('accounts')
        .update({
          portal_connections: {
            ...currentConns,
            Gmail: {
              ...(currentConns.Gmail || {}),
              gmail_verification: {
                confirmation_url: event.confirmationUrl,
                confirmation_code: event.confirmationCode,
                received_at: new Date().toISOString(),
              },
            },
          },
        })
        .eq('id', accountId);

      return NextResponse.json({
        ok: true,
        kind: 'gmail_confirmation',
      });
    }

    if (event.lead && event.lead.phone) {
      try {
        await ingestPortalLead({
          db,
          accountId,
          lead: event.lead,
        });
      } catch (err) {
        if (err instanceof ContactError) {
          console.warn('[inbound-email] Lead creation failed:', err.message);
          return NextResponse.json(
            { ok: true, warn: err.message },
            { status: 200 }
          );
        }
        throw err;
      }
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.error('[inbound-email] Error processing webhook:', err);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
