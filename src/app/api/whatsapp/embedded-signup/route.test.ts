import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  checkRateLimit: vi.fn(),
  exchangeEmbeddedSignupCode: vi.fn(),
  subscribeWabaToApp: vi.fn(),
  registerPhoneNumber: vi.fn(),
  verifyPhoneNumber: vi.fn(),
  getSubscribedApps: vi.fn(),
  provisionTemplatesAfterConnect: vi.fn(),
  adminFrom: vi.fn(),
  userFrom: vi.fn(),
}));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: mocks.getCurrentAccount,
}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  rateLimitResponse: () => ({ status: 429 }),
  RATE_LIMITS: { adminAction: { limit: 30, windowMs: 60000 } },
}));

vi.mock('@/lib/whatsapp/meta-api', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/whatsapp/meta-api')>();
  return {
    ...actual,
    exchangeEmbeddedSignupCode: mocks.exchangeEmbeddedSignupCode,
    subscribeWabaToApp: mocks.subscribeWabaToApp,
    registerPhoneNumber: mocks.registerPhoneNumber,
    verifyPhoneNumber: mocks.verifyPhoneNumber,
    getSubscribedApps: mocks.getSubscribedApps,
  };
});

vi.mock('@/lib/whatsapp/encryption', () => ({
  encrypt: (val: string) => `enc_${val}`,
  decrypt: (val: string) => val.replace(/^enc_/, ''),
}));

vi.mock('@/lib/whatsapp/templates-provision', () => ({
  provisionTemplatesAfterConnect: mocks.provisionTemplatesAfterConnect,
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: mocks.adminFrom,
  }),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({
    from: mocks.userFrom,
  }),
}));

