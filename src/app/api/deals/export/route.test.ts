import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, UnauthorizedError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  selectArg: '',
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

const { GET } = await import('./route');

describe('GET /api/deals/export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectArg = '';
  });

  it('returns 401 when unauthenticated', async () => {
    mocks.requireRole.mockRejectedValue(new UnauthorizedError());
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns 403 when caller is below admin role', async () => {
    mocks.requireRole.mockRejectedValue(new ForbiddenError());
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it('qualifies pipeline_stages!deals_stage_id_fkey and exports CSV', async () => {
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      role: 'admin',
      supabase: {
        from: () => ({
          select: (cols: string) => {
            mocks.selectArg = cols;
            return {
              eq: () => ({
                order: async () => ({
                  data: [
                    {
                      id: 'd-1',
                      title: '3BHK Whitefield',
                      value: 15000000,
                      currency: 'INR',
                      status: 'open',
                      expected_close_date: '2026-12-31',
                      pipeline_stages: { name: 'Site Visit' },
                      contacts: {
                        name: 'Aarav',
                        email: 'aarav@example.com',
                        phone: '+919876543210',
                      },
                    },
                  ],
                  error: null,
                }),
              }),
            };
          },
        }),
      },
    });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(mocks.selectArg).toContain('pipeline_stages!deals_stage_id_fkey');
    const text = await res.text();
    expect(text).toContain('3BHK Whitefield');
    expect(text).toContain('Site Visit');
  });
});
