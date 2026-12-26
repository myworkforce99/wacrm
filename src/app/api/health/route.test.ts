import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const limitMock = vi.fn();

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        limit: limitMock,
      }),
    }),
  }),
}));

import { GET } from './route';

describe('GET /api/health', () => {
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    process.env.SUPABASE_SERVICE_ROLE_KEY = origKey;
  });

  it('returns 200 ok when DB query succeeds', async () => {
    limitMock.mockResolvedValueOnce({ error: null });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const json = (await res.json()) as { status: string; db: string };
    expect(json.status).toBe('ok');
    expect(json.db).toBe('connected');
  });

  it('returns 503 degraded when DB query fails', async () => {
    limitMock.mockResolvedValueOnce({
      error: { message: 'connection refused' },
    });
    const res = await GET();
    expect(res.status).toBe(503);
    const json = (await res.json()) as { status: string; db: string };
    expect(json.status).toBe('degraded');
    expect(json.db).toBe('error');
  });

  it('returns 503 unconfigured when Supabase env vars are missing', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const res = await GET();
    expect(res.status).toBe(503);
    const json = (await res.json()) as { status: string; db: string };
    expect(json.db).toBe('unconfigured');
  });
});
