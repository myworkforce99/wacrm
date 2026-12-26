import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

// decrypt is identity in tests so we don't depend on real ciphertext.
vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: (v: string) => `plain:${v}`,
}));

import { loadAiConfig, loadEmbeddingsKey } from './config';

function dbReturning(row: Record<string, unknown> | null): SupabaseClient {
  const chain = {
    from: () => chain,
    select: () => chain,
    eq: () => chain,
    maybeSingle: () => Promise.resolve({ data: row, error: null }),
  };
  return chain as unknown as SupabaseClient;
}

const ROW = {
  provider: 'openai',
  model: 'gpt-x',
  api_key: 'enc-key',
  system_prompt: null,
  is_active: false,
  auto_reply_enabled: false,
  auto_reply_max_per_conversation: 3,
  handoff_agent_id: null,
  embeddings_api_key: null,
};

describe('loadAiConfig requireActive & platform fallback', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('OPENAI_API_KEY', '');
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('OPENAI_EMBEDDINGS_API_KEY', '');
    vi.stubEnv('PLATFORM_AI_PROVIDER', '');
    vi.stubEnv('PLATFORM_AI_MODEL', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns null for an inactive config by default', async () => {
    expect(await loadAiConfig(dbReturning(ROW), 'acct')).toBeNull();
  });

  it('returns the config when requireActive is false (Playground path)', async () => {
    const config = await loadAiConfig(dbReturning(ROW), 'acct', {
      requireActive: false,
    });
    expect(config).not.toBeNull();
    expect(config!.provider).toBe('openai');
    expect(config!.apiKey).toBe('plain:enc-key');
  });

  it('returns null when there is no row and no platform env keys', async () => {
    expect(
      await loadAiConfig(dbReturning(null), 'acct', { requireActive: false })
    ).toBeNull();
  });

  it('resolves platform-managed credentials from .env when row has null api_key', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'gem-platform-key');
    vi.stubEnv('PLATFORM_AI_PROVIDER', 'gemini');
    vi.stubEnv('PLATFORM_AI_MODEL', 'gemini-2.5-flash');

    const config = await loadAiConfig(
      dbReturning({
        ...ROW,
        provider: null,
        model: null,
        api_key: null,
        is_active: true,
        system_prompt: 'Luxury properties in Mumbai',
      }),
      'acct'
    );

    expect(config).not.toBeNull();
    expect(config!.provider).toBe('gemini');
    expect(config!.model).toBe('gemini-2.5-flash');
    expect(config!.apiKey).toBe('gem-platform-key');
    expect(config!.systemPrompt).toBe('Luxury properties in Mumbai');
    expect(config!.isPlatformManaged).toBe(true);
  });

  it('allows new tenants without ai_configs row when allowDefaultActive is true', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-platform');
    vi.stubEnv('PLATFORM_AI_PROVIDER', 'openai');

    const config = await loadAiConfig(dbReturning(null), 'acct', {
      allowDefaultActive: true,
    });

    expect(config).not.toBeNull();
    expect(config!.provider).toBe('openai');
    expect(config!.apiKey).toBe('sk-platform');
    expect(config!.isActive).toBe(true);
    expect(config!.autoReplyEnabled).toBe(false);
    expect(config!.isPlatformManaged).toBe(true);
  });

  it('resolves platform embeddings key in loadEmbeddingsKey', async () => {
    vi.stubEnv('OPENAI_EMBEDDINGS_API_KEY', 'sk-embed-platform');

    const res = await loadEmbeddingsKey(dbReturning(null), 'acct');
    expect(res).toEqual({ key: 'sk-embed-platform', corrupt: false });
  });
});
