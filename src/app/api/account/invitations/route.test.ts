import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  checkRateLimit: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/rate-limit')>();
  return {
    ...actual,
    checkRateLimit: mocks.checkRateLimit,
  };
});

function buildSupabaseMock() {
  const invitationRow = {
    id: 'inv-1',
    role: 'agent',
    label: null,
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    created_at: new Date().toISOString(),
  };

  return {
    from: vi.fn((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ count: 1, error: null }),
          }),
        };
      }
      if (table === 'accounts') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { seat_limit: 10 },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'account_invitations') {
        return {
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: invitationRow,
                error: null,
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };
}

describe('POST /api/account/invitations base URL resolution', () => {
  const origSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const origAllowedHosts = process.env.ALLOWED_INVITE_HOSTS;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.ALLOWED_INVITE_HOSTS;
    mocks.checkRateLimit.mockReturnValue({ success: true, remaining: 29 });
    mocks.requireRole.mockResolvedValue({
      supabase: buildSupabaseMock(),
      accountId: 'acc-1',
      userId: 'user-1',
      role: 'admin',
    });
  });

  afterEach(() => {
    if (origSiteUrl !== undefined) {
      process.env.NEXT_PUBLIC_SITE_URL = origSiteUrl;
    } else {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    }
    if (origAllowedHosts !== undefined) {
      process.env.ALLOWED_INVITE_HOSTS = origAllowedHosts;
    } else {
      delete process.env.ALLOWED_INVITE_HOSTS;
    }
  });

  it('uses NEXT_PUBLIC_SITE_URL when configured', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://crm.example.com/';

    const req = new Request('http://localhost/api/account/invitations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        host: 'other.example.com',
      },
      body: JSON.stringify({ role: 'agent' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.url).toMatch(/^https:\/\/crm\.example\.com\/join\//);
  });

  it('fails closed instead of falling back to a hardcoded domain when host is rejected and NEXT_PUBLIC_SITE_URL is unset', async () => {
    process.env.ALLOWED_INVITE_HOSTS = 'crm.example.com';

    const req = new Request('http://localhost/api/account/invitations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        host: 'phishing.example',
      },
      body: JSON.stringify({ role: 'agent' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
  });

  it('uses forwarded host when allowed', async () => {
    process.env.ALLOWED_INVITE_HOSTS = 'app.example.com';

    const req = new Request('http://localhost/api/account/invitations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-host': 'app.example.com',
        'x-forwarded-proto': 'https',
      },
      body: JSON.stringify({ role: 'agent' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.url).toMatch(/^https:\/\/app\.example\.com\/join\//);
  });
});
