import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE } from './route';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  supabase: {
    from: vi.fn(),
  },
}));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: mocks.getCurrentAccount,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi
    .fn()
    .mockImplementation(() => Promise.resolve(mocks.supabase)),
}));

describe('DELETE /api/social/accounts/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects agent role with 403', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'agent',
      accountId: 'acc-1',
    });

    const req = new NextRequest('http://localhost/api/social/accounts/acc-123');
    const res = await DELETE(req, {
      params: Promise.resolve({ id: 'acc-123' }),
    });
    expect(res.status).toBe(403);
  });

  it('allows admin to disconnect social account by setting is_active to false', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
    });

    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'acc-123', platform: 'instagram' },
              error: null,
            }),
          }),
        }),
      }),
    });

    mocks.supabase.from.mockReturnValue({
      update: updateMock,
    });

    const req = new NextRequest('http://localhost/api/social/accounts/acc-123');
    const res = await DELETE(req, {
      params: Promise.resolve({ id: 'acc-123' }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(updateMock).toHaveBeenCalledWith({ is_active: false });
  });

  it('clears MetaLeadAds connected flag when disconnecting a Facebook page', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
    });

    const socialUpdateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'fb-1', platform: 'facebook' },
              error: null,
            }),
          }),
        }),
      }),
    });

    const accountsUpdateEqMock = vi.fn().mockResolvedValue({ error: null });
    const accountsUpdateMock = vi.fn().mockReturnValue({
      eq: accountsUpdateEqMock,
    });

    mocks.supabase.from.mockImplementation((table: string) => {
      if (table === 'social_accounts') {
        return { update: socialUpdateMock };
      }
      if (table === 'accounts') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  portal_connections: {
                    MetaLeadAds: {
                      connected: true,
                      page_id: 'page-1',
                      page_name: 'Business Onboard',
                    },
                  },
                },
                error: null,
              }),
            }),
          }),
          update: accountsUpdateMock,
        };
      }
      return {};
    });

    const req = new NextRequest('http://localhost/api/social/accounts/fb-1');
    const res = await DELETE(req, {
      params: Promise.resolve({ id: 'fb-1' }),
    });
    expect(res.status).toBe(200);
    expect(accountsUpdateMock).toHaveBeenCalledWith({
      portal_connections: {
        MetaLeadAds: {
          connected: false,
          page_id: 'page-1',
          page_name: 'Business Onboard',
        },
      },
    });
    expect(accountsUpdateEqMock).toHaveBeenCalledWith('id', 'acc-1');
  });
});
