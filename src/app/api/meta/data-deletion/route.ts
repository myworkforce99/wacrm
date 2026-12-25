// ============================================================
// POST /api/meta/data-deletion
//
// Meta Platform Data Deletion Request Callback endpoint.
//
// When a Facebook / Instagram / WhatsApp Business user removes our
// app in their Meta settings and requests data deletion, Meta sends
// an HTTP POST with `signed_request` (`<base64url_sig>.<base64url_json>`).
//
// Contract (Meta Platform Terms):
//   1. Verify HMAC-SHA256 signature against `META_APP_SECRET`
//      (supports comma-separated multi-app secrets via `parseAppSecrets`).
//   2. Extract `user_id` from the decoded JSON payload.
//   3. Revoke/scrub matching `social_accounts` tokens (`access_token_enc`
//      cleared, `is_active = false`) and log an immutable tracking row
//      in `data_deletion_requests`.
//   4. Respond HTTP 200 with `{ url, confirmation_code }` pointing to the
//      public `/data-deletion?code=...` verification page.
// ============================================================

import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import {
  getPlatformBranding,
  getPlatformMetaConfig,
} from '@/lib/platform/config';
import { parseAppSecrets } from '@/lib/whatsapp/webhook-signature';

interface MetaSignedRequestPayload {
  user_id?: string;
  algorithm?: string;
  issued_at?: number;
}

function base64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

export function verifyMetaSignedRequest(
  signedRequest: string,
  rawAppSecret?: string | null
): MetaSignedRequestPayload | null {
  const secrets = parseAppSecrets(
    rawAppSecret !== undefined
      ? (rawAppSecret ?? undefined)
      : process.env.META_APP_SECRET
  );
  if (secrets.length === 0) {
    return null;
  }

  const dotIdx = signedRequest.indexOf('.');
  if (dotIdx <= 0 || dotIdx === signedRequest.length - 1) {
    return null;
  }

  const encodedSig = signedRequest.slice(0, dotIdx);
  const encodedPayload = signedRequest.slice(dotIdx + 1);

  let sigBytes: Buffer;
  let payload: MetaSignedRequestPayload;
  try {
    sigBytes = base64UrlToBuffer(encodedSig);
    const payloadJson = base64UrlToBuffer(encodedPayload).toString('utf8');
    payload = JSON.parse(payloadJson) as MetaSignedRequestPayload;
  } catch {
    return null;
  }

  if (payload.algorithm && payload.algorithm.toUpperCase() !== 'HMAC-SHA256') {
    return null;
  }

  let matched = false;
  for (const secret of secrets) {
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(encodedPayload)
      .digest();
    if (
      sigBytes.length === expectedSig.length &&
      crypto.timingSafeEqual(sigBytes, expectedSig)
    ) {
      matched = true;
    }
  }

  if (!matched) return null;
  return payload;
}

function generateConfirmationCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `DEL-${year}-${suffix}`;
}

export async function POST(request: Request) {
  const metaConfig = await getPlatformMetaConfig();
  const secrets = parseAppSecrets(metaConfig.appSecretRaw ?? undefined);
  if (secrets.length === 0) {
    console.error('[meta/data-deletion] META_APP_SECRET is not configured');
    return NextResponse.json(
      { error: 'Meta app secret is not configured' },
      { status: 500 }
    );
  }

  let signedRequest: string | null = null;
  const contentType = request.headers.get('content-type') || '';

  try {
    if (contentType.includes('application/json')) {
      const json = (await request.json()) as { signed_request?: unknown };
      if (typeof json.signed_request === 'string') {
        signedRequest = json.signed_request;
      }
    } else if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const raw = formData.get('signed_request');
      if (typeof raw === 'string') {
        signedRequest = raw;
      }
    } else {
      const rawBody = await request.text();
      const params = new URLSearchParams(rawBody);
      signedRequest = params.get('signed_request');
    }
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body' },
      { status: 400 }
    );
  }

  if (!signedRequest) {
    return NextResponse.json(
      { error: 'Missing signed_request parameter' },
      { status: 400 }
    );
  }

  const payload = verifyMetaSignedRequest(
    signedRequest,
    metaConfig.appSecretRaw
  );
  if (!payload || !payload.user_id || typeof payload.user_id !== 'string') {
    return NextResponse.json(
      { error: 'Invalid signed_request signature or payload' },
      { status: 403 }
    );
  }

  const metaUserId = payload.user_id.trim();
  const confirmationCode = generateConfirmationCode();
  const nowIso = new Date().toISOString();
  const admin = supabaseAdmin();

  let affectedAccounts = 0;

  try {
    const { data: matchingSocial, error: findErr } = await admin
      .from('social_accounts')
      .select('id, account_id')
      .eq('platform_user_id', metaUserId);

    if (
      !findErr &&
      Array.isArray(matchingSocial) &&
      matchingSocial.length > 0
    ) {
      affectedAccounts = matchingSocial.length;
      const { error: scrubErr } = await admin
        .from('social_accounts')
        .update({
          is_active: false,
          access_token_enc: '',
          token_expires_at: null,
        })
        .eq('platform_user_id', metaUserId);

      if (scrubErr) {
        console.error(
          '[meta/data-deletion] failed to scrub social_accounts:',
          scrubErr.message
        );
      }
    }

    const { error: logErr } = await admin
      .from('data_deletion_requests')
      .insert({
        confirmation_code: confirmationCode,
        platform: 'meta',
        platform_user_id: metaUserId,
        status: 'completed',
        affected_accounts: affectedAccounts,
        requested_at: nowIso,
        completed_at: nowIso,
      });

    if (logErr) {
      console.error(
        '[meta/data-deletion] failed to persist deletion request:',
        logErr.message
      );
    }
  } catch (err) {
    console.error('[meta/data-deletion] unexpected cleanup error:', err);
  }

  const brand = await getPlatformBranding();
  const statusUrl = `${brand.appSiteUrl}/data-deletion?code=${encodeURIComponent(
    confirmationCode
  )}`;

  return NextResponse.json(
    {
      url: statusUrl,
      confirmation_code: confirmationCode,
    },
    { status: 200 }
  );
}
