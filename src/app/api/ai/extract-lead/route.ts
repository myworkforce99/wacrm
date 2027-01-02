import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { canManageLead } from '@/lib/auth/roles';
import { requireLiveFeature } from '@/lib/billing/catalog';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import { loadAiConfig } from '@/lib/ai/config';
import { assertAccountWithinAiQuota } from '@/lib/ai/platform';
import { extractAndApplyLeadProfile } from '@/lib/ai/extract-lead';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { AiError } from '@/lib/ai/types';

const ExtractLeadRequestSchema = z.object({
  contact_id: z.string().uuid('contact_id must be a valid UUID'),
});

/**
 * POST /api/ai/extract-lead (agent+)
 *
 * Extracts structured real estate requirements (budget, BHK, location,
 * property type, possession) and a short summary note from recent WhatsApp
 * messages and applies them onto `lead_details` + `contact_notes`.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId, role, account } =
      await requireRole('agent');
    await requireLiveFeature(account, 'ai_drafts');

    const userLimit = checkRateLimit(`ai-draft:${userId}`, RATE_LIMITS.aiDraft);
    if (!userLimit.success) return rateLimitResponse(userLimit);

    const accountLimit = checkRateLimit(
      `ai-draft-acct:${accountId}`,
      RATE_LIMITS.aiDraftAccount
    );
    if (!accountLimit.success) return rateLimitResponse(accountLimit);

    const body = await request.json().catch(() => null);
    const parsed = ExtractLeadRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const { contact_id: contactId } = parsed.data;

    const { data: conv, error: convErr } = await supabase
      .from('conversations')
      .select('id, assigned_agent_id')
      .eq('account_id', accountId)
      .eq('contact_id', contactId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (convErr) {
      console.error('[ai/extract-lead] conversation lookup error:', convErr);
      return NextResponse.json(
        { error: 'Failed to load conversation' },
        { status: 500 }
      );
    }
    if (!conv) {
      return NextResponse.json(
        { error: 'No conversation found for this lead' },
        { status: 404 }
      );
    }

    if (
      !canManageLead(
        role,
        (conv.assigned_agent_id as string | null) ?? null,
        userId
      )
    ) {
      return NextResponse.json(
        { error: 'You can only update leads assigned to you.' },
        { status: 403 }
      );
    }

    const config = await loadAiConfig(supabase, accountId, {
      allowDefaultActive: true,
    });
    if (!config) {
      return NextResponse.json(
        {
          error:
            'AI assistant is not enabled. Turn it on in AI Agents → Assistant Settings.',
          code: 'ai_not_configured',
        },
        { status: 400 }
      );
    }

    const admin = supabaseAdmin();
    await assertAccountWithinAiQuota(admin, accountId);

    const result = await extractAndApplyLeadProfile({
      db: supabase,
      adminDb: admin,
      accountId,
      userId,
      contactId,
      conversationId: conv.id as string,
      config,
    });

    return NextResponse.json({
      lead_details: result.leadDetails,
      note: result.note,
      extracted: result.extracted,
    });
  } catch (err) {
    if (err instanceof AiError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return toErrorResponse(err);
  }
}
