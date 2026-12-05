import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH } from './route';

const mocks = vi.hoisted(() => ({
  requireApiKey: vi.fn(),
  updateMock: vi.fn(),
}));

vi.mock('@/lib/auth/api-context', () => ({
  requireApiKey: mocks.requireApiKey,
}));

const VISIT_ID = 'sv-11111111-1111-4111-a111-111111111111';
const FOREIGN_CONTACT_ID = '22222222-2222-4222-a222-222222222222';
const FOREIGN_PROPERTY_ID = '33333333-3333-4333-a333-333333333333';

const existingVisitRow = {
  id: VISIT_ID,
  account_id: 'acc_1',
  contact_id: null,
  property_id: null,
  scheduled_at: '2026-11-20T10:00:00Z',
  status: 'pending',
  reminded_24h: false,
  reminded_2h: false,
  notes: null,
  pickup_required: false,
  pickup_location: null,
  created_at: '2026-10-28T00:00:00Z',
  updated_at: '2026-10-28T00:00:00Z',
};

describe('PATCH /api/v1/site-visits/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects cross-tenant contact_id with 404 without updating', async () => {
    mocks.requireApiKey.mockResolvedValue({
      accountId: 'acc_1',
      supabase: {
        from: (table: string) => {
          if (table === 'site_visits') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: existingVisitRow,
                      error: null,
                    }),
                  }),
                }),
              }),
              update: mocks.updateMock,
            };
          }
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: null,
                    error: null,
                  }),
                }),
              }),
            }),
          };
        },
      },
    });

    const req = new Request(
      `http://localhost:3000/api/v1/site-visits/${VISIT_ID}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact_id: FOREIGN_CONTACT_ID }),
      }
    );

    const res = await PATCH(req, { params: Promise.resolve({ id: VISIT_ID }) });
    expect(res.status).toBe(404);
    expect(mocks.updateMock).not.toHaveBeenCalled();
  });

  it('rejects cross-tenant property_id with 404 without updating', async () => {
    mocks.requireApiKey.mockResolvedValue({
      accountId: 'acc_1',
      supabase: {
        from: (table: string) => {
          if (table === 'site_visits') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: existingVisitRow,
                      error: null,
                    }),
                  }),
                }),
              }),
              update: mocks.updateMock,
            };
          }
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: null,
                    error: null,
                  }),
                }),
              }),
            }),
          };
        },
      },
    });

    const req = new Request(
      `http://localhost:3000/api/v1/site-visits/${VISIT_ID}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ property_id: FOREIGN_PROPERTY_ID }),
      }
    );

    const res = await PATCH(req, { params: Promise.resolve({ id: VISIT_ID }) });
    expect(res.status).toBe(404);
    expect(mocks.updateMock).not.toHaveBeenCalled();
  });
});
