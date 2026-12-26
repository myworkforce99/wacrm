import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('@/lib/ai/platform', () => ({
  getPlatformAiStatusWithSettings: () =>
    Promise.resolve({
      hasGeminiKey: true,
      hasOpenAiKey: false,
      hasAnthropicKey: false,
      hasEmbeddingsKey: false,
      envProvider: 'gemini',
      envModel: 'gemini-2.5-flash',
    }),
  loadPlatformAiSettings: () =>
    Promise.resolve({ ai_provider: 'gemini', ai_model: 'gemini-2.5-flash' }),
  resolvePlatformAiCredentialsWithSettings: () =>
    Promise.resolve({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
    }),
}));

import { GET } from './route';

describe('GET /api/super-admin/ai-usage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValueOnce(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/ai-usage')
    );
    expect(res.status).toBe(403);
  });

  it('returns 500 when accounts query fails', async () => {
    mocks.requireSuperAdmin.mockResolvedValueOnce({
      userId: 'sa-1',
      email: 'ops@example.com',
      admin: {
        from: (table: string) => {
          if (table === 'ai_usage_log') {
            return {
              select: () => ({
                gte: () => ({
                  order: () => ({
                    limit: () => Promise.resolve({ data: [], error: null }),
                  }),
                }),
              }),
            };
          }
          return {
            select: () =>
              Promise.resolve({
                data: null,
                error: { message: 'accounts read failed' },
              }),
          };
        },
      },
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/ai-usage?days=30')
    );
    expect(res.status).toBe(500);
  });

  it('separates UTC monthly_tokens from rolling window_days total_tokens', async () => {
    const logs = [
      {
        account_id: 'acc-1',
        mode: 'draft',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        prompt_tokens: 400,
        completion_tokens: 100,
        total_tokens: 500,
        created_at: '2026-12-03T10:00:00Z',
      },
      {
        account_id: 'acc-1',
        mode: 'auto_reply',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        prompt_tokens: 1500,
        completion_tokens: 500,
        total_tokens: 2000,
        created_at: '2026-11-28T10:00:00Z',
      },
    ];

    mocks.requireSuperAdmin.mockResolvedValueOnce({
      userId: 'sa-1',
      email: 'ops@example.com',
      admin: {
        from: (table: string) => {
          if (table === 'ai_usage_log') {
            return {
              select: () => ({
                gte: () => ({
                  order: () => ({
                    limit: () => Promise.resolve({ data: logs, error: null }),
                  }),
                }),
              }),
            };
          }
          return {
            select: () =>
              Promise.resolve({
                data: [
                  {
                    id: 'acc-1',
                    name: 'Skyline Realty',
                    plan_tier: 'pro',
                    ai_monthly_token_limit: 1000,
                  },
                ],
                error: null,
              }),
          };
        },
      },
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/ai-usage?days=30')
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.month_start).toBe('2026-12-01T00:00:00.000Z');
    expect(json.totals.total_tokens).toBe(2500);
    expect(json.by_tenant[0]).toMatchObject({
      account_id: 'acc-1',
      total_tokens: 2500,
      monthly_tokens: 500,
      ai_monthly_token_limit: 1000,
    });
  });
});
