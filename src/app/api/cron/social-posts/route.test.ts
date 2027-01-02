import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const {
  mockVerifyCronAuth,
  mockFrom,
  mockDecryptToken,
  mockPublishInstagramPost,
  mockPublishFacebookPost,
} = vi.hoisted(() => ({
  mockVerifyCronAuth: vi.fn(),
  mockFrom: vi.fn(),
  mockDecryptToken: vi.fn(),
  mockPublishInstagramPost: vi.fn(),
  mockPublishFacebookPost: vi.fn(),
}));

vi.mock('@/lib/cron/auth', () => ({
  verifyCronAuth: (...args: unknown[]) => mockVerifyCronAuth(...args),
}));

const { mockIsPlatformServiceEnabled } = vi.hoisted(() => ({
  mockIsPlatformServiceEnabled: vi.fn(),
}));

vi.mock('@/lib/platform/status', () => ({
  isPlatformServiceEnabled: (...args: unknown[]) =>
    mockIsPlatformServiceEnabled(...args),
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({ from: mockFrom }),
}));

vi.mock('@/lib/social/encryption', () => ({
  decryptToken: (...args: unknown[]) => mockDecryptToken(...args),
}));

vi.mock('@/lib/social/meta-api', () => ({
  publishInstagramPost: (...args: unknown[]) =>
    mockPublishInstagramPost(...args),
  publishFacebookPost: (...args: unknown[]) => mockPublishFacebookPost(...args),
}));

vi.mock('@/lib/push', () => ({
  sendPushToUser: vi.fn().mockResolvedValue(undefined),
}));

describe('/api/cron/social-posts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsPlatformServiceEnabled.mockResolvedValue(true);
  });

  it('returns 401 when cron auth fails', async () => {
    mockVerifyCronAuth.mockReturnValue(false);
    const res = await GET(
      new Request('https://crm.example.com/api/cron/social-posts')
    );
    expect(res.status).toBe(401);
  });

  it('claims and publishes due scheduled posts once', async () => {
    mockVerifyCronAuth.mockReturnValue(true);
    mockDecryptToken.mockReturnValue('plain-token');
    mockPublishFacebookPost.mockResolvedValue({
      success: true,
      platform_post_id: 'fb_post_1',
    });

    const selectDueQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      lt: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'post_1',
            caption: 'Scheduled launch',
            media_url: 'https://cdn.example.com/photo.jpg',
            retry_count: 0,
            social_account: {
              platform: 'facebook',
              platform_user_id: 'page_123',
              access_token_enc: 'enc',
              is_active: true,
            },
          },
        ],
        error: null,
      }),
    };

    const claimQuery = {
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'post_1' } }),
    };

    const finalUpdateEq = vi.fn().mockResolvedValue({ error: null });

    let updateCalls = 0;
    mockFrom.mockImplementation(() => ({
      select: selectDueQuery.select,
      eq: selectDueQuery.eq,
      lte: selectDueQuery.lte,
      lt: selectDueQuery.lt,
      order: selectDueQuery.order,
      limit: selectDueQuery.limit,
      update: () => {
        updateCalls++;
        if (updateCalls === 1) return claimQuery;
        return { eq: finalUpdateEq };
      },
    }));

    const res = await GET(
      new Request('https://crm.example.com/api/cron/social-posts')
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ processed: 1, published: 1, failed: 0 });
    expect(mockPublishFacebookPost).toHaveBeenCalledWith({
      pageId: 'page_123',
      accessToken: 'plain-token',
      imageUrl: 'https://cdn.example.com/photo.jpg',
      caption: 'Scheduled launch',
    });
  });

  it('returns 503 when global social_publishing_enabled kill-switch is off', async () => {
    mockVerifyCronAuth.mockReturnValue(true);
    mockIsPlatformServiceEnabled.mockResolvedValue(false);

    const res = await GET(
      new Request('https://crm.example.com/api/cron/social-posts')
    );

    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      code: 'service_paused_by_operator',
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('skips scheduled posts belonging to paused/canceled workspaces', async () => {
    mockVerifyCronAuth.mockReturnValue(true);

    const selectDueQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      lt: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'post_paused',
            caption: 'Suspended tenant post',
            media_url: 'https://cdn.example.com/photo.jpg',
            retry_count: 0,
            account: {
              subscription_status: 'paused',
              current_period_end: null,
            },
            social_account: {
              platform: 'facebook',
              platform_user_id: 'page_123',
              access_token_enc: 'enc',
              is_active: true,
            },
          },
        ],
        error: null,
      }),
    };

    mockFrom.mockImplementation(() => selectDueQuery);

    const res = await GET(
      new Request('https://crm.example.com/api/cron/social-posts')
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      processed: 0,
      published: 0,
      failed: 0,
    });
    expect(mockPublishFacebookPost).not.toHaveBeenCalled();
  });

  it('notifies workspace owner when a scheduled post fails permanently', async () => {
    mockVerifyCronAuth.mockReturnValue(true);
    mockDecryptToken.mockReturnValue('plain-token');
    mockPublishFacebookPost.mockResolvedValue({
      success: false,
      isAuthError: true,
      error: 'OAuth token expired',
    });

    const selectDueQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      lt: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'post_auth_fail',
            account_id: 'acc-1',
            caption: 'Launch',
            media_url: 'https://cdn.example.com/photo.jpg',
            retry_count: 0,
            account: {
              owner_user_id: 'owner-1',
              subscription_status: 'active',
              current_period_end: null,
            },
            social_account: {
              platform: 'facebook',
              platform_user_id: 'page_123',
              access_token_enc: 'enc',
              is_active: true,
            },
          },
        ],
        error: null,
      }),
    };

    const notifInsert = vi.fn().mockResolvedValue({ error: null });
    let updateCalls = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'notifications') {
        return { insert: notifInsert };
      }
      return {
        select: selectDueQuery.select,
        eq: selectDueQuery.eq,
        lte: selectDueQuery.lte,
        lt: selectDueQuery.lt,
        order: selectDueQuery.order,
        limit: selectDueQuery.limit,
        update: () => {
          updateCalls++;
          if (updateCalls === 1) {
            return {
              eq: vi.fn().mockReturnThis(),
              select: vi.fn().mockReturnThis(),
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: 'post_auth_fail' },
              }),
            };
          }
          return { eq: vi.fn().mockResolvedValue({ error: null }) };
        },
      };
    });

    const res = await GET(
      new Request('https://crm.example.com/api/cron/social-posts')
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      processed: 1,
      published: 0,
      failed: 1,
    });
    expect(notifInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        user_id: 'owner-1',
        action_url: '/social-media',
      })
    );
  });
});