function makeRequest(body: unknown): Request {
  return new Request('http://localhost/api/whatsapp/embedded-signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/whatsapp/embedded-signup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.META_APP_ID = 'meta-app-123';
    process.env.META_APP_SECRET = 'meta-secret-456';

    mocks.checkRateLimit.mockReturnValue({ success: true });
    mocks.getCurrentAccount.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'user-1',
      role: 'admin',
    });

    // Default admin query: no duplicate phone_number_id
    mocks.adminFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          neq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      }),
    });

    // Default user supabase queries: no existing config
    mocks.userFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
      insert: vi.fn().mockResolvedValue({ error: null }),
      update: () => ({
        eq: vi.fn().mockResolvedValue({ error: null }),
      }),
    });

    mocks.exchangeEmbeddedSignupCode.mockResolvedValue({
      accessToken: 'EAABusinessToken',
    });
    mocks.subscribeWabaToApp.mockResolvedValue(undefined);
    mocks.registerPhoneNumber.mockResolvedValue({
      success: true,
      alreadyRegistered: false,
    });
    mocks.verifyPhoneNumber.mockResolvedValue({
      id: 'phone-123',
      display_phone_number: '+1234567890',
      verified_name: 'Acme Realty',
    });
    mocks.getSubscribedApps.mockResolvedValue([
      { whatsapp_business_api_data: { id: 'meta-app-123' } },
    ]);
    mocks.provisionTemplatesAfterConnect.mockResolvedValue({
      sync: {
        success: true,
        total: 1,
        inserted: 1,
        updated: 0,
        errors: [],
        truncated: false,
        syncedTemplates: [],
      },
      starters: {
        submitted: 4,
        skipped: 0,
        failed: [],
      },
    });
  });

  it('rejects unauthenticated caller with 401', async () => {
    mocks.getCurrentAccount.mockRejectedValue(new Error('Unauthorized'));
    const res = await POST(
      makeRequest({
        code: 'valid_code',
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );
    expect(res.status).toBe(401);
  });

  it('rejects viewer or agent role with 403', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'user-2',
      role: 'agent',
    });
    const res = await POST(
      makeRequest({
        code: 'valid_code',
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );
    expect(res.status).toBe(403);
  });

  it('rejects when rate limit is exceeded with 429', async () => {
    mocks.checkRateLimit.mockReturnValue({ success: false });
    const res = await POST(
      makeRequest({
        code: 'valid_code',
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );
    expect(res.status).toBe(429);
  });

  it('rejects missing or non-string code with 400', async () => {
    const res = await POST(
      makeRequest({
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/code is required/i);
  });

  it('rejects invalid or non-numeric phone_number_id with 400', async () => {
    const res = await POST(
      makeRequest({
        code: 'test_code',
        waba_id: '12345',
        phone_number_id: 'not-digits',
      })
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/Phone Number ID/i);
  });

  it('rejects duplicate phone_number_id claimed by another account with 409', async () => {
    mocks.adminFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          neq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { account_id: 'other-acc' },
              error: null,
            }),
          }),
        }),
      }),
    });

    const res = await POST(
      makeRequest({
        code: 'test_code',
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toMatch(/already connected to another account/i);
  });

  it('handles step 1 failure (code exchange error)', async () => {
    mocks.exchangeEmbeddedSignupCode.mockRejectedValue(
      new Error('Code expired or invalid')
    );

    const res = await POST(
      makeRequest({
        code: 'expired_code',
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );

    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.failed_step).toBe('exchange_token');
    expect(json.steps.exchange_token).toBe('failed');
  });

  it('handles step 2 failure (waba subscribe error)', async () => {
    mocks.subscribeWabaToApp.mockRejectedValue(
      new Error('Cannot subscribe WABA')
    );

    const res = await POST(
      makeRequest({
        code: 'valid_code',
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );

    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.failed_step).toBe('subscribed_apps');
    expect(json.steps.exchange_token).toBe('success');
    expect(json.steps.subscribed_apps).toBe('failed');
  });

  it('handles step 3 failure (registration error) and persists partial config for retry', async () => {
    mocks.registerPhoneNumber.mockRejectedValue(
      new Error('Phone number registration failed')
    );

    let insertedRow: Record<string, unknown> | null = null;
    mocks.userFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
      insert: vi.fn().mockImplementation((row: Record<string, unknown>) => {
        insertedRow = row;
        return Promise.resolve({ error: null });
      }),
    });

    const res = await POST(
      makeRequest({
        code: 'valid_code',
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );

    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.failed_step).toBe('register_number');
    expect(json.steps.exchange_token).toBe('success');
    expect(json.steps.subscribed_apps).toBe('success');
    expect(json.steps.register_number).toBe('failed');

    expect(insertedRow).not.toBeNull();
    expect(insertedRow!.status).toBe('disconnected');
    expect(insertedRow!.last_registration_error).toBeDefined();
    expect(insertedRow!.onboarding_method).toBe('embedded_signup');
  });

  it('successfully completes all steps, encrypts credentials, and returns health info', async () => {
    let insertedRow: Record<string, unknown> | null = null;
    mocks.userFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
      insert: vi.fn().mockImplementation((row: Record<string, unknown>) => {
        insertedRow = row;
        return Promise.resolve({ error: null });
      }),
    });

    const res = await POST(
      makeRequest({
        code: 'valid_code',
        waba_id: '12345',
        phone_number_id: '67890',
        business_id: '99999',
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.steps.exchange_token).toBe('success');
    expect(json.steps.subscribed_apps).toBe('success');
    expect(json.steps.register_number).toBe('success');
    expect(json.steps.save_config).toBe('success');
    expect(json.steps.test_connection).toBe('success');
    expect(json.phone_info.display_phone_number).toBe('+1234567890');

    // Never return access token or secret
    expect(json.accessToken).toBeUndefined();
    expect(json.access_token).toBeUndefined();

    // Verify DB insertion
    expect(insertedRow).not.toBeNull();
    expect(insertedRow!.access_token).toBe('enc_EAABusinessToken');
    expect(insertedRow!.pin_enc).toMatch(/^enc_\d{6}$/);
    expect(insertedRow!.status).toBe('connected');
    expect(insertedRow!.onboarding_method).toBe('embedded_signup');
    expect(insertedRow!.business_id).toBe('99999');
    expect(insertedRow!.embedded_signup_completed_at).toBeDefined();
  });

  it('resumes/updates an existing account config idempotently', async () => {
    let updatedRow: Record<string, unknown> | null = null;
    mocks.userFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: 'cfg-1',
              phone_number_id: '67890',
              pin_enc: 'enc_654321',
              registered_at: '2026-01-01T00:00:00Z',
            },
            error: null,
          }),
        }),
      }),
      update: vi.fn().mockImplementation((row: Record<string, unknown>) => {
        updatedRow = row;
        return {
          eq: vi.fn().mockResolvedValue({ error: null }),
        };
      }),
    });

    const res = await POST(
      makeRequest({
        code: 'valid_code',
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);

    expect(updatedRow).not.toBeNull();
    // Reused existing pin decrypted as 654321
    expect(updatedRow!.pin_enc).toBe('enc_654321');
    expect(updatedRow!.status).toBe('connected');
    expect(json.templates_sync).toEqual({
      synced: true,
      total: 1,
      inserted: 1,
      updated: 0,
      starters_submitted: 4,
      starters_skipped: 0,
    });
  });

  it('succeeds even if post-connect template provisioning fails', async () => {
    mocks.provisionTemplatesAfterConnect.mockRejectedValue(
      new Error('Meta templates temporary error')
    );

    const res = await POST(
      makeRequest({
        code: 'valid_code',
        waba_id: '12345',
        phone_number_id: '67890',
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.templates_sync.synced).toBe(false);
  });
});
