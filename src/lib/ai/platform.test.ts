import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  assertAccountWithinAiQuota,
  getPlatformAiEnvStatus,
  resolvePlatformAiCredentials,
  resolvePlatformEmbeddingsKey,
} from './platform';
import { AiError } from './types';

function makeQuotaDb(opts: {
  limit: number | null;
  planTier?: string;
  tokenRows: Array<{ total_tokens: number }>;
}): SupabaseClient {
  return {
    from: (table: string) => {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    ai_monthly_token_limit: opts.limit,
                    ...(opts.planTier ? { plan_tier: opts.planTier } : {}),
                  },
                  error: null,
                }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            gte: () => Promise.resolve({ data: opts.tokenRows, error: null }),
          }),
        }),
      };
    },
  } as unknown as SupabaseClient;
}

describe('platform AI resolution & quota', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('OPENAI_API_KEY', '');
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('OPENAI_EMBEDDINGS_API_KEY', '');
    vi.stubEnv('PLATFORM_AI_PROVIDER', '');
    vi.stubEnv('PLATFORM_AI_MODEL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns null when no provider keys exist in env', () => {
    expect(resolvePlatformAiCredentials()).toBeNull();
  });

  it('respects PLATFORM_AI_PROVIDER and platform_settings override', () => {
    vi.stubEnv('GEMINI_API_KEY', 'gem-key');
    vi.stubEnv('OPENAI_API_KEY', 'oai-key');
    vi.stubEnv('PLATFORM_AI_PROVIDER', 'gemini');

    expect(resolvePlatformAiCredentials()).toEqual({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: 'gem-key',
    });

    expect(
      resolvePlatformAiCredentials({
        ai_provider: 'openai',
        ai_model: 'gpt-4o-mini',
      })
    ).toEqual({
      provider: 'openai',
      model: 'gpt-4o-mini',
      apiKey: 'oai-key',
    });
  });

  it('resolves embeddings key with OPENAI_API_KEY fallback', () => {
    vi.stubEnv('OPENAI_API_KEY', 'oai-main');
    expect(resolvePlatformEmbeddingsKey()).toBe('oai-main');

    vi.stubEnv('OPENAI_EMBEDDINGS_API_KEY', 'oai-embed');
    expect(resolvePlatformEmbeddingsKey()).toBe('oai-embed');
  });

  it('reports safe env status booleans without exposing secrets', () => {
    vi.stubEnv('GEMINI_API_KEY', 'secret-gem');
    const status = getPlatformAiEnvStatus();
    expect(status.hasGeminiKey).toBe(true);
    expect(status.hasOpenAiKey).toBe(false);
    expect(JSON.stringify(status)).not.toContain('secret-gem');
  });

  it('allows calls when ai_monthly_token_limit is null or under cap', async () => {
    await expect(
      assertAccountWithinAiQuota(
        makeQuotaDb({ limit: null, tokenRows: [] }),
        'acc-1'
      )
    ).resolves.toBeUndefined();

    await expect(
      assertAccountWithinAiQuota(
        makeQuotaDb({ limit: 1000, tokenRows: [{ total_tokens: 400 }] }),
        'acc-1'
      )
    ).resolves.toBeUndefined();
  });

  it('throws AiError 429 ai_quota_exceeded when monthly cap is reached', async () => {
    await expect(
      assertAccountWithinAiQuota(
        makeQuotaDb({
          limit: 1000,
          tokenRows: [{ total_tokens: 600 }, { total_tokens: 450 }],
        }),
        'acc-1'
      )
    ).rejects.toMatchObject({
      code: 'ai_quota_exceeded',
      status: 429,
    });

    await expect(
      assertAccountWithinAiQuota(
        makeQuotaDb({ limit: 0, tokenRows: [] }),
        'acc-1'
      )
    ).rejects.toBeInstanceOf(AiError);
  });

  it('falls back to plan_tier monthlyAiTokens when ai_monthly_token_limit is null', async () => {
    await expect(
      assertAccountWithinAiQuota(
        makeQuotaDb({
          limit: null,
          planTier: 'starter',
          tokenRows: [{ total_tokens: 55_000 }],
        }),
        'acc-1'
      )
    ).rejects.toMatchObject({
      code: 'ai_quota_exceeded',
      status: 429,
    });
  });
});
