import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  deals: [] as Array<Record<string, unknown>>,
  accounts: [] as Array<Record<string, unknown>>,
  openTasks: [] as Array<Record<string, unknown>>,
  admins: [] as Array<Record<string, unknown>>,
  insertedTasks: [] as Array<Record<string, unknown>>,
  insertedNotifs: [] as Array<Record<string, unknown>>,
  updatedDeals: [] as Array<Record<string, unknown>>,
  reEngageDeals: [] as Array<Record<string, unknown>>,
  expiredCpIds: [] as Array<string>,
  pushedUsers: [] as Array<string>,
  automationCalls: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/cron/auth', () => ({
  verifyCronAuth: () => true,
}));

vi.mock('@/lib/automations/engine', () => ({
  runAutomationsForTrigger: vi.fn((args: Record<string, unknown>) => {
    h.automationCalls.push(args);
    return Promise.resolve();
  }),
}));

vi.mock('@/lib/push', () => ({
  sendPushToUser: vi.fn((userId: string) => {
    h.pushedUsers.push(userId);
    return Promise.resolve();
  }),
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      if (table === 'pipeline_stages') {
        return {
          select: () => ({
            in: () =>
              Promise.resolve({ data: [{ id: 'stage-new' }], error: null }),
            or: () =>
              Promise.resolve({ data: [{ id: 'stage-new' }], error: null }),
          }),
        };
      }
      if (table === 'deals') {
        return {
          select: () => ({
            eq: (_col: string, statusVal: string) => {
              if (statusVal === 'lost') {
                return {
                  lte: () => ({
                    is: () => ({
                      limit: () =>
                        Promise.resolve({ data: h.reEngageDeals, error: null }),
                    }),
                  }),
                };
              }
              return {
                lt: () => ({
                  in: () => Promise.resolve({ data: h.deals, error: null }),
                }),
              };
            },
          }),
          update: (patch: Record<string, unknown>) => ({
            eq: (col: string, val: unknown) => {
              h.updatedDeals.push({ patch, col, val });
              return Promise.resolve({ error: null });
            },
          }),
        };
      }
      if (table === 'cp_registrations') {
        return {
          update: () => ({
            eq: () => ({
              lt: () => ({
                select: () =>
                  Promise.resolve({
                    data: h.expiredCpIds.map((id) => ({ id })),
                    error: null,
                  }),
              }),
            }),
          }),
        };
      }
      if (table === 'accounts') {
        return {
          select: () => ({
            in: () => Promise.resolve({ data: h.accounts, error: null }),
          }),
        };
      }
      if (table === 'tasks') {
        return {
          select: () => ({
            in: () => ({
              eq: () => ({
                ilike: () =>
                  Promise.resolve({ data: h.openTasks, error: null }),
              }),
              is: () => ({
                eq: () => ({
                  ilike: () =>
                    Promise.resolve({ data: h.openTasks, error: null }),
                }),
              }),
            }),
          }),
          insert: (row: Record<string, unknown>) => {
            h.insertedTasks.push(row);
            return Promise.resolve({ error: null });
          },
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              in: () => Promise.resolve({ data: h.admins, error: null }),
            }),
          }),
        };
      }
      if (table === 'notifications') {
        return {
          insert: (rows: unknown) => {
            if (Array.isArray(rows)) h.insertedNotifs.push(...rows);
            else h.insertedNotifs.push(rows as Record<string, unknown>);
            return Promise.resolve({ error: null });
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  }),
}));

import { GET } from './route';

describe('GET /api/cron/stale-leads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.deals = [];
    h.accounts = [{ id: 'acc-1', subscription_status: 'active' }];
    h.openTasks = [];
    h.admins = [{ user_id: 'owner-1' }];
    h.insertedTasks = [];
    h.insertedNotifs = [];
    h.updatedDeals = [];
    h.reEngageDeals = [];
    h.expiredCpIds = [];
    h.pushedUsers = [];
    h.automationCalls = [];
  });

  it('skips creating duplicate tasks & notifications when an open stale-lead task already exists for the contact', async () => {
    h.deals = [
      {
        id: 'deal-already-escalated',
        title: '3BHK Whitefield',
        account_id: 'acc-1',
        contact_id: 'contact-existing',
        stage_id: 'stage-new',
        assigned_to: 'prof-1',
        assignee: { user_id: 'agent-1' },
        contact: { id: 'contact-existing', name: 'Priya' },
      },
      {
        id: 'deal-fresh-stale-1',
        title: '2BHK Indiranagar',
        account_id: 'acc-1',
        contact_id: 'contact-new',
        stage_id: 'stage-new',
        assigned_to: 'prof-1',
        assignee: { user_id: 'agent-1' },
        contact: { id: 'contact-new', name: 'Aarav' },
      },
      {
        id: 'deal-fresh-stale-2-same-contact',
        title: '4BHK Koramangala',
        account_id: 'acc-1',
        contact_id: 'contact-new',
        stage_id: 'stage-new',
        assigned_to: 'prof-1',
        assignee: { user_id: 'agent-1' },
        contact: { id: 'contact-new', name: 'Aarav' },
      },
    ];
    h.openTasks = [
      {
        account_id: 'acc-1',
        contact_id: 'contact-existing',
        title: 'Follow up: Priya — no activity for 2+ days',
      },
    ];

    const res = await GET(new Request('http://localhost/api/cron/stale-leads'));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      processed: 3,
      stale: 1,
      skipped: 2,
      reEngaged: 0,
      expiredCpRegistrations: 0,
    });

    expect(h.insertedTasks).toHaveLength(1);
    expect(h.insertedTasks[0]).toMatchObject({
      contact_id: 'contact-new',
      title: 'Follow up: Aarav — no activity for 2+ days',
    });
    // 1 agent notification + 1 admin/owner notification
    expect(h.insertedNotifs).toHaveLength(2);
  });

  it('creates task, re_engage_due notification, push, and stamps re_engaged_at when lost deal re_engage_on is due', async () => {
    h.expiredCpIds = ['cp-reg-1'];
    h.reEngageDeals = [
      {
        id: 'deal-lost-1',
        title: '3BHK Palm Meadows',
        account_id: 'acc-1',
        contact_id: 'contact-re-1',
        assigned_to: 'prof-1',
        assignee: { user_id: 'agent-1' },
        contact: {
          id: 'contact-re-1',
          name: 'Rohan',
          conversations: [{ assigned_agent_id: 'agent-1' }],
        },
      },
    ];

    const res = await GET(new Request('http://localhost/api/cron/stale-leads'));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      processed: 0,
      stale: 0,
      skipped: 0,
      reEngaged: 1,
      expiredCpRegistrations: 1,
    });

    expect(h.insertedTasks).toHaveLength(1);
    expect(h.insertedTasks[0]?.contact_id).toBe('contact-re-1');
    expect(String(h.insertedTasks[0]?.title)).toContain('Re-engage: Rohan');

    expect(h.insertedNotifs).toHaveLength(1);
    expect(h.insertedNotifs[0]?.type).toBe('re_engage_due');
    expect(h.insertedNotifs[0]?.user_id).toBe('agent-1');

    expect(h.pushedUsers).toEqual(['agent-1']);
    expect(h.updatedDeals).toHaveLength(1);
    expect(h.updatedDeals[0]?.val).toBe('deal-lost-1');
    expect(
      typeof (h.updatedDeals[0]?.patch as Record<string, unknown> | undefined)
        ?.re_engaged_at
    ).toBe('string');
  });
});
