import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BRAND_CONFIG } from '@/lib/brand';

const mocks = vi.hoisted(() => ({
  loadPlatformControlStatus: vi.fn(),
  getPublicPlatformConfig: vi.fn(),
}));

vi.mock('@/lib/platform/status', () => ({
  loadPlatformControlStatus: mocks.loadPlatformControlStatus,
}));

vi.mock('@/lib/platform/config', () => ({
  getPublicPlatformConfig: mocks.getPublicPlatformConfig,
}));

import { GET } from './route';

describe('GET /api/platform/status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPublicPlatformConfig.mockResolvedValue({
      branding: DEFAULT_BRAND_CONFIG,
      meta_app_id: null,
      meta_es_config_id: null,
      meta_social_config_id: null,
      vapid_public_key: null,
      inbound_email_domain: null,
    });
  });

  it('returns maintenance banner, service kill-switches, and non-secret public config with cache headers', async () => {
    mocks.loadPlatformControlStatus.mockResolvedValue({
      ai_auto_reply_enabled: true,
      broadcasts_enabled: false,
      social_publishing_enabled: true,
      maintenance_banner_active: true,
      maintenance_banner_message: 'Broadcasts temporarily paused',
      maintenance_banner_tone: 'critical',
    });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('max-age=5');
    await expect(res.json()).resolves.toEqual({
      maintenance_banner_active: true,
      maintenance_banner_message: 'Broadcasts temporarily paused',
      maintenance_banner_tone: 'critical',
      services: {
        ai_auto_reply_enabled: true,
        broadcasts_enabled: false,
        social_publishing_enabled: true,
      },
      branding: DEFAULT_BRAND_CONFIG,
      public_config: {
        meta_app_id: null,
        meta_es_config_id: null,
        meta_social_config_id: null,
        vapid_public_key: null,
        inbound_email_domain: null,
      },
    });
  });
});
