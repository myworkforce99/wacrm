import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, UnauthorizedError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

const { DELETE } = await import('./route');

function makeSupabaseMock(opts: {
  existing?: { id: string; status: string } | null;
  fetchError?: { message: string } | null;
  deleteError?: { message: string } | null;
}) {
  const maybeSingle = vi.fn().mockResolvedValue({
    data: opts.existing ?? null,
    error: opts.fetchError ?? null,
  });

  const selectChain = {
    eq: vi.fn().mockReturnThis(),
    maybeSingle,
  };

  const deleteEq2 = vi.fn().mockResolvedValue({
    error: opts.deleteError ?? null,
  });
  const deleteEq1 = vi.fn().mockReturnValue({ eq: deleteEq2 });

  const from = vi.fn((table: string) => {
    if (table !== 'broadcasts') {
      throw new Error(`Unexpected table: ${table}`);
    }
    return {
      select: vi.fn().mockReturnValue(selectChain),
      delete: vi.fn().mockReturnValue({ eq: deleteEq1 }),
    };
  });

  return {
    supabase: { from },
    selectChain,
    deleteEq1,
    deleteEq2,
  };
}

describe('DELETE /api/whatsapp/broadcast/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mocks.requireRole.mockRejectedValue(new UnauthorizedError());

    const res = await DELETE(
      new Request('http://localhost/api/whatsapp/broadcast/b-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'b-1' }) }
    );

    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
    expect(res.status).toBe(401);
  });

  it('returns 403 for non-admin callers (agent / viewer)', async () => {
    mocks.requireRole.mockRejectedValue(
      new ForbiddenError("This action requires the 'admin' role or higher")
    );

    const res = await DELETE(
      new Request('http://localhost/api/whatsapp/broadcast/b-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'b-1' }) }
    );

    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
    expect(res.status).toBe(403);
  });

  it('returns 404 when broadcast does not exist in account', async () => {
    const { supabase } = makeSupabaseMock({ existing: null });
    mocks.requireRole.mockResolvedValue({
      supabase,
      accountId: 'acc-1',
      userId: 'u-1',
    });

    const res = await DELETE(
      new Request('http://localhost/api/whatsapp/broadcast/b-missing', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'b-missing' }) }
    );

    expect(res.status).toBe(404);
  });

  it('returns 409 when broadcast status is sending', async () => {
    const { supabase } = makeSupabaseMock({
      existing: { id: 'b-1', status: 'sending' },
    });
    mocks.requireRole.mockResolvedValue({
      supabase,
      accountId: 'acc-1',
      userId: 'u-1',
    });

    const res = await DELETE(
      new Request('http://localhost/api/whatsapp/broadcast/b-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'b-1' }) }
    );

    expect(res.status).toBe(409);
  });

  it('deletes draft/completed/failed broadcasts scoped to account_id', async () => {
    const { supabase, deleteEq1, deleteEq2 } = makeSupabaseMock({
      existing: { id: 'b-1', status: 'completed' },
    });
    mocks.requireRole.mockResolvedValue({
      supabase,
      accountId: 'acc-1',
      userId: 'u-1',
    });

    const res = await DELETE(
      new Request('http://localhost/api/whatsapp/broadcast/b-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'b-1' }) }
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, id: 'b-1' });
    expect(deleteEq1).toHaveBeenCalledWith('id', 'b-1');
    expect(deleteEq2).toHaveBeenCalledWith('account_id', 'acc-1');
  });
});
