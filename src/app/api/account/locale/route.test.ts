import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUserMock = vi.fn();
const eqMock = vi.fn();
const updateMock = vi.fn(() => ({ eq: eqMock }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: getUserMock },
    from: () => ({ update: updateMock }),
  }),
}));

import { POST } from './route';

describe('POST /api/account/locale', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'u-1' } } });
    eqMock.mockResolvedValue({ error: null });
  });

  it('rejects unsupported locales with 400', async () => {
    const res = await POST(
      new Request('https://example.com/api/account/locale', {
        method: 'POST',
        body: JSON.stringify({ locale: 'fr' }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('sets NEXT_LOCALE cookie and persists preferred_locale for signed-in users', async () => {
    const res = await POST(
      new Request('https://example.com/api/account/locale', {
        method: 'POST',
        body: JSON.stringify({ locale: 'es' }),
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; locale: string };
    expect(json).toEqual({ ok: true, locale: 'es' });
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('es');
    expect(updateMock).toHaveBeenCalledWith({ preferred_locale: 'es' });
    expect(eqMock).toHaveBeenCalledWith('user_id', 'u-1');
  });
});
