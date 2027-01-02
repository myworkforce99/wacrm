import { beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetRateLimitForTests } from '@/lib/rate-limit';

const h = vi.hoisted(() => ({
  account: null as Record<string, unknown> | null,
  existingPartner: null as Record<string, unknown> | null,
  existingContact: null as Record<string, unknown> | null,
  activeReg: null as Record<string, unknown> | null,
  insertedPartners: [] as Array<Record<string, unknown>>,
  insertedRegs: [] as Array<Record<string, unknown>>,
  insertedNotifs: [] as Array<Record<string, unknown>>,
  insertedDeals: [] as Array<Record<string, unknown>>,
  existingOpenDealId: null as string | null,
  updatedDeals: [] as Array<{ id: string; patch: Record<string, unknown> }>,
  createdContactResult: { id: 'contact-new-1', created: true },
}));

vi.mock('@/lib/integrations/ingest-lead', () => ({
  ensureConversationForContact: vi.fn(async () => ({
    id: 'conv-cp-1',
    assigned_agent_id: null,
  })),
  autoRouteIfConfigured: vi.fn(async () => 'agent-routed-1'),
}));

vi.mock('@/lib/automations/assignment-events', () => ({
  dispatchConversationAssigned: vi.fn(async () => {}),
}));

vi.mock('@/lib/automations/engine', () => ({
  runAutomationsForTrigger: vi.fn(async () => {}),
}));

vi.mock('@/lib/contacts/dedupe', async () => {
  const actual = await vi.importActual<typeof import('@/lib/contacts/dedupe')>(
    '@/lib/contacts/dedupe'
  );
  return {
    ...actual,
    findExistingContact: vi.fn(async () => h.existingContact),
  };
});

vi.mock('@/lib/api/v1/contacts', () => ({
  resolveAuditUserId: vi.fn(async () => 'owner-user-1'),
  findOrCreateContact: vi.fn(async () => h.createdContactResult),
}));

