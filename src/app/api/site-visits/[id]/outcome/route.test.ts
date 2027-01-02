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
    expect(noteInsert).toHaveBeenCalledTimes(1);
    expect(taskUpdateEq).toHaveBeenCalledTimes(1);
    expect(dealUpdateEq).toHaveBeenCalledWith('id', 'deal-1');
  });
});
