import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const requireRoleMock = vi.fn();
const recordAuditLogMock = vi.fn();
const maybeSingleMock = vi.fn();

vi.mock('@/lib/auth/account', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/auth/account')>(
      '@/lib/auth/account'
    );
  return {
    ...actual,
    requireRole: (...args: unknown[]) => requireRoleMock(...args),
  };
});

vi.mock('@/lib/audit/log', () => ({
  recordAuditLog: (...args: unknown[]) => recordAuditLogMock(...args),
}));

import { DELETE } from './route';

describe('DELETE /api/properties/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    maybeSingleMock.mockResolvedValue({
      data: { id: 'prop-1', title: 'Skyline Villa' },
      error: null,
    });
    requireRoleMock.mockResolvedValue({
      userId: 'u-admin',
      accountId: 'acc-1',
      role: 'admin',
      supabase: {
        from: () => ({
          delete: () => ({
            eq: () => ({
              eq: () => ({
                select: () => ({ maybeSingle: maybeSingleMock }),
              }),
            }),
          }),
        }),
      },
    });
  });

  it('rejects agents and viewers with 403', async () => {
    requireRoleMock.mockRejectedValueOnce(new ForbiddenError());
    const res = await DELETE(
      new Request('https://example.com/api/properties/prop-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'prop-1' }) }
    );
    expect(res.status).toBe(403);
    expect(recordAuditLogMock).not.toHaveBeenCalled();
  });

  it('deletes property scoped by accountId and records audit log', async () => {
    const res = await DELETE(
      new Request('https://example.com/api/properties/prop-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'prop-1' }) }
    );
    expect(res.status).toBe(200);
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-1',
        actorUserId: 'u-admin',
        action: 'property.deleted',
        entityId: 'prop-1',
      })
    );
  });
});
