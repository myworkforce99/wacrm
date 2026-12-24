import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { NextResponse } from 'next/server';
import { encryptToken } from '@/lib/social/encryption';
import { subscribePageToLeadgen } from '@/lib/social/meta-api';
import type { SocialOAuthPlatform } from '@/lib/social/oauth-state';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import type { createClient } from '@/lib/supabase/server';

export const SOCIAL_OAUTH_PENDING_PAGES_COOKIE = 'social_oauth_pending_pages';
export const SOCIAL_OAUTH_PENDING_PAGES_TTL_MS = 10 * 60 * 1000;

export interface PendingPageCandidate {
  id: string;
  name: string;
  accessToken: string;
  avatarUrl: string | null;
}

export interface PendingPagesPayload {
  platform: SocialOAuthPlatform;
  dbPlatform: 'instagram' | 'facebook';
  isLeadAds: boolean;
  accountId: string;
  userId: string;
  tokenExpiresAt: string | null;
  iat: number;
  candidates: PendingPageCandidate[];
}

function getCookieCipherKey(): Buffer {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret) {
    throw new Error('ENCRYPTION_KEY is not configured');
  }
  return crypto.createHash('sha256').update(secret).digest();
}

export function encodePendingPagesCookie(payload: PendingPagesPayload): string {
  const key = getCookieCipherKey();
  const compressed = zlib.deflateRawSync(
    Buffer.from(JSON.stringify(payload), 'utf8')
  );
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${encrypted.toString('base64url')}.${tag.toString('base64url')}`;
}

export function decodePendingPagesCookie(
  rawCookie: string | undefined,
  auth: { userId: string; accountId: string; now?: number }
): PendingPagesPayload | null {
  if (!rawCookie) return null;
  const parts = rawCookie.split('.');
  if (parts.length !== 3) return null;

  try {
    const key = getCookieCipherKey();
    const iv = Buffer.from(parts[0], 'base64url');
    const encrypted = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const compressed = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    const parsed = JSON.parse(
      zlib.inflateRawSync(compressed).toString('utf8')
    ) as PendingPagesPayload;

    if (
      !parsed ||
      parsed.userId !== auth.userId ||
      parsed.accountId !== auth.accountId ||
      !Array.isArray(parsed.candidates) ||
      parsed.candidates.length === 0 ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }

    const now = auth.now ?? Date.now();
    if (
      parsed.iat > now + 5_000 ||
      now - parsed.iat > SOCIAL_OAUTH_PENDING_PAGES_TTL_MS
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingPagesCookie(response: NextResponse): NextResponse {
  response.cookies.set(SOCIAL_OAUTH_PENDING_PAGES_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function signSelectionId(selectionId: string): string {
  const key = getCookieCipherKey();
  return crypto
    .createHmac('sha256', key)
    .update(`social-pending:${selectionId}`)
    .digest('base64url');
}

function parseSelectionCookieToken(
  rawCookie: string | undefined
): string | null {
  if (!rawCookie) return null;
  const parts = rawCookie.split('.');
  if (parts.length !== 2) return null;
  const [selectionId, sig] = parts;
  if (!UUID_RE.test(selectionId) || !sig) return null;
  try {
    const expected = signSelectionId(selectionId);
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return selectionId;
  } catch {
    return null;
  }
}

/**
 * Persist multi-page OAuth candidates server-side in
 * `social_oauth_pending_selections` (encrypted with AES-256-GCM) and
 * return a compact HMAC-signed `<uuid>.<sig>` cookie reference (~90 bytes)
 * so 5+ Facebook/Instagram pages never exceed the 4 KB browser cookie limit.
 */
export async function savePendingPageSelection(
  payload: PendingPagesPayload
): Promise<string> {
  const encryptedPayload = encodePendingPagesCookie(payload);
  try {
    const admin = supabaseAdmin();
    if (typeof admin?.from === 'function') {
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(
        payload.iat + SOCIAL_OAUTH_PENDING_PAGES_TTL_MS
      ).toISOString();

      // Best-effort opportunistic purge of expired rows
      void admin
        .from('social_oauth_pending_selections')
        .delete()
        .lt('expires_at', nowIso);

      const { data, error } = await admin
        .from('social_oauth_pending_selections')
        .insert({
          account_id: payload.accountId,
          user_id: payload.userId,
          payload_enc: encryptedPayload,
          expires_at: expiresAt,
        })
        .select('id')
        .single();

      if (!error && data?.id) {
        const id = data.id as string;
        return `${id}.${signSelectionId(id)}`;
      }
      if (error) {
        console.error(
          '[social/oauth] Failed to persist pending page selection:',
          error.message
        );
      }
    }
  } catch (err) {
    console.warn(
      '[social/oauth] Pending page store unavailable, using cookie fallback:',
      err instanceof Error ? err.message : err
    );
  }
  // Fallback when DB table isn't configured/mocked in isolated unit tests
  return encryptedPayload;
}

/**
 * Load pending multi-page OAuth candidates from either a compact
 * `<uuid>.<sig>` server-side reference or a legacy 3-part encrypted cookie.
 */
export async function loadPendingPageSelection(
  rawCookie: string | undefined,
  auth: { userId: string; accountId: string; now?: number }
): Promise<{
  payload: PendingPagesPayload;
  selectionId: string | null;
} | null> {
  if (!rawCookie) return null;

  const selectionId = parseSelectionCookieToken(rawCookie);
  if (selectionId) {
    const admin = supabaseAdmin();
    if (typeof admin?.from !== 'function') return null;

    const { data, error } = await admin
      .from('social_oauth_pending_selections')
      .select('payload_enc, expires_at')
      .eq('id', selectionId)
      .eq('user_id', auth.userId)
      .eq('account_id', auth.accountId)
      .maybeSingle();

    if (error || !data?.payload_enc) return null;
    const now = auth.now ?? Date.now();
    if (data.expires_at && Date.parse(data.expires_at as string) < now) {
      return null;
    }

    const decoded = decodePendingPagesCookie(data.payload_enc as string, auth);
    return decoded ? { payload: decoded, selectionId } : null;
  }

  const legacy = decodePendingPagesCookie(rawCookie, auth);
  return legacy ? { payload: legacy, selectionId: null } : null;
}

/**
 * Remove a consumed or cancelled server-side pending page selection row.
 */
export async function deletePendingPageSelection(
  rawCookie: string | undefined,
  auth: { userId: string; accountId: string }
): Promise<void> {
  const selectionId = parseSelectionCookieToken(rawCookie);
  if (!selectionId) return;
  const admin = supabaseAdmin();
  if (typeof admin?.from !== 'function') return;
  await admin
    .from('social_oauth_pending_selections')
    .delete()
    .eq('id', selectionId)
    .eq('user_id', auth.userId)
    .eq('account_id', auth.accountId);
}

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function persistConnectedSocialAccount(args: {
  db: ServerSupabase;
  accountId: string;
  dbPlatform: 'instagram' | 'facebook';
  isLeadAds: boolean;
  candidate: PendingPageCandidate;
  tokenExpiresAt: string | null;
}): Promise<
  | { ok: true }
  | { ok: false; error: 'leadgen_subscribe_failed' | 'db_save_failed' }
> {
  const { db, accountId, dbPlatform, isLeadAds, candidate, tokenExpiresAt } =
    args;

  if (isLeadAds && candidate.accessToken) {
    const subResult = await subscribePageToLeadgen({
      pageId: candidate.id,
      pageAccessToken: candidate.accessToken,
    });
    if (!subResult.success) {
      console.error(
        '[social/oauth] Leadgen webhook subscribe failed:',
        subResult.error
      );
      return { ok: false, error: 'leadgen_subscribe_failed' };
    }
  }

  const tokenEncrypted = encryptToken(candidate.accessToken);
  const { error } = await db.from('social_accounts').upsert(
    {
      account_id: accountId,
      platform: dbPlatform,
      display_name: candidate.name,
      platform_user_id: candidate.id,
      access_token_enc: tokenEncrypted,
      token_expires_at: tokenExpiresAt,
      avatar_url: candidate.avatarUrl,
      is_active: true,
    },
    { onConflict: 'account_id,platform', ignoreDuplicates: false }
  );

  if (error) {
    console.error('[social/oauth] DB save failed:', error);
    return { ok: false, error: 'db_save_failed' };
  }

  if (isLeadAds) {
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
          MetaLeadAds: {
            ...(currentConns.MetaLeadAds || {}),
            connected: true,
            connected_at: new Date().toISOString(),
            page_id: candidate.id,
            page_name: candidate.name,
          },
        },
      })
      .eq('id', accountId);
  }

  return { ok: true };
}
