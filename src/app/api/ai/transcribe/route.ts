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
import { transcribeAudioMessage } from '@/lib/ai/transcribe';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { AiError } from '@/lib/ai/types';

const TranscribeRequestSchema = z.object({
  message_id: z.string().uuid('message_id must be a valid UUID'),
});

/**
 * POST /api/ai/transcribe (agent+)
 *
 * Transcribes an inbound/outbound audio voice note in `messages`, saves
 * `messages.voice_transcript` for future search and AI context, and returns
 * the transcript immediately when already cached.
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
    const parsed = TranscribeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const { message_id: messageId } = parsed.data;
    const admin = supabaseAdmin();

    const { data: msg, error: msgErr } = await admin
      .from('messages')
      .select(
        'id, conversation_id, content_type, media_url, media_type, voice_transcript, conversations!inner(account_id, assigned_agent_id)'
      )
      .eq('id', messageId)
      .maybeSingle();

    if (msgErr || !msg) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    const convObj = Array.isArray(msg.conversations)
      ? msg.conversations[0]
      : msg.conversations;
    if (!convObj || convObj.account_id !== accountId) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    if (
      !canManageLead(
        role,
        (convObj.assigned_agent_id as string | null) ?? null,
        userId
      )
    ) {
      return NextResponse.json(
        { error: 'You can only transcribe messages on leads assigned to you.' },
        { status: 403 }
      );
    }

    if (msg.content_type !== 'audio' || !msg.media_url) {
      return NextResponse.json(
        { error: 'Message does not contain an audio attachment.' },
        { status: 400 }
      );
    }

    if (
      typeof msg.voice_transcript === 'string' &&
      msg.voice_transcript.trim()
    ) {
      return NextResponse.json({ transcript: msg.voice_transcript.trim() });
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

    await assertAccountWithinAiQuota(admin, accountId);

    const transcript = await transcribeAudioMessage({
      adminDb: admin,
      accountId,
      conversationId: msg.conversation_id as string,
      messageId: msg.id as string,
      mediaUrl: msg.media_url as string,
      mediaType: (msg.media_type as string | null) ?? null,
      config,
    });

    return NextResponse.json({ transcript });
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
