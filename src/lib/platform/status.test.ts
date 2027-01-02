import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  getSuperAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: mocks.maybeSingle,
        }),
      }),
    }),
  }),
}));

import {
  DEFAULT_PLATFORM_CONTROL_STATUS,
  invalidatePlatformControlStatusCache,
  loadPlatformControlStatus,
} from './status';

describe('loadPlatformControlStatus', () => {
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    invalidatePlatformControlStatusCache();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    process.env.SUPABASE_SERVICE_ROLE_KEY = origKey;
  });

  it('returns safe defaults when Supabase env vars are missing', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const status = await loadPlatformControlStatus();
    expect(status).toEqual(DEFAULT_PLATFORM_CONTROL_STATUS);
    expect(mocks.maybeSingle).not.toHaveBeenCalled();
  });

  it('caches platform_settings reads until invalidated', async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: {
        ai_auto_reply_enabled: false,
        broadcasts_enabled: true,
        social_publishing_enabled: false,
        maintenance_banner_active: true,
        maintenance_banner_message: 'Meta Cloud API outage',
        maintenance_banner_tone: 'warning',
      },
      error: null,
    });

    const first = await loadPlatformControlStatus();
    const second = await loadPlatformControlStatus();
    expect(first).toEqual({
      ai_auto_reply_enabled: false,
      broadcasts_enabled: true,
      social_publishing_enabled: false,
      maintenance_banner_active: true,
      maintenance_banner_message: 'Meta Cloud API outage',
      maintenance_banner_tone: 'warning',
    });
    expect(second).toEqual(first);
    expect(mocks.maybeSingle).toHaveBeenCalledTimes(1);

    invalidatePlatformControlStatusCache();
    await loadPlatformControlStatus();
    expect(mocks.maybeSingle).toHaveBeenCalledTimes(2);
  });

  it('falls back to cached status or defaults with cooldown on network error', async () => {
    mocks.maybeSingle.mockRejectedValueOnce(new TypeError('fetch failed'));

    const first = await loadPlatformControlStatus();
    const second = await loadPlatformControlStatus();

    expect(first).toEqual(DEFAULT_PLATFORM_CONTROL_STATUS);
    expect(second).toEqual(DEFAULT_PLATFORM_CONTROL_STATUS);
    // Cooldown prevents repeated slow network hits while offline
    expect(mocks.maybeSingle).toHaveBeenCalledTimes(1);
  });
});
