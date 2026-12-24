import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  decryptToken: vi.fn(),
  publishInstagramPost: vi.fn(),
  publishFacebookPost: vi.fn(),
  supabase: {
    from: vi.fn(),
  },
}));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: mocks.getCurrentAccount,
}));

vi.mock('@/lib/social/encryption', () => ({
  decryptToken: mocks.decryptToken,
  encryptToken: vi.fn(),
}));

vi.mock('@/lib/social/meta-api', () => ({
  publishInstagramPost: mocks.publishInstagramPost,
  publishFacebookPost: mocks.publishFacebookPost,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi
    .fn()
    .mockImplementation(() => Promise.resolve(mocks.supabase)),
}));

describe('POST /api/social/publish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects viewer role with 403', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'viewer',
      accountId: 'acc-1',
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('rejects agent role with 403 (drafts only, admin publishes)', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'agent',
      accountId: 'acc-1',
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('rejects request with missing post_id', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 404 when post is not found', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    mocks.supabase.from.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi
              .fn()
              .mockResolvedValue({ data: null, error: new Error('not found') }),
          }),
        }),
      }),
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-nonexistent' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it('successfully publishes instagram post and marks published', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });

    mocks.supabase.from.mockImplementation((table: string) => {
      if (table === 'social_posts') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: 'post-1',
                    account_id: 'acc-1',
                    media_url: 'https://storage/image.png',
                    caption: 'Beautiful apartment',
                    social_account: {
                      platform: 'instagram',
                      platform_user_id: 'ig-123',
                      access_token_enc: 'enc_token',
                    },
                  },
                  error: null,
                }),
              }),
            }),
          }),
          update: updateMock,
        };
      }
      return {};
    });

    mocks.decryptToken.mockReturnValue('decrypted_token');
    mocks.publishInstagramPost.mockResolvedValue({
      success: true,
      platform_post_id: 'meta-ig-post-999',
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.platform_post_id).toBe('meta-ig-post-999');

    // Verify status was updated to published
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'published',
        platform_post_id: 'meta-ig-post-999',
      })
    );
  });

  it('marks post as failed when meta returns error', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });

    mocks.supabase.from.mockImplementation((table: string) => {
      if (table === 'social_posts') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: 'post-1',
                    account_id: 'acc-1',
                    media_url: 'https://storage/image.png',
                    caption: 'Facebook post',
                    social_account: {
                      platform: 'facebook',
                      platform_user_id: 'page-456',
                      access_token_enc: 'enc_token',
                    },
                  },
                  error: null,
                }),
              }),
            }),
          }),
          update: updateMock,
        };
      }
      return {};
    });

    mocks.decryptToken.mockReturnValue('decrypted_token');
    mocks.publishFacebookPost.mockResolvedValue({
      success: false,
      error: 'Invalid OAuth access token',
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(502);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        failure_reason: 'Invalid OAuth access token',
      })
    );
  });

  it('rejects publishing when the social account is disconnected', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });

    mocks.supabase.from.mockImplementation((table: string) => {
      if (table === 'social_posts') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: 'post-1',
                    account_id: 'acc-1',
                    media_url: 'https://storage/image.png',
                    caption: 'Instagram post',
                    social_account: {
                      platform: 'instagram',
                      platform_user_id: 'ig-123',
                      access_token_enc: 'enc_token',
                      is_active: false,
                    },
                  },
                  error: null,
                }),
              }),
            }),
          }),
          update: updateMock,
        };
      }
      return {};
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.decryptToken).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        failure_reason: 'Social account is disconnected',
      })
    );
  });

  it('returns idempotently without re-publishing when post is already published', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });

    mocks.supabase.from.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: {
                id: 'post-1',
                account_id: 'acc-1',
                status: 'published',
                platform_post_id: 'ig-post-999',
                media_url: 'https://storage/image.png',
                social_account: {
                  platform: 'instagram',
                  platform_user_id: 'ig-123',
                  access_token_enc: 'enc_token',
                  is_active: true,
                },
              },
              error: null,
            }),
          }),
        }),
      }),
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      success: true,
      platform_post_id: 'ig-post-999',
      already_published: true,
    });
    expect(mocks.publishInstagramPost).not.toHaveBeenCalled();
  });

  it('rejects mismatched internal secret length without throwing', async () => {
    process.env.INTERNAL_API_SECRET = 'super-secret-123';
    mocks.getCurrentAccount.mockRejectedValueOnce(new Error('no session'));

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      headers: { 'x-internal-secret': 'short' },
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('returns 503 when global social_publishing_enabled kill-switch is off', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      account: { plan_tier: 'growth', subscription_status: 'active' },
    });
    const statusMod = await import('@/lib/platform/status');
    const spy = vi
      .spyOn(statusMod, 'loadPlatformControlStatus')
      .mockResolvedValueOnce({
        ...statusMod.DEFAULT_PLATFORM_CONTROL_STATUS,
        social_publishing_enabled: false,
        maintenance_banner_message: 'Social publishing paused during outage',
      });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.code).toBe('service_paused_by_operator');
    spy.mockRestore();
  });

  it('rejects suspended (paused) workspace with 402 subscription_inactive', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      account: {
        plan_tier: 'growth',
        subscription_status: 'paused',
        current_period_end: null,
      },
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(402);
    await expect(res.json()).resolves.toMatchObject({
      code: 'subscription_inactive',
    });
  });

  it('rejects starter plan with 403 plan_upgrade_required', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      account: {
        plan_tier: 'starter',
        subscription_status: 'active',
        current_period_end: null,
      },
    });

    const req = new NextRequest('http://localhost/api/social/publish', {
      method: 'POST',
      body: JSON.stringify({ post_id: 'post-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({
      code: 'plan_upgrade_required',
      feature: 'social_media',
    });
  });
});
