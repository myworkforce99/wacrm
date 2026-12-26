import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  upsertMock: vi.fn(),
  invalidateCache: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('@/lib/platform/status', async () => {
  const actual = await vi.importActual<typeof import('@/lib/platform/status')>(
    '@/lib/platform/status'
  );
  return {
    ...actual,
    invalidatePlatformControlStatusCache: mocks.invalidateCache,
  };
});

import { GET, PATCH } from './route';

describe('/api/super-admin/platform-settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it('returns default kill-switches when row is missing', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: null, error: null }),
            }),
          }),
        }),
      },
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.settings).toMatchObject({
      ai_auto_reply_enabled: true,
      broadcasts_enabled: true,
      social_publishing_enabled: true,
      maintenance_banner_active: false,
    });
  });

  it('updates kill-switches, invalidates status cache, and logs audit', async () => {
    const saved = {
      id: 'default',
      ai_provider: null,
      ai_model: null,
      ai_auto_reply_enabled: true,
      broadcasts_enabled: false,
      social_publishing_enabled: true,
      maintenance_banner_active: true,
      maintenance_banner_message: 'Scheduled Meta maintenance',
      maintenance_banner_tone: 'warning',
      updated_at: '2026-12-06T00:00:00Z',
    };

    mocks.upsertMock.mockReturnValue({
      select: () => ({
        single: () => Promise.resolve({ data: saved, error: null }),
      }),
    });

    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'super_admin_audit_logs') {
            return { insert: () => Promise.resolve({ error: null }) };
          }
          return { upsert: mocks.upsertMock };
        },
      },
    });

    const res = await PATCH(
      new Request('http://localhost/api/super-admin/platform-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broadcasts_enabled: false,
          maintenance_banner_active: true,
          maintenance_banner_message: 'Scheduled Meta maintenance',
          maintenance_banner_tone: 'warning',
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.invalidateCache).toHaveBeenCalledTimes(1);
    const json = await res.json();
    expect(json.settings).toEqual(saved);
  });
});
