import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockGetUser = vi.fn();
const mockIsSuperAdminUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  isSuperAdminUser: mockIsSuperAdminUser,
}));

describe('GET /api/auth/super-admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns false when unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const { GET } = await import('./route');
    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ isSuperAdmin: false });
    expect(mockIsSuperAdminUser).not.toHaveBeenCalled();
  });

  it('returns false for a standard authenticated user', async () => {
    const user = { id: 'user-1', email: 'agent@example.com' };
    mockGetUser.mockResolvedValue({ data: { user }, error: null });
    mockIsSuperAdminUser.mockResolvedValue(false);

    const { GET } = await import('./route');
    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ isSuperAdmin: false });
    expect(mockIsSuperAdminUser).toHaveBeenCalledWith(user);
  });

  it('returns true for a Super Admin user', async () => {
    const user = {
      id: 'admin-1',
      email: 'superadmin@wacrm.app',
      email_confirmed_at: '2026-12-05T00:00:00Z',
    };
    mockGetUser.mockResolvedValue({ data: { user }, error: null });
    mockIsSuperAdminUser.mockResolvedValue(true);

    const { GET } = await import('./route');
    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ isSuperAdmin: true });
    expect(mockIsSuperAdminUser).toHaveBeenCalledWith(user);
  });
});
