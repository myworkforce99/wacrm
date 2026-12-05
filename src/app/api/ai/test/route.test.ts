import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { AiError } from '@/lib/ai/types';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  checkRateLimit: vi.fn(),
  validateAiCredentials: vi.fn(),
  decrypt: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock('@/lib/auth/account', () => ({
  requireRole: mocks.requireRole,
  toErrorResponse: vi.fn((err: unknown) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error ? err.message : 'Internal server error';
    return new Response(JSON.stringify({ error: message }), { status });
  }),
}));

vi.mock('@/lib/rate-limit', () => ({
  RATE_LIMITS: {
    adminAction: { limit: 30, windowMs: 60_000 },
  },
  checkRateLimit: mocks.checkRateLimit,
  rateLimitResponse: vi.fn(
    () =>
      new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
      })
  ),
}));

vi.mock('@/lib/ai/validate', () => ({
  validateAiCredentials: mocks.validateAiCredentials,
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: mocks.decrypt,
}));

function makeRequest(body: unknown): Request {
  return new Request('http://localhost/api/ai/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/ai/test', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockReturnValue({ success: true });
    mocks.requireRole.mockResolvedValue({
      supabase: {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: mocks.maybeSingle,
            }),
          }),
        }),
      },
      accountId: 'acc-1',
      userId: 'user-1',
      role: 'admin',
    });
    mocks.validateAiCredentials.mockResolvedValue(undefined);
  });

  it.each(['openai', 'anthropic', 'gemini'] as const)(
    'validates %s credentials and returns ok',
    async (provider) => {
      const res = await POST(
        makeRequest({
          provider,
          model: 'test-model',
          api_key: 'test-key-123',
        })
      );

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ ok: true });
      expect(mocks.validateAiCredentials).toHaveBeenCalledWith(
        expect.objectContaining({
          provider,
          model: 'test-model',
          apiKey: 'test-key-123',
        })
      );
    }
  );

  it('rejects unsupported providers with 400', async () => {
    const res = await POST(
      makeRequest({
        provider: 'cohere',
        model: 'command-r',
        api_key: 'test-key',
      })
    );

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      error: 'provider must be "openai", "anthropic", or "gemini"',
    });
    expect(mocks.validateAiCredentials).not.toHaveBeenCalled();
  });

  it('uses stored encrypted key when api_key is omitted', async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: { api_key: 'encrypted-gemini-key' },
      error: null,
    });
    mocks.decrypt.mockReturnValue('decrypted-gemini-key');

    const res = await POST(
      makeRequest({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.decrypt).toHaveBeenCalledWith('encrypted-gemini-key');
    expect(mocks.validateAiCredentials).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        apiKey: 'decrypted-gemini-key',
      })
    );
  });

  it('surfaces AiError from provider validation as 400', async () => {
    mocks.validateAiCredentials.mockRejectedValue(
      new AiError('Google Gemini rejected the API key', {
        code: 'invalid_key',
        status: 401,
      })
    );

    const res = await POST(
      makeRequest({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        api_key: 'bad-key',
      })
    );

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      error: 'Google Gemini rejected the API key',
      code: 'invalid_key',
    });
  });
});
