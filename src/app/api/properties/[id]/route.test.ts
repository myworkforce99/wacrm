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

  it('removes attached property-media files from storage on delete', async () => {
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    maybeSingleMock.mockResolvedValueOnce({
      data: {
        id: 'prop-2',
        title: 'Skyline Villa',
        images: [{ path: 'acc-1/img1.jpg', url: 'https://cdn/img1.jpg' }],
        documents: [{ path: 'acc-1/doc1.pdf', url: 'https://cdn/doc1.pdf' }],
      },
      error: null,
    });

    requireRoleMock.mockResolvedValueOnce({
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
        storage: {
          from: () => ({ remove: removeMock }),
        },
      },
    });

    const res = await DELETE(
      new Request('https://example.com/api/properties/prop-2', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'prop-2' }) }
    );
    expect(res.status).toBe(200);
    expect(removeMock).toHaveBeenCalledWith([
      'acc-1/img1.jpg',
      'acc-1/doc1.pdf',
    ]);
  });
});
