import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { sendPushToAccount, sendPushToUser } from '@/lib/push';
import { runAutomationsForTrigger } from '@/lib/automations/engine';

const h = vi.hoisted(() => ({
  visits24h: [] as Array<Record<string, unknown>>,
  visits2h: [] as Array<Record<string, unknown>>,
  noShows: [] as Array<Record<string, unknown>>,
  needOutcome: [] as Array<Record<string, unknown>>,
  managers: [{ user_id: 'owner-1' }] as Array<{ user_id: string }>,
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
      if (table === 'account_members') {
        return {
          select: () => ({
            eq: () => ({
              in: () => Promise.resolve({ data: h.managers, error: null }),
            }),
          }),
        };
      }
      if (table === 'site_visits') {
        let eqStatus: string | null = null;
        let usedInStatus = false;
        let usedNotPrompted = false;
        const chain = {
          select: () => chain,
          eq: (col: string, val: string) => {
            if (col === 'status') eqStatus = val;
            return chain;
          },
          in: () => {
            usedInStatus = true;
            return chain;
          },
          not: () => {
            usedNotPrompted = true;
            return chain;
          },
          is: () => chain,
          gte: () => chain,
          lte: () => {
            if (eqStatus === 'pending') {
              return Promise.resolve({ data: h.visits24h, error: null });
            }
            return Promise.resolve({ data: h.visits2h, error: null });
          },
          lt: () => {
            if (usedNotPrompted) {
              return Promise.resolve({ data: h.noShows, error: null });
            }
            if (usedInStatus) return chain;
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
    h.managers = [{ user_id: 'owner-1' }];
    h.notifs = [];
    h.updatedVisits = [];
  });

  it('prompts assigned agent with site_visit_id and action_url for overdue confirmed/pending visits', async () => {
    h.needOutcome = [
      {
        id: 'visit-99',
        account_id: 'acc-1',
        contact_id: 'contact-1',
        assigned_agent_id: 'agent-1',
        status: 'pending',
        contacts: { name: 'Ananya' },
        properties: { title: 'Palm Grove' },
      },
    ];

    const res = await GET(new Request('http://localhost/api/cron/site-visits'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.promptedOutcomes).toBe(1);
    expect(json.processedNoShows).toBe(0);
    expect(h.notifs).toHaveLength(1);
    expect(h.notifs[0]).toMatchObject({
      type: 'visit_outcome',
      site_visit_id: 'visit-99',
      action_url: '/site-visits?outcome=visit-99',
    });
    expect(sendPushToUser).toHaveBeenCalledWith(
      'agent-1',
      expect.objectContaining({ url: '/site-visits?outcome=visit-99' })
    );
  });

  it('inserts admin notifications when prompting an unassigned visit', async () => {
    h.needOutcome = [
      {
        id: 'visit-unassigned',
        account_id: 'acc-1',
        contact_id: 'contact-2',
        assigned_agent_id: null,
        status: 'confirmed',
        contacts: { name: 'Vikram' },
        properties: { title: 'Skyline Villa' },
      },
    ];

    const res = await GET(new Request('http://localhost/api/cron/site-visits'));
    expect(res.status).toBe(200);
    expect(h.notifs).toHaveLength(1);
    expect(h.notifs[0].user_id).toBe('owner-1');
    expect(h.notifs[0].action_url).toBe(
      '/site-visits?outcome=visit-unassigned'
    );
    expect(sendPushToAccount).toHaveBeenCalled();
  });

  it('forwards pickup_required, pickup_location, and pickup_time in T-2h reminders', async () => {
    h.visits2h = [
      {
        id: 'visit-2h',
        account_id: 'acc-1',
        contact_id: 'contact-3',
        scheduled_at: '2027-01-03T10:00:00.000Z',
        pickup_required: true,
        pickup_location: 'Hinjewadi Phase 2 Gate',
        contacts: { name: 'Meera' },
        properties: {
          title: 'Crest Towers',
          maps_url: 'https://maps.google.com/?q=1',
        },
      },
    ];

    const res = await GET(new Request('http://localhost/api/cron/site-visits'));
    expect(res.status).toBe(200);
    expect(runAutomationsForTrigger).toHaveBeenCalledWith(
      expect.objectContaining({
        triggerType: 'visit_reminder_2h',
        context: expect.objectContaining({
          vars: expect.objectContaining({
            pickup_required: 'yes',
            pickup_location: 'Hinjewadi Phase 2 Gate',
            pickup_time: expect.any(String),
          }),
        }),
      })
    );
  });
});
