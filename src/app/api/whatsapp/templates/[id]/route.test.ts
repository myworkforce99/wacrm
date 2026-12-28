import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH, DELETE } from './route';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  editMessageTemplate: vi.fn(),
  deleteMessageTemplate: vi.fn(),
  ensureMediaHeaderHandle: vi.fn(),
  decrypt: vi.fn().mockReturnValue('plain-token'),
  fromMock: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/whatsapp/meta-api', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/whatsapp/meta-api')>();
  return {
    ...actual,
    editMessageTemplate: mocks.editMessageTemplate,
    deleteMessageTemplate: mocks.deleteMessageTemplate,
  };
});

vi.mock('@/lib/whatsapp/template-header-handle', () => ({
  ensureMediaHeaderHandle: mocks.ensureMediaHeaderHandle,
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: mocks.decrypt,
}));

const { UnauthorizedError, ForbiddenError } =
  await import('@/lib/auth/account');

const TEMPLATE_ID = '11111111-1111-4111-a111-111111111111';

describe('PATCH / DELETE /api/whatsapp/templates/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.WHATSAPP_TEMPLATES_DRY_RUN = 'true';
  });

  it('returns 401 when unauthenticated', async () => {
    mocks.requireRole.mockRejectedValue(new UnauthorizedError());

    const patchRes = await PATCH(
      new Request(`http://localhost/api/whatsapp/templates/${TEMPLATE_ID}`, {
        method: 'PATCH',
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: TEMPLATE_ID }) }
    );
    expect(patchRes.status).toBe(401);

    const delRes = await DELETE(
      new Request(`http://localhost/api/whatsapp/templates/${TEMPLATE_ID}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: TEMPLATE_ID }) }
    );
    expect(delRes.status).toBe(401);
  });

  it('returns 403 for agent and viewer on PATCH without calling Meta API', async () => {
    mocks.requireRole.mockRejectedValue(
      new ForbiddenError("This action requires the 'admin' role or higher")
    );

    const res = await PATCH(
      new Request(`http://localhost/api/whatsapp/templates/${TEMPLATE_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'welcome_msg',
          category: 'Utility',
          language: 'en_US',
          body_text: 'Hello world',
        }),
      }),
      { params: Promise.resolve({ id: TEMPLATE_ID }) }
    );

    expect(res.status).toBe(403);
    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
    expect(mocks.editMessageTemplate).not.toHaveBeenCalled();
  });

  it('returns 403 for agent and viewer on DELETE without calling Meta API', async () => {
    mocks.requireRole.mockRejectedValue(
      new ForbiddenError("This action requires the 'admin' role or higher")
    );

    const res = await DELETE(
      new Request(`http://localhost/api/whatsapp/templates/${TEMPLATE_ID}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: TEMPLATE_ID }) }
    );

    expect(res.status).toBe(403);
    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
    expect(mocks.deleteMessageTemplate).not.toHaveBeenCalled();
  });

  it('allows admin to PATCH template within their account', async () => {
    const updateAccountEq = vi.fn().mockReturnValue({
      select: () => ({
        single: vi.fn().mockResolvedValue({
          data: { id: TEMPLATE_ID, status: 'PENDING' },
          error: null,
        }),
      }),
    });

    mocks.fromMock.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: TEMPLATE_ID,
                name: 'welcome_msg',
                status: 'APPROVED',
                meta_template_id: 'meta-123',
                language: 'en_US',
              },
              error: null,
            }),
          }),
        }),
      }),
      update: () => ({
        eq: () => ({
          eq: updateAccountEq,
        }),
      }),
    });

    mocks.requireRole.mockResolvedValue({
      supabase: { from: mocks.fromMock },
      accountId: 'acc-1',
      userId: 'user-admin',
      role: 'admin',
    });

    const res = await PATCH(
      new Request(`http://localhost/api/whatsapp/templates/${TEMPLATE_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'welcome_msg',
          category: 'Utility',
          language: 'en_US',
          body_text: 'Updated body text',
        }),
      }),
      { params: Promise.resolve({ id: TEMPLATE_ID }) }
    );

    expect(res.status).toBe(200);
    expect(updateAccountEq).toHaveBeenCalledWith('account_id', 'acc-1');
  });

  it('allows admin to DELETE template scoped by account_id', async () => {
    const deleteAccountEq = vi.fn().mockResolvedValue({ error: null });

    mocks.fromMock.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: TEMPLATE_ID,
                name: 'welcome_msg',
                meta_template_id: 'meta-123',
              },
              error: null,
            }),
          }),
        }),
      }),
      delete: () => ({
        eq: () => ({
          eq: deleteAccountEq,
        }),
      }),
    });

    mocks.requireRole.mockResolvedValue({
      supabase: { from: mocks.fromMock },
      accountId: 'acc-1',
      userId: 'user-admin',
      role: 'admin',
    });

    const res = await DELETE(
      new Request(`http://localhost/api/whatsapp/templates/${TEMPLATE_ID}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: TEMPLATE_ID }) }
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ success: true, dry_run: true });
    expect(deleteAccountEq).toHaveBeenCalledWith('account_id', 'acc-1');
  });
});
