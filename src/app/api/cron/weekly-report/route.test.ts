import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  accounts: [] as Array<Record<string, unknown>>,
  profiles: [] as Array<Record<string, unknown>>,
  existingNotifs: [] as Array<Record<string, unknown>>,
  insertedNotifs: [] as Array<Record<string, unknown>>,
  queriedAccounts: [] as string[],
  sendPushToUser: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/cron/auth', () => ({
  verifyCronAuth: () => true,
}));

vi.mock('@/lib/push', () => ({
  sendPushToUser: h.sendPushToUser,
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
                  lt: () => Promise.resolve({ count: 2, error: null }),
                  then: (cb: (r: { count: number; error: null }) => unknown) =>
                    Promise.resolve(cb({ count: 5, error: null })),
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
                lt: () => Promise.resolve({ count: 1, error: null }),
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
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              in: () => Promise.resolve({ data: h.profiles, error: null }),
            }),
          }),
        };
      }
      if (table === 'notifications') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                gte: () =>
                  Promise.resolve({ data: h.existingNotifs, error: null }),
              }),
            }),
          }),
          insert: (rows: Array<Record<string, unknown>>) => {
            h.insertedNotifs.push(...rows);
            return Promise.resolve({ error: null });
          },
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
    h.profiles = [];
    h.existingNotifs = [];
    h.insertedNotifs = [];
    h.queriedAccounts = [];
  });

  it('skips expired-trialing accounts while delivering in-app & push summaries to active admins/owners', async () => {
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
    h.profiles = [{ user_id: 'owner-1' }, { user_id: 'admin-1' }];

    const res = await GET(
      new Request('http://localhost/api/cron/weekly-report')
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, processed: 1 });
    expect(h.queriedAccounts).toEqual(['acc-active', 'acc-active']);

    expect(h.insertedNotifs).toHaveLength(2);
    expect(h.insertedNotifs[0]).toMatchObject({
      account_id: 'acc-active',
      user_id: 'owner-1',
      type: 'weekly_report',
      action_url: '/dashboard',
      title: expect.stringContaining('Weekly Executive Summary'),
      body: expect.stringContaining('Leads: 5'),
    });
    expect(h.sendPushToUser).toHaveBeenCalledTimes(2);
    expect(h.sendPushToUser).toHaveBeenCalledWith(
      'owner-1',
      expect.objectContaining({
        title: expect.stringContaining('Weekly Executive Summary'),
        url: '/dashboard',
      })
    );
  });

  it('skips duplicate notifications/pushes if weekly summary was already delivered today', async () => {
    h.accounts = [
      {
        id: 'acc-active',
        name: 'Active Realty',
        default_currency: 'INR',
        settings: {},
        subscription_status: 'active',
        current_period_end: null,
      },
    ];
    h.profiles = [{ user_id: 'owner-1' }, { user_id: 'admin-1' }];
    h.existingNotifs = [{ user_id: 'owner-1' }, { user_id: 'admin-1' }];

    const res = await GET(
      new Request('http://localhost/api/cron/weekly-report')
    );
    expect(res.status).toBe(200);
    expect(h.insertedNotifs).toHaveLength(0);
    expect(h.sendPushToUser).not.toHaveBeenCalled();
  });
});
