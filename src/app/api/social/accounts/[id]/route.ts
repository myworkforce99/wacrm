import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { canConnectSocialAccount } from '@/lib/auth/roles';
import { createClient } from '@/lib/supabase/server';
import { recordAuditLog } from '@/lib/audit/log';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { role, accountId, userId } = await getCurrentAccount();
    if (!canConnectSocialAccount(role)) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'MISSING_ID' }, { status: 400 });
    }

    const db = await createClient();
    const { data: disconnected, error } = await db
      .from('social_accounts')
      .update({ is_active: false })
      .eq('id', id)
      .eq('account_id', accountId)
      .select('id, platform')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (disconnected?.platform === 'facebook') {
      const { data: acc } = await db
        .from('accounts')
        .select('portal_connections')
        .eq('id', accountId)
        .maybeSingle();
      const portalConnections = (acc?.portal_connections ?? null) as Record<
        string,
        Record<string, unknown>
      > | null;
      if (portalConnections?.MetaLeadAds?.connected) {
        await db
          .from('accounts')
          .update({
            portal_connections: {
              ...portalConnections,
              MetaLeadAds: {
                ...portalConnections.MetaLeadAds,
                connected: false,
              },
            },
          })
          .eq('id', accountId);
      }
    }

    await recordAuditLog({
      accountId,
      actorUserId: userId,
      action: 'social_account.disconnected',
      entityType: 'social_account',
      entityId: id,
      request,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unauthorized' },
      { status: 401 }
    );
  }
}
