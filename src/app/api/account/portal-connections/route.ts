import { NextResponse } from 'next/server';
import {
  requireRole,
  getCurrentAccount,
  toErrorResponse,
} from '@/lib/auth/account';
import { getPlatformInboundEmailConfig } from '@/lib/platform/config';

function sanitizePortalEntry(entry: Record<string, unknown> | undefined) {
  if (!entry) return {};
  const { api_key: legacyKey, ...rest } = entry;
  return {
    ...rest,
    ...(typeof legacyKey === 'string' && legacyKey.length > 0
      ? { has_key: true }
      : {}),
  };
}

function sanitizePortalConnections(
  connections: Record<string, Record<string, unknown>>
) {
  const sanitized: Record<string, Record<string, unknown>> = {};
  for (const [portal, entry] of Object.entries(connections)) {
    sanitized[portal] = sanitizePortalEntry(entry);
  }
  return sanitized;
}

export async function GET() {
  try {
    const ctx = await getCurrentAccount();

    const inboundCfg = await getPlatformInboundEmailConfig();
    const domain = inboundCfg.domain || 'capture.example.com';
    const capture_email = `leads+${ctx.accountId.slice(0, 8)}@${domain}`;

    return NextResponse.json({
      portal_connections: sanitizePortalConnections(
        (ctx.account.portal_connections || {}) as Record<
          string,
          Record<string, unknown>
        >
      ),
      capture_email,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin');

    const body = (await request.json().catch(() => null)) as {
      portal?: string;
      connected?: boolean;
    } | null;

    if (
      !body ||
      typeof body.portal !== 'string' ||
      typeof body.connected !== 'boolean'
    ) {
      return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
    }

    const { portal, connected } = body;
    const currentConnections = sanitizePortalConnections(
      (ctx.account.portal_connections || {}) as Record<
        string,
        Record<string, unknown>
      >
    );

    const updatedConnections = {
      ...currentConnections,
      [portal]: {
        ...currentConnections[portal],
        connected,
        connected_at: new Date().toISOString(),
      },
    };

    const { data, error } = await ctx.supabase
      .from('accounts')
      .update({ portal_connections: updatedConnections })
      .eq('id', ctx.accountId)
      .select('portal_connections')
      .single();

    if (error) {
      console.error(
        '[PATCH /api/account/portal-connections] update error:',
        error
      );
      return NextResponse.json(
        { error: 'Failed to update portal connections' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      portal_connections: sanitizePortalConnections(
        (data.portal_connections || {}) as Record<
          string,
          Record<string, unknown>
        >
      ),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
