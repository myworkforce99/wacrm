import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loadPlatformControlStatus: vi.fn(),
}));

vi.mock('@/lib/platform/status', () => ({
  loadPlatformControlStatus: mocks.loadPlatformControlStatus,
}));

import { GET } from './route';

describe('GET /api/platform/status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns maintenance banner and service kill-switch flags with cache headers', async () => {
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
    expect(res.headers.get('Cache-Control')).toContain('max-age=15');
    await expect(res.json()).resolves.toEqual({
      maintenance_banner_active: true,
      maintenance_banner_message: 'Broadcasts temporarily paused',
      maintenance_banner_tone: 'critical',
      services: {
        ai_auto_reply_enabled: true,
        broadcasts_enabled: false,
        social_publishing_enabled: true,
      },
    });
  });
});
