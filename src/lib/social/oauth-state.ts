import crypto from 'crypto';

export const SOCIAL_OAUTH_STATE_COOKIE = 'social_oauth_state';
export const SOCIAL_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export type SocialOAuthPlatform = 'instagram' | 'facebook' | 'lead_ads';

interface SocialOAuthStatePayload {
  platform: SocialOAuthPlatform;
  nonce: string;
  uid: string;
  aid: string;
  iat: number;
}

function getSigningSecret(): string {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret) {
    throw new Error('ENCRYPTION_KEY is not configured');
  }
  return secret;
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('hex');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isSocialOAuthPlatform(
  value: string
): value is SocialOAuthPlatform {
  return value === 'instagram' || value === 'facebook' || value === 'lead_ads';
}

/**
 * Create a CSPRNG nonce + HMAC-SHA256 signed OAuth `state` bound to the
 * authenticated user's session (`userId` + `accountId`) and stored alongside
 * an HttpOnly double-submit cookie to defeat login/connect CSRF attacks.
 */
export function createSocialOAuthState(args: {
  platform: SocialOAuthPlatform;
  userId: string;
  accountId: string;
  now?: number;
}): { state: string; nonce: string } {
  const secret = getSigningSecret();
  const nonce = crypto.randomBytes(32).toString('hex');
  const payload: SocialOAuthStatePayload = {
    platform: args.platform,
    nonce,
    uid: args.userId,
    aid: args.accountId,
    iat: args.now ?? Date.now(),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = signPayload(payloadB64, secret);
  return {
    state: `${payloadB64}.${sig}`,
    nonce,
  };
}

/**
 * Verify the Meta OAuth callback `state` parameter against:
 *  1. HMAC-SHA256 signature (ENCRYPTION_KEY)
 *  2. Authenticated caller's userId + accountId
 *  3. HttpOnly double-submit nonce cookie (constant-time comparison)
 *  4. 10-minute issuance window (no future timestamps or expired states)
 */
export function verifySocialOAuthState(args: {
  rawState: string | null;
  cookieNonce: string | undefined;
  userId: string;
  accountId: string;
  now?: number;
}): { valid: true; platform: SocialOAuthPlatform } | { valid: false } {
  const { rawState, cookieNonce, userId, accountId } = args;
  if (!rawState || !cookieNonce) return { valid: false };

  const dotIdx = rawState.indexOf('.');
  if (dotIdx <= 0 || dotIdx === rawState.length - 1) {
    return { valid: false };
  }

  const payloadB64 = rawState.slice(0, dotIdx);
  const sig = rawState.slice(dotIdx + 1);

  let secret: string;
  try {
    secret = getSigningSecret();
  } catch {
    return { valid: false };
  }

  const expectedSig = signPayload(payloadB64, secret);
  if (!timingSafeEqualStr(sig, expectedSig)) {
    return { valid: false };
  }

  let parsed: Partial<SocialOAuthStatePayload>;
  try {
    parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<SocialOAuthStatePayload>;
  } catch {
    return { valid: false };
  }

  if (
    !parsed ||
    !parsed.platform ||
    !isSocialOAuthPlatform(parsed.platform) ||
    typeof parsed.nonce !== 'string' ||
    !parsed.nonce ||
    parsed.uid !== userId ||
    parsed.aid !== accountId ||
    typeof parsed.iat !== 'number' ||
    !Number.isFinite(parsed.iat)
  ) {
    return { valid: false };
  }

  const now = args.now ?? Date.now();
  if (
    parsed.iat > now + 5_000 ||
    now - parsed.iat > SOCIAL_OAUTH_STATE_TTL_MS
  ) {
    return { valid: false };
  }

  if (!timingSafeEqualStr(cookieNonce, parsed.nonce)) {
    return { valid: false };
  }

  return { valid: true, platform: parsed.platform };
}
