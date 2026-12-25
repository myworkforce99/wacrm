import type { SupabaseClient } from '@supabase/supabase-js';
import { decrypt } from '@/lib/whatsapp/encryption';
import {
  resolvePlatformAiCredentialsWithSettings,
  resolvePlatformEmbeddingsKeyWithSettings,
} from './platform';
import type { AiConfig, AiProvider } from './types';

interface AiConfigRow {
  provider: AiProvider | null;
  model: string | null;
  api_key: string | null;
  system_prompt: string | null;
  is_active: boolean;
  auto_reply_enabled: boolean;
  auto_reply_max_per_conversation: number;
  handoff_agent_id: string | null;
  embeddings_api_key: string | null;
}

const CONFIG_COLUMNS =
  'provider, model, api_key, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, handoff_agent_id, embeddings_api_key';

/**
 * Load the account's AI config for *use* (draft, auto-reply, playground,
 * social caption, or inbound email parsing).
 *
 * Resolution rules (Phase 2 platform-managed AI):
 *  1. Platform credentials are resolved from `platform_settings` + `.env`
 *     (`GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`).
 *  2. If the tenant has an `ai_configs` row with `is_active === false`
 *     and `requireActive` is true (default), return `null` so the tenant's
 *     master switch is respected.
 *  3. If the tenant has no `ai_configs` row yet:
 *       - When `requireActive` is false OR `allowDefaultActive` is true
 *         (e.g. inbox drafts, playground, social captions), return a
 *         platform-managed config immediately so new workspaces work out
 *         of the box.
 *       - Otherwise (e.g. inbound auto-reply, which requires explicit
 *         opt-in), return `null`.
 *  4. If platform credentials are absent (e.g. local/unit-test BYO mode),
 *     fall back to decrypting `row.api_key`.
 */
export async function loadAiConfig(
  db: SupabaseClient,
  accountId: string,
  opts: { requireActive?: boolean; allowDefaultActive?: boolean } = {}
): Promise<AiConfig | null> {
  const { requireActive = true, allowDefaultActive = false } = opts;
  const { data, error } = await db
    .from('ai_configs')
    .select(CONFIG_COLUMNS)
    .eq('account_id', accountId)
    .maybeSingle();

  if (error) throw error;

  const row = (data as AiConfigRow | null) ?? null;
  const [platformCreds, platformEmbeddingsKey] = await Promise.all([
    resolvePlatformAiCredentialsWithSettings(),
    resolvePlatformEmbeddingsKeyWithSettings(),
  ]);

  if (!row) {
    if (!platformCreds) return null;
    if (requireActive && !allowDefaultActive) return null;
    return {
      provider: platformCreds.provider,
      model: platformCreds.model,
      apiKey: platformCreds.apiKey,
      systemPrompt: null,
      isActive: allowDefaultActive,
      autoReplyEnabled: false,
      autoReplyMaxPerConversation: 3,
      handoffAgentId: null,
      embeddingsApiKey: platformEmbeddingsKey,
      isPlatformManaged: true,
    };
  }

  // The Playground / Social Captions pass requireActive:false so teams
  // can test or draft marketing copy even with auto-reply/drafts off.
  if (requireActive && !row.is_active) return null;

  let provider: AiProvider;
  let model: string;
  let apiKey: string;
  let isPlatformManaged: boolean;

  if (platformCreds) {
    provider = platformCreds.provider;
    model = platformCreds.model;
    apiKey = platformCreds.apiKey;
    isPlatformManaged = true;
  } else {
    if (!row.api_key || !row.provider || !row.model) return null;
    provider = row.provider;
    model = row.model;
    apiKey = decrypt(row.api_key);
    isPlatformManaged = false;
  }

  // Embeddings key: prefer platform DB/`.env` key, else fall back to stored
  // encrypted key (downgrading gracefully to lexical KB on decrypt error).
  let embeddingsApiKey: string | null = platformEmbeddingsKey;
  if (!embeddingsApiKey && row.embeddings_api_key) {
    try {
      embeddingsApiKey = decrypt(row.embeddings_api_key);
    } catch {
      console.error(
        `[ai config] embeddings key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY; semantic search is disabled until it is re-entered.`
      );
      embeddingsApiKey = null;
    }
  }

  return {
    provider,
    model,
    apiKey,
    systemPrompt: row.system_prompt,
    isActive: row.is_active,
    autoReplyEnabled: row.auto_reply_enabled,
    autoReplyMaxPerConversation: row.auto_reply_max_per_conversation,
    handoffAgentId: row.handoff_agent_id,
    embeddingsApiKey,
    isPlatformManaged,
  };
}

/**
 * Load the embeddings key, independent of `is_active`.
 * Checks platform `.env` (`OPENAI_EMBEDDINGS_API_KEY` / `OPENAI_API_KEY`)
 * first, then falls back to decrypting `ai_configs.embeddings_api_key`.
 */
export async function loadEmbeddingsKey(
  db: SupabaseClient,
  accountId: string
): Promise<{ key: string | null; corrupt: boolean }> {
  const platformKey = await resolvePlatformEmbeddingsKeyWithSettings();
  if (platformKey) {
    return { key: platformKey, corrupt: false };
  }

  const { data, error } = await db
    .from('ai_configs')
    .select('embeddings_api_key')
    .eq('account_id', accountId)
    .maybeSingle();
  if (error || !data?.embeddings_api_key) return { key: null, corrupt: false };
  try {
    return { key: decrypt(data.embeddings_api_key), corrupt: false };
  } catch {
    console.error(
      `[ai config] embeddings key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY.`
    );
    return { key: null, corrupt: true };
  }
}
