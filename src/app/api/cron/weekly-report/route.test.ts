import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  accounts: [] as Array<Record<string, unknown>>,
  queriedAccounts: [] as string[],
}));

vi.mock('@/lib/cron/auth', () => ({
  verifyCronAuth: () => true,
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      if (table === 'accounts') {
        return {
          select: () => ({
            in: () => Promise.resolve({ data: h.accounts, error: null }),
          }),
        };
      }
      if (table === 'contacts') {
        return {
          select: () => ({
            eq: (_col: string, accountId: string) => {
              h.queriedAccounts.push(accountId);
              return {
                gte: () => ({
                  lt: () => Promise.resolve({ count: 0, error: null }),
                  then: (cb: (r: { count: number; error: null }) => unknown) =>
                    Promise.resolve(cb({ count: 0, error: null })),
                }),
              };
            },
          }),
        };
      }
      if (table === 'site_visits' || table === 'deals') {
        return {
          select: () => ({
            eq: () => ({
              gte: () => Promise.resolve({ data: [], error: null }),
              eq: () => ({
                gte: () => Promise.resolve({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      if (table === 'tasks') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                lt: () => Promise.resolve({ count: 0, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === 'conversations') {
        return {
          select: () => ({
            eq: () => ({
              not: () => ({
                lt: () => Promise.resolve({ count: 0, error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  }),
}));

import { GET } from './route';

describe('GET /api/cron/weekly-report', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.accounts = [];
    h.queriedAccounts = [];
  });

  it('skips expired-trialing accounts while processing active ones', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    h.accounts = [
      {
        id: 'acc-expired-trial',
        name: 'Expired Trial Realty',
        default_currency: 'INR',
        settings: {},
        subscription_status: 'trialing',
        current_period_end: '2020-01-01T00:00:00Z',
      },
      {
        id: 'acc-active',
        name: 'Active Realty',
        default_currency: 'INR',
        settings: {},
        subscription_status: 'active',
        current_period_end: null,
      },
    ];

    const res = await GET(
      new Request('http://localhost/api/cron/weekly-report')
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, processed: 1 });
    expect(h.queriedAccounts).toEqual(['acc-active', 'acc-active']);
    logSpy.mockRestore();
  });
});
