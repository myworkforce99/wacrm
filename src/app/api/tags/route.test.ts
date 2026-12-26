import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getCurrentAccountMock } = vi.hoisted(() => ({
  getCurrentAccountMock: vi.fn(),
}));

vi.mock('@/lib/auth/account', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/auth/account')>(
      '@/lib/auth/account'
    );
  return {
    ...actual,
    getCurrentAccount: getCurrentAccountMock,
  };
});

import { UnauthorizedError } from '@/lib/auth/account';
import { GET } from './route';

describe('GET /api/tags', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    getCurrentAccountMock.mockRejectedValueOnce(new UnauthorizedError());
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns workspace tags ordered by name', async () => {
    const orderMock = vi.fn().mockResolvedValue({
      data: [{ id: 'tag-1', name: 'Hot Lead', color: '#ef4444' }],
      error: null,
    });
    const eqMock = vi.fn().mockReturnValue({ order: orderMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
    const fromMock = vi.fn().mockReturnValue({ select: selectMock });

    getCurrentAccountMock.mockResolvedValueOnce({
      accountId: 'acc-1',
      supabase: { from: fromMock },
    });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(fromMock).toHaveBeenCalledWith('tags');
    expect(selectMock).toHaveBeenCalledWith('id, name, color');
    expect(eqMock).toHaveBeenCalledWith('account_id', 'acc-1');
    const json = (await res.json()) as {
      tags: Array<{ id: string; name: string }>;
    };
    expect(json.tags).toEqual([
      { id: 'tag-1', name: 'Hot Lead', color: '#ef4444' },
    ]);
  });
});
