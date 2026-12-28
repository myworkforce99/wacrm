import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';
import { decrypt } from '@/lib/whatsapp/encryption';
import {
  MetaTemplateSyncError,
  seedStarterTemplatesForAccount,
  syncMetaTemplatesToAccount,
} from '@/lib/whatsapp/templates-provision';
import { getPlatformMetaConfig } from '@/lib/platform/config';

const SyncTemplatesBodySchema = z
  .object({
    seedStarters: z.boolean().optional(),
  })
  .optional();

type Params = { params: Promise<{ accountId: string }> };

/**
 * POST /api/super-admin/whatsapp/[accountId]/sync-templates
 *
 * Force-sync Meta message templates on behalf of a tenant workspace,
 * and optionally seed missing curated starter templates.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();
    const { accountId } = await params;

    const rawBody = await request.json().catch(() => ({}));
    const parsed = SyncTemplatesBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }
    const seedStarters = parsed.data?.seedStarters === true;

    const [{ data: account, error: accErr }, { data: config, error: cfgErr }] =
      await Promise.all([
        admin
          .from('accounts')
          .select('id, owner_user_id')
          .eq('id', accountId)
          .maybeSingle(),
        admin
          .from('whatsapp_config')
          .select('id, waba_id, access_token')
          .eq('account_id', accountId)
          .maybeSingle(),
      ]);

    if (accErr || cfgErr) {
      console.error(
        '[super-admin/whatsapp/sync-templates POST] lookup error:',
        accErr ?? cfgErr
      );
      return NextResponse.json(
        { error: 'Failed to load workspace WhatsApp configuration' },
        { status: 500 }
      );
    }

    if (!account) {
      return NextResponse.json(
        { error: 'Workspace not found' },
        { status: 404 }
      );
    }

    if (!config) {
      return NextResponse.json(
        { error: 'WhatsApp is not configured for this workspace' },
        { status: 400 }
      );
    }

    if (!config.waba_id) {
      return NextResponse.json(
        { error: 'WABA ID is missing from WhatsApp configuration' },
        { status: 400 }
      );
    }

    let accessToken: string;
    try {
      accessToken = decrypt(config.access_token);
    } catch {
      return NextResponse.json(
        {
          error:
            'Stored access_token could not be decrypted — check ENCRYPTION_KEY or re-enter token.',
        },
        { status: 400 }
      );
    }

    const ownerUserId = account.owner_user_id ?? userId;
    const sync = await syncMetaTemplatesToAccount({
      supabase: admin,
      accountId,
      userId: ownerUserId,
      wabaId: config.waba_id,
      accessToken,
    });

    const dryRun = (await getPlatformMetaConfig()).whatsappTemplatesDryRun;

    const starters = seedStarters
      ? await seedStarterTemplatesForAccount({
          supabase: admin,
          accountId,
          userId: ownerUserId,
          wabaId: config.waba_id,
          accessToken,
          dryRun,
        })
      : null;

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'whatsapp.templates_synced',
      targetAccountId: accountId,
      targetEntity: 'message_templates',
      targetId: config.waba_id,
      metadata: {
        seed_starters: seedStarters,
        total: sync.total,
        inserted: sync.inserted,
        updated: sync.updated,
        deleted: sync.deleted,
      },
      request,
    });

    return NextResponse.json({
      success: sync.success && (starters ? starters.failed.length === 0 : true),
      sync: {
        total: sync.total,
        inserted: sync.inserted,
        updated: sync.updated,
        deleted: sync.deleted,
        truncated: sync.truncated,
        errors: sync.errors,
      },
      starters,
    });
  } catch (err) {
    if (err instanceof MetaTemplateSyncError) {
      return NextResponse.json(
        {
          error: err.message,
          ...(err.meta ? { meta: err.meta } : {}),
        },
        { status: err.status }
      );
    }
    return toErrorResponse(err);
  }
}
