import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  dueRows: [] as Array<Record<string, unknown>>,
  accountRows: [] as Array<Record<string, unknown>>,
  resumePendingExecution: vi.fn(),
  claimedIds: [] as string[],
}));

vi.mock('@/lib/cron/auth', () => ({
  verifyCronAuth: () => true,
}));

vi.mock('@/lib/automations/engine', () => ({
  resumePendingExecution: h.resumePendingExecution,
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      if (table === 'automation_pending_executions') {
        return {
          select: () => ({
            eq: () => ({
              lte: () => ({
                order: () => ({
                  limit: () =>
                    Promise.resolve({ data: h.dueRows, error: null }),
                }),
              }),
            }),
          }),
          update: () => ({
            eq: (_col: string, id: string) => ({
              eq: () => ({
                select: () => ({
                  maybeSingle: () => {
                    h.claimedIds.push(id);
                    return Promise.resolve({ data: { id }, error: null });
                  },
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'accounts') {
        return {
          select: () => ({
            in: () => Promise.resolve({ data: h.accountRows, error: null }),
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  }),
}));

import { GET } from './route';

describe('GET /api/automations/cron', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.dueRows = [];
    h.accountRows = [];
    h.claimedIds = [];
  });

  it('skips paused, canceled, and expired-trialing accounts while processing active ones', async () => {
    h.dueRows = [
      {
        id: 'pending-paused',
        automation_id: 'auto-1',
        account_id: 'acc-paused',
        user_id: 'u-1',
        contact_id: 'c-1',
        log_id: null,
        parent_step_id: null,
        branch: null,
        next_step_position: 1,
        context: {},
      },
      {
        id: 'pending-expired',
        automation_id: 'auto-2',
        account_id: 'acc-expired',
        user_id: 'u-2',
        contact_id: 'c-2',
        log_id: null,
        parent_step_id: null,
        branch: null,
        next_step_position: 1,
        context: {},
      },
      {
        id: 'pending-active',
        automation_id: 'auto-3',
        account_id: 'acc-active',
        user_id: 'u-3',
        contact_id: 'c-3',
        log_id: null,
        parent_step_id: null,
        branch: null,
        next_step_position: 1,
        context: {},
      },
    ];
    h.accountRows = [
      {
        id: 'acc-paused',
        subscription_status: 'paused',
        current_period_end: null,
      },
      {
        id: 'acc-expired',
        subscription_status: 'trialing',
        current_period_end: '2020-01-01T00:00:00Z',
      },
      {
        id: 'acc-active',
        subscription_status: 'active',
        current_period_end: null,
      },
    ];

    const res = await GET(new Request('http://localhost/api/automations/cron'));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ processed: 1 });
    expect(h.claimedIds).toEqual(['pending-active']);
    expect(h.resumePendingExecution).toHaveBeenCalledTimes(1);
    expect(h.resumePendingExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'pending-active',
        account_id: 'acc-active',
      })
    );
  });
});
