import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { getRequestOrigin, isHttpsRequest } from './origin';

const ORIGINAL_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;

afterEach(() => {
  if (ORIGINAL_SITE_URL === undefined) {
    delete process.env.NEXT_PUBLIC_SITE_URL;
  } else {
    process.env.NEXT_PUBLIC_SITE_URL = ORIGINAL_SITE_URL;
  }
});

describe('getRequestOrigin', () => {
  it('prefers explicit NEXT_PUBLIC_SITE_URL trimmed without trailing slash', () => {
    process.env.NEXT_PUBLIC_SITE_URL = '  https://crm.example.com///  ';
    const req = new NextRequest('http://localhost:3000/api/billing/checkout', {
      headers: {
        'x-forwarded-host': 'other.ngrok-free.app',
        'x-forwarded-proto': 'https',
      },
    });
    expect(getRequestOrigin(req)).toBe('https://crm.example.com');
  });

  it('resolves direct localhost without proxy headers', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const req = new NextRequest('http://localhost:3000/auth/callback');
    expect(getRequestOrigin(req)).toBe('http://localhost:3000');
  });

  it('resolves HTTP LAN next start origin without proxy headers', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const req = new NextRequest('http://192.168.1.42:3000/api/billing/portal');
    expect(getRequestOrigin(req)).toBe('http://192.168.1.42:3000');
  });

  it('resolves HTTPS ngrok via x-forwarded-host and x-forwarded-proto', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const req = new Request('http://localhost:3000/auth/callback', {
      headers: {
        'x-forwarded-host': 'demo-crm.ngrok-free.app, internal-proxy',
        'x-forwarded-proto': 'https, http',
      },
    });
    expect(getRequestOrigin(req)).toBe('https://demo-crm.ngrok-free.app');
  });

  it('defaults proto to https when x-forwarded-host is external and proto header is omitted', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const req = new NextRequest('http://localhost:3000/auth/callback', {
      headers: {
        'x-forwarded-host': 'demo-crm.ngrok-free.app',
      },
    });
    expect(getRequestOrigin(req)).toBe('https://demo-crm.ngrok-free.app');
  });

  it('keeps request protocol when x-forwarded-host is localhost and proto header is omitted', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const req = new NextRequest('http://localhost:3000/auth/callback', {
      headers: {
        'x-forwarded-host': 'localhost:3000',
      },
    });
    expect(getRequestOrigin(req)).toBe('http://localhost:3000');
  });
});

describe('isHttpsRequest', () => {
  it('returns false for direct localhost HTTP', () => {
    const req = new NextRequest('http://localhost:3000/dashboard');
    expect(isHttpsRequest(req)).toBe(false);
  });

  it('returns false for HTTP LAN next start even if NEXT_PUBLIC_SITE_URL is https', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://crm.example.com';
    const req = new NextRequest('http://192.168.1.42:3000/api/account/locale');
    expect(isHttpsRequest(req)).toBe(false);
  });

  it('returns true for HTTPS ngrok with x-forwarded-proto: https', () => {
    const req = new Request('http://localhost:3000/api/social/connect', {
      headers: {
        'x-forwarded-host': 'demo-crm.ngrok-free.app',
        'x-forwarded-proto': 'https, http',
      },
    });
    expect(isHttpsRequest(req)).toBe(true);
  });

  it('returns false when x-forwarded-proto is explicitly http', () => {
    const req = new NextRequest('https://internal:3000/dashboard', {
      headers: {
        'x-forwarded-proto': 'http',
      },
    });
    expect(isHttpsRequest(req)).toBe(false);
  });

  it('returns true for direct https request URL', () => {
    const req = new NextRequest('https://app.example.com/dashboard');
    expect(isHttpsRequest(req)).toBe(true);
  });
});
