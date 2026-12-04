import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { generateApiKey } from '@/lib/api-keys/keys';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';

/**
 * Mint a scoped `contacts:write` API key for a portal integration and
 * persist its non-secret prefix inside `accounts.portal_connections[portal]`.
 * Plaintext key is returned once so the user can copy their full webhook URL.
 */
export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');

    const limit = checkRateLimit(
      `admin:portalKeyCreate:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as {
      portal?: unknown;
    } | null;

    const portal =
      typeof body?.portal === 'string' && body.portal.trim()
        ? body.portal.trim()
        : 'CustomWebhooks';

    const { plaintext, hash, prefix } = generateApiKey();
    const keyName = `Portal Integration (${portal})`;

    const { error: keyErr } = await ctx.supabase.from('api_keys').insert({
      account_id: ctx.accountId,
      created_by: ctx.userId,
      name: keyName,
      key_prefix: prefix,
      key_hash: hash,
      scopes: ['contacts:write'],
    });

    if (keyErr) {
      console.error('[portal-connections/key] api_keys insert error:', keyErr);
      return NextResponse.json(
        { error: 'Failed to generate portal webhook key' },
        { status: 500 }
      );
    }

    const currentConnections = ctx.account.portal_connections || {};
    const updatedConnections = {
      ...currentConnections,
      [portal]: {
        ...(currentConnections[portal] || {}),
        key_prefix: prefix,
      },
    };

    await ctx.supabase
      .from('accounts')
      .update({ portal_connections: updatedConnections })
      .eq('id', ctx.accountId);

    return NextResponse.json({
      apiKey: plaintext,
      prefix,
      portal,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
