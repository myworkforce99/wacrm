import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

const { ForbiddenError } = await import('@/lib/auth/account');

describe('POST /api/whatsapp/templates/submit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.WHATSAPP_TEMPLATES_DRY_RUN = 'true';
  });

  it('rejects non-admin roles with 403', async () => {
    mocks.requireRole.mockRejectedValue(
      new ForbiddenError("This action requires the 'admin' role or higher")
    );

    const res = await POST(
      new Request('http://localhost/api/whatsapp/templates/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
    );

    expect(res.status).toBe(403);
    expect(mocks.requireRole).toHaveBeenCalledWith('admin');
  });

  it('upserts message_templates using account_id,name,language conflict key', async () => {
    mocks.upsert.mockReturnValue({
      select: () => ({
        single: vi.fn().mockResolvedValue({
          data: { id: 'tpl-1', name: 'welcome_msg', status: 'PENDING' },
          error: null,
        }),
      }),
    });

    mocks.requireRole.mockResolvedValue({
      supabase: {
        from: () => ({
          upsert: mocks.upsert,
        }),
      },
      accountId: 'acc-1',
      userId: 'user-admin-2',
      role: 'admin',
    });

    const res = await POST(
      new Request('http://localhost/api/whatsapp/templates/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'welcome_msg',
          category: 'Utility',
          language: 'en_US',
          body_text: 'Hello there!',
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        user_id: 'user-admin-2',
        name: 'welcome_msg',
        language: 'en_US',
      }),
      { onConflict: 'account_id,name,language' }
    );
  });
});
