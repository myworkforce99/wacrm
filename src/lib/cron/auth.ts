import { timingSafeEqual } from 'node:crypto';

/**
 * Validates request authorization for cron handlers.
 * Supports both:
 * 1. Native Vercel Cron: `Authorization: Bearer <CRON_SECRET>`
 * 2. Custom header / external pingers: `x-cron-secret: <AUTOMATION_CRON_SECRET>`
 *
 * Checks against both `CRON_SECRET` and `AUTOMATION_CRON_SECRET` env vars.
 */
export function verifyCronAuth(request: Request): boolean {
  const secrets = [
    process.env.CRON_SECRET,
    process.env.AUTOMATION_CRON_SECRET,
  ].filter((s): s is string => Boolean(s && s.length > 0));

  if (secrets.length === 0) {
    return false;
  }

  // 1. Check Bearer token from Authorization header (Vercel Cron standard)
  const authHeader = request.headers.get('authorization') || '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearerToken = bearerMatch ? bearerMatch[1].trim() : null;

  // 2. Check x-cron-secret header (External pingers / manual curls)
  const xCronSecret = request.headers.get('x-cron-secret')?.trim() || null;

  const candidates = [bearerToken, xCronSecret].filter((c): c is string =>
    Boolean(c && c.length > 0)
  );

  if (candidates.length === 0) {
    return false;
  }

  for (const candidate of candidates) {
    const candidateBuf = Buffer.from(candidate);
    for (const secret of secrets) {
      const secretBuf = Buffer.from(secret);
      if (
        candidateBuf.length === secretBuf.length &&
        timingSafeEqual(candidateBuf, secretBuf)
      ) {
        return true;
      }
    }
  }

  return false;
}
