import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  checkRateLimit: vi.fn().mockReturnValue({ success: true }),
}));

vi.mock('@/lib/auth/account', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/auth/account')>(
      '@/lib/auth/account'
    );
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/rate-limit', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/rate-limit')>(
      '@/lib/rate-limit'
    );
  return {
    ...actual,
    checkRateLimit: mocks.checkRateLimit,
  };
});

import { DELETE, POST } from './route';

describe('/api/account/demo-seed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockReturnValue({ success: true });
  });

  it('rejects non-admin callers with 403', async () => {
    mocks.requireRole.mockRejectedValueOnce(new ForbiddenError());
    const res = await POST();
    expect(res.status).toBe(403);
  });

  it('returns alreadySeeded idempotently when demo_seeded is true', async () => {
    const mockDb = { from: vi.fn() };
    mocks.requireRole.mockResolvedValueOnce({
      supabase: mockDb,
      accountId: 'acc-1',
      userId: 'user-1',
      account: { id: 'acc-1', settings: { demo_seeded: true } },
    });

    const res = await POST();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json).toEqual({ ok: true, alreadySeeded: true });
    expect(mockDb.from).not.toHaveBeenCalled();
  });

  it('cleans up demo_seed_ids and clears demo_seeded flag on DELETE', async () => {
    const deleteInMock = vi.fn().mockResolvedValue({ error: null });
    const updateEqMock = vi.fn().mockResolvedValue({ error: null });
    const mockDb = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'accounts') {
          return {
            update: vi.fn().mockReturnValue({ eq: updateEqMock }),
          };
        }
        return {
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({ in: deleteInMock }),
          }),
        };
      }),
    };

    mocks.requireRole.mockResolvedValueOnce({
      supabase: mockDb,
      accountId: 'acc-1',
      userId: 'user-1',
      account: {
        id: 'acc-1',
        settings: {
          timezone: 'Asia/Kolkata',
          demo_seeded: true,
          demo_seed_ids: {
            propertyIds: ['p1'],
            contactIds: ['c1'],
            dealIds: ['d1'],
            visitIds: ['v1'],
          },
        },
      },
    });

    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(deleteInMock).toHaveBeenCalledTimes(5);
    expect(updateEqMock).toHaveBeenCalledWith('id', 'acc-1');
  });
});