vi.mock('@/lib/push', () => ({
  sendPushToUser: vi.fn(async () => {}),
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({ data: h.account, error: null }),
            }),
          }),
        };
      }
      if (table === 'channel_partners') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({ data: h.existingPartner, error: null }),
              }),
            }),
          }),
          insert: (row: Record<string, unknown>) => {
            h.insertedPartners.push(row);
            return {
              select: () => ({
                single: () =>
                  Promise.resolve({
                    data: { id: 'partner-new-1', is_active: true },
                    error: null,
                  }),
              }),
            };
          },
        };
      }
      if (table === 'cp_registrations') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  gt: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: () =>
                          Promise.resolve({ data: h.activeReg, error: null }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
          }),
          insert: (row: Record<string, unknown>) => {
            h.insertedRegs.push(row);
            return {
              select: () => ({
                single: () =>
                  Promise.resolve({
                    data: {
                      id: 'reg-1',
                      protection_expires_at: row.protection_expires_at,
                    },
                    error: null,
                  }),
              }),
            };
          },
        };
      }
      if (table === 'lead_details') {
        return {
          upsert: () => Promise.resolve({ error: null }),
        };
      }
      if (table === 'contact_notes') {
        return {
          insert: () => Promise.resolve({ error: null }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: { id: 'prof-agent-routed-1' },
                    error: null,
                  }),
              }),
              in: () =>
                Promise.resolve({
                  data: [{ user_id: 'owner-user-1' }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'pipelines') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: { id: 'pipe-1' }, error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'pipeline_stages') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: { id: 'stage-0' }, error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'deals') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: () =>
                        Promise.resolve({
                          data: h.existingOpenDealId
                            ? { id: h.existingOpenDealId }
                            : null,
                          error: null,
                        }),
                    }),
                  }),
                }),
              }),
            }),
          }),
          update: (patch: Record<string, unknown>) => ({
            eq: (_col: string, id: string) => {
              h.updatedDeals.push({ id, patch });
              return Promise.resolve({ error: null });
            },
          }),
          insert: (row: Record<string, unknown>) => {
            h.insertedDeals.push(row);
            return Promise.resolve({ error: null });
          },
        };
      }
      if (table === 'notifications') {
        return {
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

import { POST } from './route';

describe('POST /api/public/cp/[slug]/register', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetRateLimitForTests();
    h.account = {
      id: 'acc-1',
      name: 'Skyline Realty',
      slug: 'skyline',
      cp_protection_days: 45,
      subscription_status: 'active',
      current_period_end: null,
    };
    h.existingPartner = null;
    h.existingContact = null;
    h.activeReg = null;
    h.insertedPartners = [];
    h.insertedRegs = [];
    h.insertedNotifs = [];
    h.insertedDeals = [];
    h.existingOpenDealId = null;
    h.updatedDeals = [];
    h.createdContactResult = { id: 'contact-new-1', created: true };
  });

  it('registers a new lead, creates CP record, protects for 45 days, and notifies admins', async () => {
    const res = await POST(
      new Request('https://example.com/api/public/cp/skyline/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cp_name: 'Vikram Mehta',
          cp_phone: '9876543210',
          cp_company: 'Mehta Estates',
          lead_name: 'Ananya Verma',
          lead_phone: '+919988776655',
          budget_text: '1.5 Cr',
          notes: 'Interested in 3BHK east facing',
        }),
      }),
      { params: Promise.resolve({ slug: 'skyline' }) }
    );

    expect(res.status).toBe(201);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.status).toBe('registered');
    expect(json.registrationId).toBe('reg-1');
    expect(typeof json.protectedUntil).toBe('string');
    expect(h.insertedPartners).toHaveLength(1);
    expect(h.insertedRegs).toHaveLength(1);
    expect(h.insertedNotifs[0]?.type).toBe('cp_lead_registered');
    expect(h.insertedDeals).toHaveLength(1);
    expect(h.insertedDeals[0]).toMatchObject({
      channel_partner_name: 'Vikram Mehta (Mehta Estates)',
      assigned_to: 'prof-agent-routed-1',
    });
  });

  it('rejects duplicate contacts with 409 and leaks zero PII', async () => {
    h.existingPartner = { id: 'partner-2', is_active: true };
    h.existingContact = {
      id: 'contact-existing-secret',
      name: 'Confidential Buyer Name',
      phone: '+919988776655',
      email: 'secret@example.com',
    };
    h.activeReg = {
      id: 'reg-other',
      channel_partner_id: 'partner-1',
      protection_expires_at: '2027-02-01T00:00:00.000Z',
    };

    const res = await POST(
      new Request('https://example.com/api/public/cp/skyline/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cp_name: 'Rival Broker',
          cp_phone: '9123456789',
          lead_name: 'Someone',
          lead_phone: '+919988776655',
        }),
      }),
      { params: Promise.resolve({ slug: 'skyline' }) }
    );

    expect(res.status).toBe(409);
    const raw = await res.text();
    expect(raw).toContain('already registered');
    expect(raw).not.toContain('Confidential Buyer Name');
    expect(raw).not.toContain('secret@example.com');
    expect(raw).not.toContain('partner-1');
  });

  it('returns already_protected when same CP re-submits their active protected lead', async () => {
    h.existingPartner = { id: 'partner-1', is_active: true };
    h.existingContact = { id: 'contact-1', phone: '+919988776655' };
    h.activeReg = {
      id: 'reg-own',
      channel_partner_id: 'partner-1',
      protection_expires_at: '2027-02-01T00:00:00.000Z',
    };

    const res = await POST(
      new Request('https://example.com/api/public/cp/skyline/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cp_name: 'Vikram Mehta',
          cp_phone: '9876543210',
          lead_name: 'Ananya Verma',
          lead_phone: '+919988776655',
        }),
      }),
      { params: Promise.resolve({ slug: 'skyline' }) }
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.status).toBe('already_protected');
    expect(json.registrationId).toBe('reg-own');
  });

  it('enriches an auto-created open deal instead of inserting a duplicate deal', async () => {
    h.existingOpenDealId = 'deal-auto-seeded-1';

    const res = await POST(
      new Request('https://example.com/api/public/cp/skyline/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cp_name: 'Vikram Mehta',
          cp_phone: '9876543210',
          cp_company: 'Mehta Estates',
          lead_name: 'Ananya Verma',
          lead_phone: '+919988776655',
          budget_text: '1.5 Cr',
        }),
      }),
      { params: Promise.resolve({ slug: 'skyline' }) }
    );

    expect(res.status).toBe(201);
    expect(h.insertedDeals).toHaveLength(0);
    expect(h.updatedDeals).toHaveLength(1);
    expect(h.updatedDeals[0]).toMatchObject({
      id: 'deal-auto-seeded-1',
      patch: {
        channel_partner_name: 'Vikram Mehta (Mehta Estates)',
        assigned_to: 'prof-agent-routed-1',
        value: 15_000_000,
      },
    });
  });
});
