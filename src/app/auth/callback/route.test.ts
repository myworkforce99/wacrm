import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockExchangeCodeForSession = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
    },
  }),
}));

const { GET } = await import('./route');

const ORIGINAL_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;
const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_SITE_URL;
  mockExchangeCodeForSession.mockReset();
  mockExchangeCodeForSession.mockResolvedValue({ error: null });
});

afterEach(() => {
  if (ORIGINAL_SITE_URL === undefined) {
    delete process.env.NEXT_PUBLIC_SITE_URL;
  } else {
    process.env.NEXT_PUBLIC_SITE_URL = ORIGINAL_SITE_URL;
  }
  vi.unstubAllEnvs();
  void ORIGINAL_NODE_ENV;
});

describe('GET /auth/callback', () => {
  it('exchanges PKCE code and redirects to safe relative ?next= using x-forwarded-host even in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');

    const req = new Request(
      'http://localhost:3000/auth/callback?code=pkce-123&next=%2Fjoin%2Finv_42',
      {
        headers: {
          'x-forwarded-host': 'demo-crm.ngrok-free.app',
          'x-forwarded-proto': 'https',
        },
      }
    );

    const res = await GET(req);

    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('pkce-123');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://demo-crm.ngrok-free.app/join/inv_42'
    );
  });

  it('rejects open-redirect external ?next= and falls back to /dashboard', async () => {
    const req = new Request(
      'http://192.168.1.25:3000/auth/callback?code=pkce-123&next=//evil.example/steal'
    );

    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'http://192.168.1.25:3000/dashboard'
    );
  });

  it('redirects to /login?error=auth_callback_failed on forwarded origin when code exchange fails', async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      error: { message: 'Invalid code verifier' },
    });

    const req = new Request('http://localhost:3000/auth/callback?code=bad', {
      headers: {
        'x-forwarded-host': 'demo-crm.ngrok-free.app',
        'x-forwarded-proto': 'https',
      },
    });

    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'https://demo-crm.ngrok-free.app/login?error=auth_callback_failed'
    );
  });

  it('redirects to /login?error=auth_callback_failed when ?code= is missing', async () => {
    const req = new Request('http://localhost:3000/auth/callback');
    const res = await GET(req);

    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'http://localhost:3000/login?error=auth_callback_failed'
    );
  });
});
