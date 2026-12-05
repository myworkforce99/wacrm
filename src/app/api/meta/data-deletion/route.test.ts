import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const selectEqMock = vi.fn();
const selectMock = vi.fn(() => ({ eq: selectEqMock }));
const updateEqMock = vi.fn();
const updateMock = vi.fn(() => ({ eq: updateEqMock }));
const insertMock = vi.fn();

const fromMock = vi.fn((table: string) => {
  if (table === 'social_accounts') {
    return {
      select: selectMock,
      update: updateMock,
    };
  }
  return {
    insert: insertMock,
  };
});

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({ from: fromMock }),
}));

import { POST, verifyMetaSignedRequest } from './route';

function makeSignedRequest(payload: Record<string, unknown>, secret: string) {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${sig}.${encodedPayload}`;
}

describe('POST /api/meta/data-deletion', () => {
  const origSecret = process.env.META_APP_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.META_APP_SECRET = 'test-meta-secret-123';
    selectEqMock.mockResolvedValue({
      data: [{ id: 'sa-1', account_id: 'acc-1' }],
      error: null,
    });
    updateEqMock.mockResolvedValue({ error: null });
    insertMock.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    process.env.META_APP_SECRET = origSecret;
  });

  it('verifies a valid signed_request and returns url + confirmation_code', async () => {
    const signed = makeSignedRequest(
      {
        user_id: '1234567890',
        algorithm: 'HMAC-SHA256',
        issued_at: Math.floor(Date.now() / 1000),
      },
      'test-meta-secret-123'
    );

    const body = new URLSearchParams({ signed_request: signed }).toString();
    const res = await POST(
      new Request('https://example.com/api/meta/data-deletion', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      })
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      url: string;
      confirmation_code: string;
    };
    expect(json.confirmation_code).toMatch(/^DEL-\d{4}-[A-F0-9]{8}$/);
    expect(json.url).toContain(`/data-deletion?code=${json.confirmation_code}`);
    expect(updateMock).toHaveBeenCalledWith({
      is_active: false,
      access_token_enc: '',
      token_expires_at: null,
    });
    expect(updateEqMock).toHaveBeenCalledWith('platform_user_id', '1234567890');
    expect(insertMock).toHaveBeenCalledTimes(1);
  });

  it('rejects a tampered signed_request with 403', async () => {
    const signed = makeSignedRequest(
      { user_id: '1234567890', algorithm: 'HMAC-SHA256' },
      'wrong-secret'
    );

    const res = await POST(
      new Request('https://example.com/api/meta/data-deletion', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ signed_request: signed }).toString(),
      })
    );

    expect(res.status).toBe(403);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('returns 400 when signed_request is missing', async () => {
    const res = await POST(
      new Request('https://example.com/api/meta/data-deletion', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: '',
      })
    );

    expect(res.status).toBe(400);
  });

  it('fails closed with 500 if META_APP_SECRET is unset', async () => {
    delete process.env.META_APP_SECRET;
    const res = await POST(
      new Request('https://example.com/api/meta/data-deletion', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'signed_request=abc.def',
      })
    );

    expect(res.status).toBe(500);
    expect(verifyMetaSignedRequest('abc.def')).toBeNull();
  });
});
