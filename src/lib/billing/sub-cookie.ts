/**
 * Edge-runtime-safe HMAC-SHA256 signing and verification for the
 * `wacrm_sub_check` billing cache cookie using Web Crypto (`crypto.subtle`).
 *
 * Cookie format: `<userId>:<status>:<timestampMs>:<sigHex>`
 *
 * Fail-closed design: if no signing secret is configured in the
 * environment, `signSubCheckCookie` returns `null` and
 * `verifySubCheckCookie` returns `{ valid: false }`, forcing the
 * middleware to query `accounts.subscription_status` from Supabase.
 */

export const SUB_CHECK_COOKIE_NAME = 'wacrm_sub_check';
export const SUB_CHECK_TTL_MS = 5 * 60 * 1000;

export const BLOCKED_SUBSCRIPTION_STATUSES = new Set([
  'canceled',
  'past_due',
  'paused',
]);

/**
 * Determine whether an account's subscription state blocks dashboard/API usage.
 * Blocks `canceled`, `past_due`, `paused`, and expired trials (`trialing`
 * whose `current_period_end` timestamp is strictly in the past).
 */
export function isSubscriptionBlocked(
  status: string | null | undefined,
  currentPeriodEnd: string | null | undefined,
  nowMs = Date.now()
): boolean {
  if (status && BLOCKED_SUBSCRIPTION_STATUSES.has(status)) {
    return true;
  }
  if (status === 'trialing' && currentPeriodEnd) {
    const endMs = Date.parse(currentPeriodEnd);
    if (Number.isFinite(endMs) && endMs < nowMs) {
      return true;
    }
  }
  return false;
}

const encoder = new TextEncoder();

function getCookieSecret(): string | null {
  const secret =
    process.env.BILLING_COOKIE_SECRET ||
    process.env.ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  return secret && secret.trim().length > 0 ? secret.trim() : null;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[a-f0-9]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const buf = new ArrayBuffer(hex.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function signSubCheckCookie(args: {
  userId: string;
  status: string;
  now?: number;
}): Promise<string | null> {
  const secret = getCookieSecret();
  if (!secret) return null;

  const timestamp = args.now ?? Date.now();
  const payload = `${args.userId}:${args.status}:${timestamp}`;
  const key = await importHmacKey(secret);
  const sigBuffer = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(payload)
  );
  const sigHex = bytesToHex(new Uint8Array(sigBuffer));
  return `${payload}:${sigHex}`;
}

export async function verifySubCheckCookie(args: {
  cookieValue: string | undefined;
  expectedUserId: string;
  now?: number;
}): Promise<{ valid: true; status: string } | { valid: false }> {
  const { cookieValue, expectedUserId } = args;
  if (!cookieValue) return { valid: false };

  const secret = getCookieSecret();
  if (!secret) return { valid: false };

  const parts = cookieValue.split(':');
  if (parts.length !== 4) return { valid: false };

  const [cookieUserId, cookieStatus, cookieTimeStr, sigHex] = parts;
  if (
    !cookieUserId ||
    !cookieStatus ||
    !/^\d+$/.test(cookieTimeStr) ||
    !sigHex
  ) {
    return { valid: false };
  }

  if (cookieUserId !== expectedUserId) {
    return { valid: false };
  }

  const cookieTime = Number(cookieTimeStr);
  const now = args.now ?? Date.now();
  if (
    !Number.isFinite(cookieTime) ||
    cookieTime > now ||
    now - cookieTime >= SUB_CHECK_TTL_MS
  ) {
    return { valid: false };
  }

  const sigBytes = hexToBytes(sigHex);
  if (!sigBytes) return { valid: false };

  const payload = `${cookieUserId}:${cookieStatus}:${cookieTimeStr}`;
  const key = await importHmacKey(secret);
  const isValidSig = await globalThis.crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    encoder.encode(payload)
  );

  if (!isValidSig) {
    return { valid: false };
  }

  return { valid: true, status: cookieStatus };
}
