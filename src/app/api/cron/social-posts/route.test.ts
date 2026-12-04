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

describe('/api/cron/social-posts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
