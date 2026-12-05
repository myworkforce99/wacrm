import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import {
  DEFAULT_PLATFORM_CONTROL_STATUS,
  invalidatePlatformControlStatusCache,
} from '@/lib/platform/status';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';

const PlatformSettingsPatchSchema = z.object({
  ai_auto_reply_enabled: z.boolean().optional(),
  broadcasts_enabled: z.boolean().optional(),
  social_publishing_enabled: z.boolean().optional(),
  maintenance_banner_active: z.boolean().optional(),
  maintenance_banner_message: z.string().trim().max(400).nullable().optional(),
  maintenance_banner_tone: z
    .enum(['info', 'warning', 'critical'])
    .nullable()
    .optional(),
});

/**
 * GET /api/super-admin/platform-settings
 *
 * Returns global kill-switches and maintenance banner configuration from
 * `platform_settings` (`id = 'default'`).
 */
export async function GET() {
  try {
    const { admin } = await requireSuperAdmin();

    const { data, error } = await admin
      .from('platform_settings')
      .select(
        'id, ai_provider, ai_model, ai_auto_reply_enabled, broadcasts_enabled, social_publishing_enabled, maintenance_banner_active, maintenance_banner_message, maintenance_banner_tone, updated_at'
      )
      .eq('id', 'default')
      .maybeSingle();

    if (error) {
      console.error('[super-admin/platform-settings GET] error:', error);
      return NextResponse.json(
        { error: 'Failed to load platform settings' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      settings: {
        id: 'default',
        ai_provider: data?.ai_provider ?? null,
        ai_model: data?.ai_model ?? null,
        ai_auto_reply_enabled:
          data?.ai_auto_reply_enabled ??
          DEFAULT_PLATFORM_CONTROL_STATUS.ai_auto_reply_enabled,
        broadcasts_enabled:
          data?.broadcasts_enabled ??
          DEFAULT_PLATFORM_CONTROL_STATUS.broadcasts_enabled,
        social_publishing_enabled:
          data?.social_publishing_enabled ??
          DEFAULT_PLATFORM_CONTROL_STATUS.social_publishing_enabled,
        maintenance_banner_active:
          data?.maintenance_banner_active ??
          DEFAULT_PLATFORM_CONTROL_STATUS.maintenance_banner_active,
        maintenance_banner_message:
          data?.maintenance_banner_message ??
          DEFAULT_PLATFORM_CONTROL_STATUS.maintenance_banner_message,
        maintenance_banner_tone:
          data?.maintenance_banner_tone ??
          DEFAULT_PLATFORM_CONTROL_STATUS.maintenance_banner_tone,
        updated_at: data?.updated_at ?? null,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * PATCH /api/super-admin/platform-settings
 *
 * Update global service kill-switches and incident maintenance banner,
 * invalidate the in-process status cache, and log to `super_admin_audit_logs`.
 */
export async function PATCH(request: Request) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();

    const rawBody = await request.json().catch(() => null);
    const parsed = PlatformSettingsPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? 'Invalid settings payload',
        },
        { status: 400 }
      );
    }

    const patch = parsed.data;
    if (Object.keys(patch).length === 0) {
      return NextResponse.json(
        { error: 'No settings fields provided' },
        { status: 400 }
      );
    }

    const normalizedPatch: Record<string, unknown> = {
      id: 'default',
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };

    if (patch.ai_auto_reply_enabled !== undefined) {
      normalizedPatch.ai_auto_reply_enabled = patch.ai_auto_reply_enabled;
    }
    if (patch.broadcasts_enabled !== undefined) {
      normalizedPatch.broadcasts_enabled = patch.broadcasts_enabled;
    }
    if (patch.social_publishing_enabled !== undefined) {
      normalizedPatch.social_publishing_enabled =
        patch.social_publishing_enabled;
    }
    if (patch.maintenance_banner_active !== undefined) {
      normalizedPatch.maintenance_banner_active =
        patch.maintenance_banner_active;
    }
    if (patch.maintenance_banner_message !== undefined) {
      normalizedPatch.maintenance_banner_message =
        patch.maintenance_banner_message &&
        patch.maintenance_banner_message.trim()
          ? patch.maintenance_banner_message.trim()
          : null;
    }
    if (patch.maintenance_banner_tone !== undefined) {
      normalizedPatch.maintenance_banner_tone = patch.maintenance_banner_tone;
    }

    const { data, error } = await admin
      .from('platform_settings')
      .upsert(normalizedPatch, { onConflict: 'id' })
      .select(
        'id, ai_provider, ai_model, ai_auto_reply_enabled, broadcasts_enabled, social_publishing_enabled, maintenance_banner_active, maintenance_banner_message, maintenance_banner_tone, updated_at'
      )
      .single();

    if (error) {
      console.error('[super-admin/platform-settings PATCH] error:', error);
      return NextResponse.json(
        { error: 'Failed to update platform settings' },
        { status: 500 }
      );
    }

    invalidatePlatformControlStatusCache();

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'kill_switch.updated',
      targetEntity: 'platform_settings',
      targetId: 'default',
      metadata: patch,
      request,
    });

    return NextResponse.json({ settings: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
