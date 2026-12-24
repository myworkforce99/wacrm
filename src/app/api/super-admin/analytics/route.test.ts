import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

import { GET } from './route';

describe('GET /api/super-admin/analytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValueOnce(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/analytics')
    );
    expect(res.status).toBe(403);
  });

  it('computes MRR, expiring trial radar, and daily AI/message series', async () => {
    const accounts = [
      {
        id: 'acc-active-pro',
        name: 'Prestige Towers',
        plan_tier: 'pro',
        subscription_status: 'active',
        current_period_end: '2026-12-30T00:00:00Z',
        seat_limit: 25,
        created_at: '2026-10-01T00:00:00Z',
      },
      {
        id: 'acc-active-growth',
        name: 'Urban Nest',
        plan_tier: 'growth',
        subscription_status: 'active',
        current_period_end: '2026-12-25T00:00:00Z',
        seat_limit: 10,
        created_at: '2026-10-15T00:00:00Z',
      },
      {
        id: 'acc-trial-expiring',
        name: 'Horizon Estates',
        plan_tier: 'starter',
        subscription_status: 'trialing',
        current_period_end: '2026-12-07T12:00:00Z',
        seat_limit: 3,
        created_at: '2026-11-23T00:00:00Z',
      },
      {
        id: 'acc-past-due',
        name: 'Lotus Brokers',
        plan_tier: 'growth',
        subscription_status: 'past_due',
        current_period_end: '2026-12-02T00:00:00Z',
        seat_limit: 10,
        created_at: '2026-10-20T00:00:00Z',
      },
    ];

    const aiLogs = [
      {
        provider: 'gemini',
        mode: 'draft',
        total_tokens: 1200,
        created_at: '2026-12-06T08:00:00Z',
      },
      {
        provider: 'openai',
        mode: 'auto_reply',
        total_tokens: 800,
        created_at: '2026-12-05T10:00:00Z',
      },
    ];

    const messages = [
      { status: 'delivered', created_at: '2026-12-06T09:00:00Z' },
      { status: 'read', created_at: '2026-12-06T09:05:00Z' },
      { status: 'failed', created_at: '2026-12-06T09:10:00Z' },
    ];

    mocks.requireSuperAdmin.mockResolvedValueOnce({
      userId: 'sa-1',
      email: 'ops@example.com',
      admin: {
        from: (table: string) => {
          if (table === 'accounts') {
            return {
              select: () => ({
                order: () => Promise.resolve({ data: accounts, error: null }),
              }),
            };
          }
          if (table === 'ai_usage_log') {
            return {
              select: () => ({
                gte: () => ({
                  limit: () => Promise.resolve({ data: aiLogs, error: null }),
                }),
              }),
            };
          }
          if (table === 'messages') {
            return {
              select: () => ({
                gte: () => ({
                  in: () => ({
                    limit: () =>
                      Promise.resolve({ data: messages, error: null }),
                  }),
                }),
              }),
            };
          }
          return { select: () => Promise.resolve({ data: [], error: null }) };
        },
      },
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/analytics?days=7&msgDays=7')
    );
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.kpis).toMatchObject({
      total_workspaces: 4,
      active_paying: 2,
      trialing: 1,
      past_due_or_paused: 1,
      trials_expiring_soon: 1,
      estimated_mrr_usd: 14999 + 5999,
      mrr_currency: 'INR',
      ai_tokens_window: 2000,
      ai_calls_window: 2,
    });

    expect(json.at_risk_workspaces).toHaveLength(2);
    expect(json.at_risk_workspaces[0]).toMatchObject({
      id: 'acc-past-due',
      risk_reason: 'past_due',
    });
    expect(json.at_risk_workspaces[1]).toMatchObject({
      id: 'acc-trial-expiring',
      risk_reason: 'trial_expiring_72h',
    });

    expect(json.ai_daily).toHaveLength(7);
    const todayAi = json.ai_daily[json.ai_daily.length - 1];
    expect(todayAi).toMatchObject({
      date: '2026-12-06',
      gemini: 1200,
      draft: 1200,
      total_tokens: 1200,
    });

    expect(json.messages_daily).toHaveLength(7);
    expect(json.message_totals).toMatchObject({
      delivered: 1,
      read: 1,
      failed: 1,
      total: 3,
    });

    vi.useRealTimers();
  });
});
