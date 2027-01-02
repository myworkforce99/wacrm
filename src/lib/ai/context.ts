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

const INCLUDED_CONTENT_TYPES = [
  'text',
  'audio',
  'template',
  'interactive',
  'image',
  'video',
  'document',
];

const MEDIA_LABELS: Record<string, string> = {
  image: 'Image',
  video: 'Video',
  document: 'Document',
};

/**
 * Fetch the last N relevant messages of a conversation (text, transcribed
 * audio, sent templates, interactive menus, and media captions) and map them
 * to the provider-neutral chat shape. Customer messages become `user`; agent
 * and bot messages become `assistant`.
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
    .in('content_type', INCLUDED_CONTENT_TYPES)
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
    if (m.content_type === 'template') {
      if (text) out.push({ role, content: `[Template]: ${text}` });
      continue;
    }
    if (m.content_type === 'interactive') {
      if (text) out.push({ role, content: `[Interactive]: ${text}` });
      continue;
    }
    if (m.content_type && MEDIA_LABELS[m.content_type]) {
      const label = MEDIA_LABELS[m.content_type];
      out.push({
        role,
        content: text
          ? `[${label}]: ${text}`
          : `[Shared ${label.toLowerCase()}]`,
      });
      continue;
    }
    if (text) {
      out.push({ role, content: text });
    }
  }
  return out;
}
