import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: mocks.getUser,
    },
  }),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: mocks.maybeSingle,
        }),
      }),
    }),
  }),
}));

import { isSuperAdminEmail } from './super-admin-edge';
import { requireSuperAdmin } from './super-admin';
import { ForbiddenError, UnauthorizedError } from './account';

describe('super-admin authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv('SUPER_ADMIN_EMAILS', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role-test');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('allows only verified emails in SUPER_ADMIN_EMAILS', () => {
    vi.stubEnv('SUPER_ADMIN_EMAILS', 'ops@propflow.io, founder@propflow.io');

    expect(isSuperAdminEmail('OPS@propflow.io', '2026-01-01T00:00:00Z')).toBe(
      true
    );
    expect(isSuperAdminEmail('ops@propflow.io', null)).toBe(false);
    expect(
      isSuperAdminEmail('tenant@example.com', '2026-01-01T00:00:00Z')
    ).toBe(false);
  });

  it('throws UnauthorizedError when no session exists', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(requireSuperAdmin()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('throws ForbiddenError for regular tenant users not in platform_admins', async () => {
    mocks.getUser.mockResolvedValue({
      data: {
        user: {
          id: 'user-1',
          email: 'tenant@example.com',
          email_confirmed_at: '2026-01-01T00:00:00Z',
        },
      },
      error: null,
    });
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(requireSuperAdmin()).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('grants access when user exists in platform_admins', async () => {
    mocks.getUser.mockResolvedValue({
      data: {
        user: {
          id: 'super-1',
          email: 'admin@propflow.io',
          email_confirmed_at: '2026-01-01T00:00:00Z',
        },
      },
      error: null,
    });
    mocks.maybeSingle.mockResolvedValue({
      data: { user_id: 'super-1' },
      error: null,
    });

    const ctx = await requireSuperAdmin();
    expect(ctx.userId).toBe('super-1');
    expect(ctx.email).toBe('admin@propflow.io');
  });
});
