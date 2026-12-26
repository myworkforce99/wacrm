import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { decrypt } from '@/lib/whatsapp/encryption';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import {
  seedStarterTemplatesForAccount,
  syncMetaTemplatesToAccount,
} from '@/lib/whatsapp/templates-provision';
import { getPlatformMetaConfig } from '@/lib/platform/config';

/**
 * Idempotently sync existing Meta templates (when connected) and submit any
 * missing starter templates from STARTER_TEMPLATES for Meta approval.
 */
export async function POST() {
  try {
    const { supabase, accountId, userId } = await requireRole('admin');

    const rateLimit = checkRateLimit(
      `whatsapp:seed-starters:${userId}`,
      RATE_LIMITS.adminAction
    );
    if (!rateLimit.success) {
      return rateLimitResponse(rateLimit);
    }

    const dryRun = (await getPlatformMetaConfig()).whatsappTemplatesDryRun;

    let wabaId = 'dry-run-waba';
    let accessToken = 'dry-run-token';

    if (!dryRun) {
      const { data: config, error: configError } = await supabase
        .from('whatsapp_config')
        .select('waba_id, access_token')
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

      wabaId = config.waba_id;
      accessToken = decrypt(config.access_token);

      // Sync existing Meta templates first so we never re-submit a starter
      // template that already exists on Meta under this WABA.
      try {
        await syncMetaTemplatesToAccount({
          supabase,
          accountId,
          userId,
          wabaId,
          accessToken,
        });
      } catch (syncErr) {
        console.warn(
          '[seed-starters] Pre-sync warning (continuing to seed):',
          syncErr
        );
      }
    }

    const result = await seedStarterTemplatesForAccount({
      supabase,
      accountId,
      userId,
      wabaId,
      accessToken,
      dryRun,
    });

    return NextResponse.json({
      success: result.failed.length === 0,
      submitted: result.submitted,
      skipped: result.skipped,
      failed: result.failed,
      dry_run: dryRun,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    console.error('[seed-starters] Error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to install starter templates.',
      },
      { status: 500 }
    );
  }
}
