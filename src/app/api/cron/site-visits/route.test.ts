import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { sendPushToUser } from '@/lib/push';

const h = vi.hoisted(() => ({
  visits24h: [] as Array<Record<string, unknown>>,
  visits2h: [] as Array<Record<string, unknown>>,
  noShows: [] as Array<Record<string, unknown>>,
  needOutcome: [] as Array<Record<string, unknown>>,
  notifs: [] as Array<Record<string, unknown>>,
  updatedVisits: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/cron/auth', () => ({
  verifyCronAuth: () => true,
}));

vi.mock('@/lib/automations/engine', () => ({
  runAutomationsForTrigger: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/push', () => ({
  sendPushToAccount: vi.fn().mockResolvedValue(undefined),
  sendPushToUser: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      if (table === 'accounts') {
        return {
          select: () =>
            Promise.resolve({
              data: [
                {
                  id: 'acc-1',
                  settings: { timezone: 'Asia/Kolkata' },
                  subscription_status: 'active',
                  current_period_end: null,
                },
              ],
              error: null,
            }),
        };
      }
      if (table === 'site_visits') {
        let eqStatus: string | null = null;
        let hasIsNull = false;
        const chain = {
          select: () => chain,
          eq: (col: string, val: string) => {
            if (col === 'status') eqStatus = val;
            return chain;
          },
          is: () => {
            hasIsNull = true;
            return chain;
          },
          gte: () => chain,
          lte: () => {
            if (eqStatus === 'pending') {
              return Promise.resolve({ data: h.visits24h, error: null });
            }
            return Promise.resolve({ data: h.visits2h, error: null });
          },
          lt: () => {
            if (hasIsNull) return chain;
            return Promise.resolve({ data: h.noShows, error: null });
          },
          limit: () => Promise.resolve({ data: h.needOutcome, error: null }),
          update: (payload: Record<string, unknown>) => {
            h.updatedVisits.push(payload);
            return { eq: () => Promise.resolve({ error: null }) };
          },
        };
        return chain;
      }
      if (table === 'notifications') {
        return {
          insert: (row: Record<string, unknown>) => {
            h.notifs.push(row);
            return Promise.resolve({ error: null });
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  }),
}));

describe('GET /api/cron/site-visits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.visits24h = [];
    h.visits2h = [];
    h.noShows = [];
    h.needOutcome = [];
    h.notifs = [];
    h.updatedVisits = [];
  });

  it('prompts assigned agent for post-visit outcome on confirmed visits past grace period', async () => {
    h.needOutcome = [
      {
        id: 'visit-99',
        account_id: 'acc-1',
        contact_id: 'contact-1',
        assigned_agent_id: 'agent-1',
        contacts: { name: 'Ananya' },
        properties: { title: 'Palm Grove' },
      },
    ];

    const res = await GET(new Request('http://localhost/api/cron/site-visits'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.promptedOutcomes).toBe(1);
    expect(h.notifs).toHaveLength(1);
    expect(h.notifs[0].type).toBe('visit_outcome');
    expect(sendPushToUser).toHaveBeenCalledWith(
      'agent-1',
      expect.objectContaining({ url: '/site-visits?outcome=visit-99' })
    );
  });
});
