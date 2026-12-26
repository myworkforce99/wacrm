import webpush from 'web-push';
import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import {
  getSuperAdminPlatformConfigView,
  invalidatePlatformConfigCache,
  loadPlatformConfig,
} from '@/lib/platform/config';
import { encryptPlatformSecrets } from '@/lib/platform/secrets';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';

/**
 * POST /api/super-admin/platform-config/vapid/generate
 *
 * Generate a fresh Web Push VAPID keypair and persist the public key +
 * encrypted private key in `platform_settings` (`id = 'default'`).
 */
export async function POST(request: Request) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();

    if (!process.env.ENCRYPTION_KEY?.trim()) {
      return NextResponse.json(
        {
          error:
            'ENCRYPTION_KEY is not configured on the server; cannot encrypt VAPID private key.',
        },
        { status: 503 }
      );
    }

    const keys = webpush.generateVAPIDKeys();
    const current = await loadPlatformConfig({ bypassCache: true });
    const nextSecrets = {
      ...current.secrets,
      vapid_private_key: keys.privateKey,
    };

    const { error } = await admin.from('platform_settings').upsert(
      {
        id: 'default',
        vapid_public_key: keys.publicKey,
        secrets_enc: encryptPlatformSecrets(nextSecrets),
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (error) {
      console.error('[super-admin/vapid/generate POST] error:', error);
      return NextResponse.json(
        { error: 'Failed to save generated VAPID keys' },
        { status: 500 }
      );
    }

    invalidatePlatformConfigCache();

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'platform_config.vapid_generated',
      targetEntity: 'platform_settings',
      targetId: 'default',
      metadata: { vapid_public_key_prefix: keys.publicKey.slice(0, 12) },
      request,
    });

    const view = await getSuperAdminPlatformConfigView();
    return NextResponse.json(view);
  } catch (err) {
    return toErrorResponse(err);
  }
}
