import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';

const UpdatePlatformAiSchema = z.object({
  ai_provider: z.enum(['openai', 'anthropic', 'gemini']).nullable(),
  ai_model: z.string().trim().max(120).nullable(),
});

/**
 * PATCH /api/super-admin/ai-settings
 *
 * Update platform-wide default AI provider/model overrides in `platform_settings`.
 */
export async function PATCH(request: Request) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();

    const body = await request.json().catch(() => null);
    const parsed = UpdatePlatformAiSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const aiProvider = parsed.data.ai_provider;
    const aiModel =
      parsed.data.ai_model && parsed.data.ai_model.trim()
        ? parsed.data.ai_model.trim()
        : null;

    const { data, error } = await admin
      .from('platform_settings')
      .upsert(
        {
          id: 'default',
          ai_provider: aiProvider,
          ai_model: aiModel,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      )
      .select('id, ai_provider, ai_model, updated_at')
      .single();

    if (error) {
      console.error('[super-admin/ai-settings PATCH] error:', error);
      return NextResponse.json(
        { error: 'Failed to update platform AI settings' },
        { status: 500 }
      );
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'ai.settings_updated',
      targetEntity: 'platform_settings',
      targetId: 'default',
      metadata: { ai_provider: aiProvider, ai_model: aiModel },
      request,
    });

    return NextResponse.json({ settings: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
