import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const requireRoleMock = vi.fn();
const recordAuditLogMock = vi.fn();
const cancelSubMock = vi.fn();
const deleteUserMock = vi.fn();
const rpcMock = vi.fn();

const accountsSelectMaybeSingle = vi.fn();
const accountsDeleteEq = vi.fn();
const profilesNeqMock = vi.fn();
const whatsappDeleteEq = vi.fn();
const socialDeleteEq = vi.fn();
const apiKeysDeleteEq = vi.fn();
const storageListMock = vi.fn();
const storageRemoveMock = vi.fn();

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

vi.mock('@/lib/billing/stripe', () => ({
  getStripeClient: () => ({
    subscriptions: { cancel: cancelSubMock },
  }),
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: accountsSelectMaybeSingle }),
          }),
          delete: () => ({ eq: accountsDeleteEq }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({ neq: profilesNeqMock }),
          }),
        };
      }
      if (table === 'whatsapp_config') {
        return { delete: () => ({ eq: whatsappDeleteEq }) };
      }
      if (table === 'social_accounts') {
        return { delete: () => ({ eq: socialDeleteEq }) };
      }
      if (table === 'api_keys') {
        return { delete: () => ({ eq: apiKeysDeleteEq }) };
      }
      return {};
    },
    auth: {
      admin: {
        deleteUser: deleteUserMock,
      },
    },
    storage: {
      from: (bucket: string) => ({
        list: (prefix: string, opts?: unknown) =>
          storageListMock(bucket, prefix, opts),
        remove: (paths: string[]) => storageRemoveMock(bucket, paths),
      }),
    },
  }),
}));

import { DELETE } from './route';
import { __resetRateLimitForTests } from '@/lib/rate-limit';

describe('DELETE /api/account', () => {
  const origStripe = process.env.STRIPE_SECRET_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    __resetRateLimitForTests();
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    requireRoleMock.mockResolvedValue({
      userId: 'user-owner',
      accountId: 'acc-1',
      role: 'owner',
      account: { id: 'acc-1', name: 'Apex Realty' },
      supabase: { rpc: rpcMock },
    });
    accountsSelectMaybeSingle.mockResolvedValue({
      data: { id: 'acc-1', stripe_subscription_id: 'sub_123' },
      error: null,
    });
    profilesNeqMock.mockResolvedValue({ data: [], error: null });
    whatsappDeleteEq.mockResolvedValue({ error: null });
    socialDeleteEq.mockResolvedValue({ error: null });
    apiKeysDeleteEq.mockResolvedValue({ error: null });
    accountsDeleteEq.mockResolvedValue({ error: null });
    cancelSubMock.mockResolvedValue({ id: 'sub_123', status: 'canceled' });
    deleteUserMock.mockResolvedValue({ error: null });
    storageListMock.mockResolvedValue({ data: [], error: null });
    storageRemoveMock.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    process.env.STRIPE_SECRET_KEY = origStripe;
  });

  it('rejects non-owners with 403', async () => {
    requireRoleMock.mockRejectedValueOnce(
      new ForbiddenError("This action requires the 'owner' role or higher")
    );
    const res = await DELETE(
      new Request('https://example.com/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ confirmName: 'Apex Realty' }),
      })
    );
    expect(res.status).toBe(403);
    expect(accountsDeleteEq).not.toHaveBeenCalled();
  });

  it('rejects mismatched workspace confirmation name with 400', async () => {
    const res = await DELETE(
      new Request('https://example.com/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ confirmName: 'Wrong Name' }),
      })
    );
    expect(res.status).toBe(400);
    expect(cancelSubMock).not.toHaveBeenCalled();
    expect(accountsDeleteEq).not.toHaveBeenCalled();
  });

  it('cancels Stripe sub, scrubs tokens, deletes account & auth user for owner', async () => {
    profilesNeqMock.mockResolvedValueOnce({
      data: [{ user_id: 'user-agent-2' }],
      error: null,
    });
    rpcMock.mockResolvedValueOnce({ error: null });

    const res = await DELETE(
      new Request('https://example.com/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ confirmName: 'Apex Realty' }),
      })
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      deletedAccountId: string;
    };
    expect(json.ok).toBe(true);
    expect(json.deletedAccountId).toBe('acc-1');
    expect(cancelSubMock).toHaveBeenCalledWith('sub_123');
    expect(rpcMock).toHaveBeenCalledWith('remove_account_member', {
      p_user_id: 'user-agent-2',
    });
    expect(whatsappDeleteEq).toHaveBeenCalledWith('account_id', 'acc-1');
    expect(socialDeleteEq).toHaveBeenCalledWith('account_id', 'acc-1');
    expect(apiKeysDeleteEq).toHaveBeenCalledWith('account_id', 'acc-1');
    expect(accountsDeleteEq).toHaveBeenCalledWith('id', 'acc-1');
    expect(deleteUserMock).toHaveBeenCalledWith('user-owner');
  });

  it('purges account-scoped storage objects across chat-media, social-media, flow-media, and avatars', async () => {
    storageListMock.mockImplementation((bucket: string, prefix: string) => {
      if (bucket === 'chat-media' && prefix === 'account-acc-1') {
        return Promise.resolve({
          data: [
            { id: 'f1', name: 'brochure.pdf' },
            { id: null, name: 'inbound' },
          ],
          error: null,
        });
      }
      if (bucket === 'chat-media' && prefix === 'account-acc-1/inbound') {
        return Promise.resolve({
          data: [{ id: 'f2', name: 'photo.jpg' }],
          error: null,
        });
      }
      if (bucket === 'social-media' && prefix === 'account-acc-1') {
        return Promise.resolve({
          data: [{ id: 'f3', name: 'post.webp' }],
          error: null,
        });
      }
      if (bucket === 'avatars' && prefix === 'user-owner') {
        return Promise.resolve({
          data: [{ id: 'f4', name: 'avatar.png' }],
          error: null,
        });
      }
      return Promise.resolve({ data: [], error: null });
    });

    const res = await DELETE(
      new Request('https://example.com/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ confirmName: 'Apex Realty' }),
      })
    );

    expect(res.status).toBe(200);
    expect(storageRemoveMock).toHaveBeenCalledWith('chat-media', [
      'account-acc-1/brochure.pdf',
      'account-acc-1/inbound/photo.jpg',
    ]);
    expect(storageRemoveMock).toHaveBeenCalledWith('social-media', [
      'account-acc-1/post.webp',
    ]);
    expect(storageRemoveMock).toHaveBeenCalledWith('avatars', [
      'user-owner/avatar.png',
    ]);
  });
});
