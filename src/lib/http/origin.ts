/**
 * Request Origin & Transport Protocol Helpers
 *
 * Resolves the canonical public origin and HTTPS transport status for an
 * incoming NextRequest / Request across direct localhost dev, HTTP LAN
 * `next start`, and HTTPS reverse proxies (ngrok, Cloudflare Tunnel, nginx,
 * Vercel). Centralizing this avoids hardcoded `http://localhost:3000`
 * fallbacks and `NODE_ENV === 'production'` cookie `Secure` traps.
 */

import type { NextRequest } from 'next/server';

const LOCAL_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
  '::1',
  '0.0.0.0',
]);

function firstHeaderValue(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(',')[0]?.trim();
  return first ? first : null;
}

function getRequestUrl(request: NextRequest | Request): URL {
  if ('nextUrl' in request && request.nextUrl) {
    return request.nextUrl;
  }
  return new URL(request.url);
}

function extractHostname(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const endBracket = trimmed.indexOf(']');
    return endBracket !== -1 ? trimmed.slice(0, endBracket + 1) : trimmed;
  }
  const colonIdx = trimmed.indexOf(':');
  return colonIdx !== -1 ? trimmed.slice(0, colonIdx) : trimmed;
}

function isLocalHostname(hostHeader: string): boolean {
  const hostname = extractHostname(hostHeader);
  return LOCAL_HOSTNAMES.has(hostname) || hostname.endsWith('.localhost');
}

/**
 * Resolves the public origin (scheme + host, without trailing slash) for a request.
 *
 * Precedence:
 * 1. Explicit `process.env.NEXT_PUBLIC_SITE_URL` (trimmed, without trailing slash)
 * 2. `x-forwarded-host` + `x-forwarded-proto` (defaulting `proto` to `https`
 *    when `x-forwarded-host` is non-local, or the request URL's protocol otherwise)
 * 3. `request.nextUrl.origin` / `new URL(request.url).origin`
 */
export function getRequestOrigin(request: NextRequest | Request): string {
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredSiteUrl) {
    return configuredSiteUrl.replace(/\/+$/, '');
  }

  const requestUrl = getRequestUrl(request);
  const forwardedHost = firstHeaderValue(
    request.headers.get('x-forwarded-host')
  );

  if (forwardedHost) {
    const rawProto = firstHeaderValue(
      request.headers.get('x-forwarded-proto')
    )?.toLowerCase();
    const requestProto = requestUrl.protocol.replace(/:$/, '').toLowerCase();
    const proto =
      rawProto === 'http' || rawProto === 'https'
        ? rawProto
        : isLocalHostname(forwardedHost)
          ? requestProto || 'http'
          : 'https';
    return `${proto}://${forwardedHost}`;
  }

  return requestUrl.origin;
}

/**
 * Returns true if the actual incoming transport to the app (or its terminating
 * reverse proxy) is HTTPS. Deliberately inspects transport headers and the
 * request URL rather than `NODE_ENV` or `NEXT_PUBLIC_SITE_URL` so HTTP LAN
 * production builds (`next start`) do not mark session/OAuth cookies `Secure`.
 */
export function isHttpsRequest(request: NextRequest | Request): boolean {
  const forwardedProto = firstHeaderValue(
    request.headers.get('x-forwarded-proto')
  )?.toLowerCase();

  if (forwardedProto === 'https') return true;
  if (forwardedProto === 'http') return false;

  const requestUrl = getRequestUrl(request);
  return requestUrl.protocol.toLowerCase() === 'https:';
}
