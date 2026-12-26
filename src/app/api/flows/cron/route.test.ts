import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  activeRuns: [] as Array<Record<string, unknown>>,
  accountRows: [] as Array<Record<string, unknown>>,
  updatedIds: [] as string[],
  eventsInserted: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/cron/auth', () => ({
  verifyCronAuth: () => true,
}));

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      if (table === 'flow_runs') {
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: h.activeRuns, error: null }),
          }),
          update: () => ({
            eq: (_col: string, id: string) => ({
              eq: () => ({
                select: () => {
                  h.updatedIds.push(id);
                  return Promise.resolve({ data: [{ id }], error: null });
                },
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
      if (table === 'flow_run_events') {
        return {
          insert: (row: Record<string, unknown>) => {
            h.eventsInserted.push(row);
            return Promise.resolve({ error: null });
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  }),
}));

import { GET } from './route';

describe('GET /api/flows/cron', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.activeRuns = [];
    h.accountRows = [];
    h.updatedIds = [];
    h.eventsInserted = [];
  });

  it('skips blocked accounts when sweeping stale flow runs', async () => {
    const staleTimestamp = new Date(
      Date.now() - 48 * 60 * 60 * 1000
    ).toISOString();

    h.activeRuns = [
      {
        id: 'run-blocked',
        flow_id: 'f-1',
        account_id: 'acc-paused',
        user_id: 'u-1',
        contact_id: 'c-1',
        last_advanced_at: staleTimestamp,
        flows: { fallback_policy: { on_timeout_hours: 24 } },
      },
      {
        id: 'run-active',
        flow_id: 'f-2',
        account_id: 'acc-active',
        user_id: 'u-2',
        contact_id: 'c-2',
        last_advanced_at: staleTimestamp,
        flows: { fallback_policy: { on_timeout_hours: 24 } },
      },
    ];
    h.accountRows = [
      {
        id: 'acc-paused',
        subscription_status: 'paused',
        current_period_end: null,
      },
      {
        id: 'acc-active',
        subscription_status: 'active',
        current_period_end: null,
      },
    ];

    const res = await GET(new Request('http://localhost/api/flows/cron'));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ swept: 1 });
    expect(h.updatedIds).toEqual(['run-active']);
    expect(h.eventsInserted).toHaveLength(1);
    expect(h.eventsInserted[0].flow_run_id).toBe('run-active');
  });
});
