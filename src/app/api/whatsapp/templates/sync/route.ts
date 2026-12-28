import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { decrypt } from '@/lib/whatsapp/encryption';
import {
  MetaTemplateSyncError,
  syncMetaTemplatesToAccount,
} from '@/lib/whatsapp/templates-provision';

/**
 * Sync message templates from Meta -> local message_templates table.
 *
 * The local catalog stores Meta's status enum verbatim (APPROVED /
 * PENDING / REJECTED / PAUSED / DISABLED / IN_APPEAL / PENDING_DELETION)
 * so the edit / resubmit / delete flows can distinguish recoverable
 * states (PAUSED) from terminal ones (DISABLED) and so webhook events
 * land 1:1 without a translation table.
 *
 * Locally-created templates (no Meta counterpart) are NOT deleted —
 * they remain visible so the user can notice drift and clean up.
 */
export async function POST() {
  try {
    const { supabase, accountId, userId } = await requireRole('admin');

    const { data: config, error: configError } = await supabase
      .from('whatsapp_config')
      .select('*')
      .eq('account_id', accountId)
      .single();

    if (configError || !config) {
      return NextResponse.json(
        {
          error:
            'WhatsApp not configured. Connect your WhatsApp Business account in Settings first.',
        },
        { status: 400 }
      );
    }

    if (!config.waba_id) {
      return NextResponse.json(
        {
          error:
            'WABA (WhatsApp Business Account) ID missing. Re-connect your account in Settings.',
        },
        { status: 400 }
      );
    }

    const accessToken = decrypt(config.access_token);
    const result = await syncMetaTemplatesToAccount({
      supabase,
      accountId,
      userId,
      wabaId: config.waba_id,
      accessToken,
    });

    return NextResponse.json({
      success: result.success,
      total: result.total,
      inserted: result.inserted,
      updated: result.updated,
      deleted: result.deleted,
      errors: result.errors,
      truncated: result.truncated,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    if (error instanceof MetaTemplateSyncError) {
      return NextResponse.json(
        {
          error: error.message,
          ...(error.meta ? { meta: error.meta } : {}),
        },
        { status: error.status }
      );
    }
    console.error('Error syncing WhatsApp templates:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to sync templates',
      },
      { status: 500 }
    );
  }
}
