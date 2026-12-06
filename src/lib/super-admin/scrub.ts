// ============================================================
// Super Admin defensive secret scrubbing & UTC date helpers.
//
// Diagnostic exports (?export=1) and 360-degree snapshots must NEVER
// expose decrypted tokens, secrets, password hashes, API key hashes,
// or encrypted token blobs. Every leaf/scalar field matching a
// sensitive secret pattern is redacted recursively before serialization,
// while safe metadata flags (`has_access_token`, `api_keys`, `key_prefix`)
// remain intact.
// ============================================================

const SENSITIVE_KEY_PATTERN =
  /^(.*_)?(access_token(_enc)?|verify_token|refresh_token|id_token|auth_token|bearer_token|session_token|pin_enc|key_hash|token_hash|password(_hash)?|webhook_secret|signing_secret|client_secret|app_secret|private_key|api_key|secret|token|authorization|cookie)$/i;

const SENSITIVE_CAMEL_CASE_PATTERN =
  /^(accessToken|verifyToken|refreshToken|idToken|authToken|bearerToken|sessionToken|pinEnc|keyHash|tokenHash|passwordHash|webhookSecret|signingSecret|clientSecret|appSecret|privateKey|apiKey)$|[a-z0-9](AccessToken|VerifyToken|RefreshToken|IdToken|AuthToken|BearerToken|SessionToken|PinEnc|KeyHash|TokenHash|Password|PasswordHash|WebhookSecret|SigningSecret|ClientSecret|AppSecret|PrivateKey|ApiKey|Secret|Token)$/;

/**
 * Recursively clone an arbitrary JSON-compatible value while redacting
 * any property whose key matches a sensitive secret pattern (preserving
 * safe boolean presence flags like `has_access_token` and container arrays
 * like `api_keys` whose items are recursively scrubbed).
 */
export function scrubSecrets<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubSecrets(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const isSafePresenceFlag =
        typeof v === 'boolean' && /^(has_|has[A-Z])/.test(k);
      if (
        !isSafePresenceFlag &&
        (SENSITIVE_KEY_PATTERN.test(k) || SENSITIVE_CAMEL_CASE_PATTERN.test(k))
      ) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = scrubSecrets(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Return an inclusive, chronological list of `days` UTC date keys
 * (`YYYY-MM-DD`) ending on `now`'s UTC calendar date.
 */
export function utcDayKeys(days: number, now: Date = new Date()): string[] {
  const count = Math.max(1, Math.floor(days));
  const endUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(endUtc - i * 86_400_000);
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

/**
 * Return the UTC start-of-day Date `days - 1` days before `now`'s UTC date,
 * matching `utcDayKeys(days, now)[0]`.
 */
export function utcDaysAgoStart(days: number, now: Date = new Date()): Date {
  const count = Math.max(1, Math.floor(days));
  const endUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  return new Date(endUtc - (count - 1) * 86_400_000);
}
