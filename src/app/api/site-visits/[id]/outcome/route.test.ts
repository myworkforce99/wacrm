import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { requireRole } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/automations/admin-client';

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: vi.fn(),
  };
});

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: vi.fn(),
}));

describe('POST /api/site-visits/[id]/outcome', () => {
  beforeEach(() => vi.clearAllMocks());

  it('logs hot outcome, closes task, adds note, and advances open deal stage', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      userId: 'agent-1',
      accountId: 'acc-1',
      role: 'agent',
      supabase: {} as never,
      account: {} as never,
    });

    const noteInsert = vi.fn().mockResolvedValue({ error: null });
    const dealUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const taskUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const taskInsert = vi.fn().mockResolvedValue({ error: null });

    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'site_visits') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'visit-1',
                account_id: 'acc-1',
                contact_id: 'contact-1',
                assigned_agent_id: 'agent-1',
                status: 'confirmed',
              },
              error: null,
            }),
            update: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'visit-1',
                      status: 'completed',
                      outcome: 'hot',
                    },
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        if (table === 'tasks') {
          return {
            update: vi.fn(() => ({
              eq: vi.fn(() => ({ eq: taskUpdateEq })),
            })),
            insert: taskInsert,
          };
        }
        if (table === 'contacts') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { name: 'Rohan', phone: '+919876543210' },
              error: null,
            }),
          };
        }
        if (table === 'contact_notes') {
          return { insert: noteInsert };
        }
        if (table === 'deals') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'deal-1',
                pipeline_id: 'pipe-1',
                stage_id: 'stage-visit',
              },
              error: null,
            }),
            update: vi.fn(() => ({ eq: dealUpdateEq })),
          };
        }
        if (table === 'pipeline_stages') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({
              data: [
                { id: 'stage-visit', name: 'Site Visit', position: 2 },
                { id: 'stage-neg', name: 'Negotiation', position: 3 },
              ],
              error: null,
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    };
    vi.mocked(supabaseAdmin).mockReturnValue(mockAdmin as never);

    const req = new Request(
      'http://localhost/api/site-visits/visit-1/outcome',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outcome: 'hot',
          feedback: 'Loved the 3BHK corner flat.',
          advance_deal: true,
        }),
      }
    );

    const res = await POST(req, { params: Promise.resolve({ id: 'visit-1' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.visit.status).toBe('completed');
    expect(json.dealAdvanced).toBe(true);
    expect(json.followUpTaskCreated).toBe(true);
    expect(noteInsert).toHaveBeenCalledTimes(1);
    expect(taskUpdateEq).toHaveBeenCalledTimes(1);
    expect(taskInsert).toHaveBeenCalledTimes(1);
    expect(dealUpdateEq).toHaveBeenCalledWith('id', 'deal-1');
  });

  it('auto-creates a new open deal when none exists for a hot visit', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      userId: 'agent-1',
      accountId: 'acc-1',
      role: 'agent',
      supabase: {} as never,
      account: {} as never,
    });

    const dealInsert = vi.fn().mockResolvedValue({ error: null });
    const taskInsert = vi.fn().mockResolvedValue({ error: null });

    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'site_visits') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'visit-2',
                account_id: 'acc-1',
                contact_id: 'contact-2',
                property_id: 'prop-2',
                assigned_agent_id: 'agent-1',
                status: 'confirmed',
              },
              error: null,
            }),
            update: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'visit-2',
                      status: 'completed',
                      outcome: 'hot',
                    },
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        if (table === 'tasks') {
          return {
            update: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn().mockResolvedValue({ error: null }),
              })),
            })),
            insert: taskInsert,
          };
        }
        if (table === 'contact_notes') {
          return { insert: vi.fn().mockResolvedValue({ error: null }) };
        }
        if (table === 'deals') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            insert: dealInsert,
          };
        }
        if (table === 'pipelines') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            maybeSingle: vi
              .fn()
              .mockResolvedValue({ data: { id: 'pipe-1' }, error: null }),
          };
        }
        if (table === 'pipeline_stages') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({
              data: [
                { id: 'st-1', name: 'New Lead', position: 0 },
                { id: 'st-2', name: 'Site Visit', position: 1 },
              ],
              error: null,
            }),
          };
        }
        if (table === 'properties') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { title: 'Palm Grove', price: 9500000, commission_pct: 2 },
              error: null,
            }),
          };
        }
        if (table === 'contacts') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { name: 'Meera', phone: '+919900011223' },
              error: null,
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'prof-agent-1' },
              error: null,
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    };
    vi.mocked(supabaseAdmin).mockReturnValue(mockAdmin as never);

    const req = new Request(
      'http://localhost/api/site-visits/visit-2/outcome',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outcome: 'hot',
          advance_deal: true,
        }),
      }
    );

    const res = await POST(req, { params: Promise.resolve({ id: 'visit-2' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.dealCreated).toBe(true);
    expect(dealInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        contact_id: 'contact-2',
        property_id: 'prop-2',
        pipeline_id: 'pipe-1',
        stage_id: 'st-2',
        assigned_to: 'prof-agent-1',
        value: 9500000,
        commission_pct: 2,
      })
    );
  });

  it('backfills property_id, value, and commission_pct onto an existing unlinked open deal', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      userId: 'agent-1',
      accountId: 'acc-1',
      role: 'agent',
      supabase: {} as never,
      account: {} as never,
    });

    const dealUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const dealUpdate = vi.fn(() => ({ eq: dealUpdateEq }));

    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'site_visits') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'visit-3',
                account_id: 'acc-1',
                contact_id: 'contact-3',
                property_id: 'prop-3',
                assigned_agent_id: 'agent-1',
                status: 'confirmed',
              },
              error: null,
            }),
            update: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'visit-3',
                      status: 'completed',
                      outcome: 'warm',
                    },
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        if (table === 'tasks') {
          return {
            update: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn().mockResolvedValue({ error: null }),
              })),
            })),
            insert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        if (table === 'contacts') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { name: 'Kabir', phone: '+919876500000' },
              error: null,
            }),
          };
        }
        if (table === 'contact_notes') {
          return { insert: vi.fn().mockResolvedValue({ error: null }) };
        }
        if (table === 'deals') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'deal-seed-1',
                pipeline_id: 'pipe-1',
                stage_id: 'st-neg',
                property_id: null,
                value: 0,
                commission_pct: null,
              },
              error: null,
            }),
            update: dealUpdate,
          };
        }
        if (table === 'properties') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { price: 12500000, commission_pct: 2.5 },
              error: null,
            }),
          };
        }
        if (table === 'pipeline_stages') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({
              data: [{ id: 'st-neg', name: 'Negotiation', position: 3 }],
              error: null,
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    };
    vi.mocked(supabaseAdmin).mockReturnValue(mockAdmin as never);

    const req = new Request(
      'http://localhost/api/site-visits/visit-3/outcome',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outcome: 'warm',
          advance_deal: true,
        }),
      }
    );

    const res = await POST(req, { params: Promise.resolve({ id: 'visit-3' }) });
    expect(res.status).toBe(200);
    expect(dealUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        property_id: 'prop-3',
        value: 12500000,
        commission_pct: 2.5,
      })
    );
  });
});
