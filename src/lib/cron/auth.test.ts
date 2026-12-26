import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { verifyCronAuth } from './auth';

describe('verifyCronAuth', () => {
  const originalCronSecret = process.env.CRON_SECRET;
  const originalAutoSecret = process.env.AUTOMATION_CRON_SECRET;

  beforeEach(() => {
    process.env.CRON_SECRET = 'test-vercel-secret-123';
    process.env.AUTOMATION_CRON_SECRET = 'test-automation-secret-456';
  });

  afterEach(() => {
    process.env.CRON_SECRET = originalCronSecret;
    process.env.AUTOMATION_CRON_SECRET = originalAutoSecret;
  });

  it('rejects requests when no secrets are configured in env', () => {
    delete process.env.CRON_SECRET;
    delete process.env.AUTOMATION_CRON_SECRET;

    const req = new Request('https://app.test/api/cron/site-visits', {
      headers: { authorization: 'Bearer test-vercel-secret-123' },
    });
    expect(verifyCronAuth(req)).toBe(false);
  });

  it('rejects requests with missing auth headers', () => {
    const req = new Request('https://app.test/api/cron/site-visits');
    expect(verifyCronAuth(req)).toBe(false);
  });

  it('rejects requests with wrong secrets', () => {
    const req = new Request('https://app.test/api/cron/site-visits', {
      headers: { authorization: 'Bearer wrong-secret' },
    });
    expect(verifyCronAuth(req)).toBe(false);
  });

  it('accepts valid Vercel Cron Bearer header matching CRON_SECRET', () => {
    const req = new Request('https://app.test/api/cron/site-visits', {
      headers: { authorization: 'Bearer test-vercel-secret-123' },
    });
    expect(verifyCronAuth(req)).toBe(true);
  });

  it('accepts valid Vercel Cron Bearer header matching AUTOMATION_CRON_SECRET', () => {
    const req = new Request('https://app.test/api/cron/site-visits', {
      headers: { authorization: 'Bearer test-automation-secret-456' },
    });
    expect(verifyCronAuth(req)).toBe(true);
  });

  it('accepts valid x-cron-secret header matching AUTOMATION_CRON_SECRET', () => {
    const req = new Request('https://app.test/api/automations/cron', {
      headers: { 'x-cron-secret': 'test-automation-secret-456' },
    });
    expect(verifyCronAuth(req)).toBe(true);
  });

  it('accepts valid x-cron-secret header matching CRON_SECRET', () => {
    const req = new Request('https://app.test/api/automations/cron', {
      headers: { 'x-cron-secret': 'test-vercel-secret-123' },
    });
    expect(verifyCronAuth(req)).toBe(true);
  });
});
