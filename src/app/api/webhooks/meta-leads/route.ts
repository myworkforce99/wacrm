import { NextResponse, after } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { verifyMetaWebhookSignature } from '@/lib/whatsapp/webhook-signature';
import { getPlatformMetaConfig } from '@/lib/platform/config';
import { decrypt } from '@/lib/whatsapp/encryption';
import { decryptToken } from '@/lib/social/encryption';
import { fetchMetaLeadDetails } from '@/lib/social/meta-api';
import { normalizePortalPayload } from '@/lib/schemas/portal-lead';
import { ingestPortalLead } from '@/lib/integrations/ingest-lead';
import { checkAccountSubscriptionBlocked } from '@/lib/billing/entitlements';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

interface MetaLeadgenChange {
  field: string;
  value?: {
    leadgen_id?: string | number;
    page_id?: string | number;
    form_id?: string | number;
    ad_id?: string | number;
  };
}

interface MetaLeadgenEntry {
  id: string;
  changes?: MetaLeadgenChange[];
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const challenge = searchParams.get('hub.challenge');
  const verifyToken = searchParams.get('hub.verify_token');

  if (mode !== 'subscribe' || !challenge || !verifyToken) {
    return NextResponse.json(
      { error: 'Missing verification parameters' },
      { status: 400 }
    );
  }

  const { leadsVerifyToken: envToken } = await getPlatformMetaConfig();
  if (envToken && safeEqual(verifyToken, envToken)) {
    return new NextResponse(challenge, { status: 200 });
  }

  // Fallback: check decrypted account whatsapp_config verify tokens
  // (encrypted at rest using AES-256-GCM in whatsapp_config).
  const db = supabaseAdmin();
  const { data: configs } = await db
    .from('whatsapp_config')
    .select('verify_token');
  let matched = false;
  for (const config of (configs ?? []) as Array<{
    verify_token?: string | null;
  }>) {
    if (!config.verify_token) continue;
    try {
      if (safeEqual(decrypt(config.verify_token), verifyToken)) {
        matched = true;
        break;
      }
    } catch {
      // Malformed / wrong-key token row — skip and keep checking.
    }
  }

  if (matched) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');
  const { appSecretRaw } = await getPlatformMetaConfig();

  if (!verifyMetaWebhookSignature(rawBody, signature, appSecretRaw)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let body: { object?: string; entry?: MetaLeadgenEntry[] };
  try {
    body = JSON.parse(rawBody) as {
      object?: string;
      entry?: MetaLeadgenEntry[];
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (body.object === 'page' && Array.isArray(body.entry)) {
    const entries = body.entry;
    after(async () => {
      await processLeadgenEntries(entries);
    });
  }

  return NextResponse.json({ status: 'ok' }, { status: 200 });
}

export async function processLeadgenEntries(
  entries: MetaLeadgenEntry[]
): Promise<void> {
  const db = supabaseAdmin();

  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'leadgen') continue;

      const leadgenId = change.value?.leadgen_id
        ? String(change.value.leadgen_id)
        : null;
      const pageId = change.value?.page_id
        ? String(change.value.page_id)
        : entry.id;

      if (!leadgenId || !pageId) continue;

      const { data: socialAccounts, error } = await db
        .from('social_accounts')
        .select('account_id, access_token_enc')
        .eq('platform', 'facebook')
        .eq('platform_user_id', pageId)
        .eq('is_active', true);

      if (error) {
        console.error(
          '[meta-leads] DB error looking up Facebook page connection:',
          error
        );
        continue;
      }

      if (!socialAccounts || socialAccounts.length === 0) {
        console.warn(
          '[meta-leads] No active Facebook page connection for page_id:',
          pageId
        );
        continue;
      }

      if (socialAccounts.length > 1) {
        console.error(
          '[meta-leads] Ambiguous multi-account Facebook page binding; skipping lead to prevent cross-tenant leakage:',
          {
            pageId,
            leadgenId,
            accountCount: socialAccounts.length,
          }
        );
        continue;
      }

      const socialAccount = socialAccounts[0];
      const accountId = socialAccount.account_id as string;

      const subCheck = await checkAccountSubscriptionBlocked(db, accountId);
      if (subCheck?.blocked) {
        console.warn(
          '[meta-leads] Skipping leadgen for blocked account:',
          accountId
        );
        continue;
      }

      let accessToken: string;
      try {
        accessToken = decryptToken(socialAccount.access_token_enc as string);
      } catch (err) {
        console.error('[meta-leads] Failed to decrypt page token:', err);
        continue;
      }

      const leadDetails = await fetchMetaLeadDetails({
        leadgenId,
        accessToken,
      });
      if (!leadDetails?.phone_number) {
        console.warn('[meta-leads] Lead missing phone_number:', leadgenId);
        continue;
      }

      try {
        const normalized = normalizePortalPayload('MetaLeadAds', {
          ...leadDetails,
          form_id:
            leadDetails.form_id ??
            (change.value?.form_id ? String(change.value.form_id) : undefined),
        });
        await ingestPortalLead({
          db,
          accountId: socialAccount.account_id as string,
          lead: normalized,
          portalConnectionKey: 'MetaLeadAds',
        });
      } catch (err) {
        console.error('[meta-leads] Failed to ingest leadgen:', leadgenId, err);
      }
    }
  }
}
