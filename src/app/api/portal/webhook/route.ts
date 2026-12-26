import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { findActiveKeyByHash } from '@/lib/api-keys/store';
import { hashApiKey, looksLikeApiKey } from '@/lib/api-keys/keys';
import { getCurrentAccount } from '@/lib/auth/account';
import { normalizePortalPayload } from '@/lib/schemas/portal-lead';
import { ingestPortalLead } from '@/lib/integrations/ingest-lead';
import { checkAccountSubscriptionBlocked } from '@/lib/billing/entitlements';

async function resolveWebhookAccountId(
  request: Request
): Promise<string | null> {
  const url = new URL(request.url);
  const token =
    url.searchParams.get('token') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  if (token && looksLikeApiKey(token)) {
    const keyRow = await findActiveKeyByHash(hashApiKey(token));
    if (!keyRow || !keyRow.scopes.includes('contacts:write')) {
      return null;
    }
    return keyRow.account_id;
  }

  // Allow authenticated CRM session for testing
  const sessionAccount = await getCurrentAccount().catch(() => null);
  return sessionAccount?.accountId ?? null;
}

async function handlePortalLeadRequest(
  request: Request,
  rawBody: Record<string, unknown> | null
) {
  try {
    const accountId = await resolveWebhookAccountId(request);
    if (!accountId) {
      return NextResponse.json(
        { error: 'Unauthorized: valid API key or session required' },
        { status: 401 }
      );
    }

    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return NextResponse.json(
        { error: 'Request body must be a JSON object' },
        { status: 400 }
      );
    }

    const url = new URL(request.url);
    const sourceParam =
      url.searchParams.get('source') ||
      (typeof rawBody.source === 'string' ? rawBody.source : 'Generic');

    let normalized;
    try {
      normalized = normalizePortalPayload(sourceParam, rawBody);
    } catch (err) {
      return NextResponse.json(
        { error: 'Invalid portal lead payload', details: err },
        { status: 400 }
      );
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

    const result = await ingestPortalLead({
      db,
      accountId,
      lead: normalized,
    });

    return NextResponse.json(
      {
        success: true,
        contact_id: result.contactId,
        conversation_id: result.conversationId,
        created: result.created,
        source: result.source,
      },
      { status: result.created ? 201 : 200 }
    );
  } catch (err) {
    console.error('[api/portal/webhook] error:', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

async function parsePostBody(
  request: Request
): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';

  if (contentType.includes('application/x-www-form-urlencoded')) {
    const rawText = await request.text().catch(() => '');
    if (!rawText) return null;
    const params = new URLSearchParams(rawText);
    const obj: Record<string, unknown> = {};
    for (const [k, v] of params.entries()) {
      obj[k] = v;
    }
    return obj;
  }

  return (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
}

export async function POST(request: Request) {
  const body = await parsePostBody(request);
  return handlePortalLeadRequest(request, body);
}

/**
 * Some Indian portals (such as MagicBricks callback integrations) send lead
 * parameters as GET query parameters instead of a JSON POST body.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const queryPayload: Record<string, unknown> = {};
  for (const [k, v] of url.searchParams.entries()) {
    if (k === 'token' || k === 'source') continue;
    queryPayload[k] = v;
  }
  return handlePortalLeadRequest(
    request,
    Object.keys(queryPayload).length > 0 ? queryPayload : null
  );
}
