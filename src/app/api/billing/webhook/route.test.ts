import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

describe('POST /api/billing/webhook', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });

  it('fails closed with 500 when STRIPE_SECRET_KEY is missing', async () => {
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await POST(
      new Request('http://localhost/api/billing/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=abc' },
        body: '{}',
      })
    );

    expect(res.status).toBe(500);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('fails closed with 500 when STRIPE_WEBHOOK_SECRET is missing', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await POST(
      new Request('http://localhost/api/billing/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=abc' },
        body: '{}',
      })
    );

    expect(res.status).toBe(500);
    expect(errorSpy).toHaveBeenCalled();
  });
});
