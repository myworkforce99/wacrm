import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST, DELETE } from './route';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockImplementation(async () => ({
    auth: { getUser: mocks.getUser },
    from: mocks.from,
  })),
}));

describe('/api/whatsapp/config RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });
  });

  function mockProfileRole(role: string) {
    mocks.from.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { account_id: 'acc-1', account_role: role },
            error: null,
          }),
        }),
      }),
    });
  }

  it('rejects agent role on POST with 403 before making Meta API calls', async () => {
    mockProfileRole('agent');

    const req = new Request('http://localhost/api/whatsapp/config', {
      method: 'POST',
      body: JSON.stringify({
        phone_number_id: '123456',
        access_token: 'tok',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('rejects viewer role on DELETE with 403', async () => {
    mockProfileRole('viewer');

    const res = await DELETE();
    expect(res.status).toBe(403);
  });
});
