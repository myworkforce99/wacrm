import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  dueRows: [] as Array<Record<string, unknown>>,
  dueBroadcasts: [] as Array<Record<string, unknown>>,
  slaAutomations: [] as Array<Record<string, unknown>>,
  breachedConvs: [] as Array<Record<string, unknown>>,
  recentSlaLogs: [] as Array<Record<string, unknown>>,
  accountRows: [] as Array<Record<string, unknown>>,
  resumePendingExecution: vi.fn(),
  runAutomationsForTrigger: vi.fn(),
  claimBroadcastDelivery: vi.fn().mockResolvedValue(true),
  markBroadcastSending: vi.fn().mockResolvedValue(undefined),
  planBroadcastResume: vi.fn(),
  deliverBroadcast: vi.fn().mockResolvedValue(undefined),
  releaseBroadcastDelivery: vi.fn().mockResolvedValue(undefined),
  finalizeBroadcastStatus: vi.fn().mockResolvedValue(undefined),
  claimedIds: [] as string[],
}));

vi.mock('@/lib/cron/auth', () => ({
  verifyCronAuth: () => true,
}));

vi.mock('@/lib/automations/engine', () => ({
  resumePendingExecution: h.resumePendingExecution,
  runAutomationsForTrigger: h.runAutomationsForTrigger,
}));

vi.mock('@/lib/whatsapp/broadcast-resume', () => ({
  claimBroadcastDelivery: h.claimBroadcastDelivery,
  markBroadcastSending: h.markBroadcastSending,
  planBroadcastResume: h.planBroadcastResume,
  releaseBroadcastDelivery: h.releaseBroadcastDelivery,
}));

vi.mock('@/lib/whatsapp/broadcast-core', () => ({
  BroadcastError: class BroadcastError extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  },
  deliverBroadcast: h.deliverBroadcast,
  finalizeBroadcastStatus: h.finalizeBroadcastStatus,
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
      if (table === 'broadcasts') {
        return {
          select: () => ({
            eq: () => ({
              lte: () => ({
                order: () => ({
                  limit: () =>
                    Promise.resolve({ data: h.dueBroadcasts, error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'automations') {
        return {
          select: () => ({
            eq: () => ({
              eq: () =>
                Promise.resolve({ data: h.slaAutomations, error: null }),
            }),
          }),
        };
      }
      if (table === 'conversations') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                not: () => ({
                  lt: () => ({
                    limit: () =>
                      Promise.resolve({ data: h.breachedConvs, error: null }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'automation_logs') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                in: () => ({
                  gte: () =>
                    Promise.resolve({ data: h.recentSlaLogs, error: null }),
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
    h.dueBroadcasts = [];
    h.slaAutomations = [];
    h.breachedConvs = [];
    h.recentSlaLogs = [];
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

  it('delivers due scheduled broadcasts for active accounts', async () => {
    h.dueBroadcasts = [{ id: 'bc-1', account_id: 'acc-active' }];
    h.accountRows = [{ id: 'acc-active', subscription_status: 'active' }];
    const mockPlan = { broadcastId: 'bc-1', planned: [] };
    h.planBroadcastResume.mockResolvedValue({
      plan: mockPlan,
      remaining: 0,
      unsendable: 0,
    });

    const res = await GET(new Request('http://localhost/api/automations/cron'));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      processed: 0,
      scheduledBroadcasts: 1,
    });
    expect(h.claimBroadcastDelivery).toHaveBeenCalledWith(
      expect.anything(),
      'acc-active',
      'bc-1'
    );
    expect(h.markBroadcastSending).toHaveBeenCalledWith(
      expect.anything(),
      'bc-1'
    );
    expect(h.deliverBroadcast).toHaveBeenCalledWith(
      expect.anything(),
      mockPlan
    );
    expect(h.releaseBroadcastDelivery).toHaveBeenCalledWith(
      expect.anything(),
      'bc-1'
    );
  });

  it('sweeps sla_breach automations and skips already logged contacts', async () => {
    h.slaAutomations = [
      {
        id: 'sla-1',
        account_id: 'acc-active',
        trigger_config: { threshold_minutes: 30 },
      },
    ];
    h.accountRows = [{ id: 'acc-active', subscription_status: 'active' }];
    const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
    h.breachedConvs = [
      {
        id: 'conv-1',
        contact_id: 'c-1',
        first_unanswered_at: hourAgo,
        assigned_agent_id: null,
      },
      {
        id: 'conv-2',
        contact_id: 'c-2',
        first_unanswered_at: hourAgo,
        assigned_agent_id: 'u-1',
      },
    ];
    h.recentSlaLogs = [
      {
        contact_id: 'c-1',
        created_at: new Date().toISOString(),
      },
    ];

    const res = await GET(new Request('http://localhost/api/automations/cron'));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      processed: 0,
      slaBreaches: 1,
    });
    expect(h.runAutomationsForTrigger).toHaveBeenCalledTimes(1);
    expect(h.runAutomationsForTrigger).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-active',
        onlyAutomationId: 'sla-1',
        triggerType: 'sla_breach',
        contactId: 'c-2',
      })
    );
  });
});
