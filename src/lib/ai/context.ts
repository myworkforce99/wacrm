import type { SupabaseClient } from '@supabase/supabase-js';
import type { ChatMessage } from './types';
import { aiContextMessageLimit } from './defaults';
import { getPlatformAiConfig } from '@/lib/platform/config';

interface DbMessage {
  sender_type: 'customer' | 'agent' | 'bot';
  content_type?: string | null;
  content_text: string | null;
  voice_transcript?: string | null;
}

/**
 * Fetch the last N text and transcribed audio messages of a conversation
 * and map them to the provider-neutral chat shape. Customer messages
 * become `user`; agent and bot messages become `assistant`.
 *
 * Ordered oldest-first (chronological) so the transcript reads
 * naturally and the most recent customer message lands last.
 */
export async function buildConversationContext(
  db: SupabaseClient,
  conversationId: string,
  limit?: number
): Promise<ChatMessage[]> {
  const effectiveLimit =
    limit ??
    (await getPlatformAiConfig()).contextMessageLimit ??
    aiContextMessageLimit();
  const { data, error } = await db
    .from('messages')
    .select('sender_type, content_type, content_text, voice_transcript')
    .eq('conversation_id', conversationId)
    .in('content_type', ['text', 'audio'])
    .order('created_at', { ascending: false })
    .limit(effectiveLimit);

  if (error) throw error;

  const rows = ((data ?? []) as DbMessage[]).reverse();
  const out: ChatMessage[] = [];
  for (const m of rows) {
    const role = m.sender_type === 'customer' ? 'user' : 'assistant';
    if (m.content_type === 'audio') {
      const vt = m.voice_transcript?.trim();
      if (vt) {
        out.push({ role, content: `[Voice note]: ${vt}` });
      }
      continue;
    }
    const text = m.content_text?.trim();
    if (text) {
      out.push({ role, content: text });
    }
  }
  return out;
}
