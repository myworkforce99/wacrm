import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadServiceWorker(opts?: {
  initialCaches?: Record<string, Map<string, Response>>;
  fetchImpl?: (input: RequestInfo | URL) => Promise<Response>;
}) {
  const swSource = fs.readFileSync(
    path.join(process.cwd(), 'public', 'sw.js'),
    'utf8'
  );

  const cacheStore = new Map<string, Map<string, Response>>(
    Object.entries(opts?.initialCaches ?? {})
  );
  const listeners = new Map<string, Array<(event: unknown) => void>>();

  const normalizeKey = (req: RequestInfo | URL) => {
    const raw =
      typeof req === 'string'
        ? req
        : req instanceof URL
          ? req.toString()
          : req.url;
    return new URL(raw, 'https://app.smartshiftnow.com').toString();
  };

  const makeCache = (map: Map<string, Response>) => ({
    put: vi.fn(async (req: RequestInfo | URL, res: Response) => {
      map.set(normalizeKey(req), res);
    }),
    add: vi.fn(async (req: RequestInfo | URL) => {
      const res = await fetchMock(req);
      map.set(normalizeKey(req), res);
    }),
    match: vi.fn(async (req: RequestInfo | URL) => {
      return map.get(normalizeKey(req));
    }),
  });

  const cachesMock = {
    open: vi.fn(async (name: string) => {
      let map = cacheStore.get(name);
      if (!map) {
        map = new Map();
        cacheStore.set(name, map);
      }
      return makeCache(map);
    }),
    keys: vi.fn(async () => Array.from(cacheStore.keys())),
    delete: vi.fn(async (name: string) => cacheStore.delete(name)),
    match: vi.fn(async (req: RequestInfo | URL) => {
      const key = normalizeKey(req);
      for (const map of cacheStore.values()) {
        const hit = map.get(key);
        if (hit) return hit;
      }
      return undefined;
    }),
  };

  const fetchMock = vi.fn(
    opts?.fetchImpl ?? (async () => new Response('Not found', { status: 404 }))
  );

  const selfMock = {
    location: { origin: 'https://app.smartshiftnow.com' },
    addEventListener: (type: string, cb: (event: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(cb);
      listeners.set(type, list);
    },
    skipWaiting: vi.fn(async () => undefined),
    clients: {
      claim: vi.fn(async () => undefined),
      matchAll: vi.fn(async () => []),
    },
    registration: {
      showNotification: vi.fn(async () => undefined),
    },
  };

  const SwRequest = class extends Request {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      const resolved =
        typeof input === 'string' && input.startsWith('/')
          ? new URL(input, 'https://app.smartshiftnow.com').toString()
          : input;
      super(resolved, init);
    }
  };

  vm.runInNewContext(swSource, {
    self: selfMock,
    caches: cachesMock,
    fetch: fetchMock,
    Request: SwRequest,
    Response,
    URL,
    clients: selfMock.clients,
    console,
  });

  return { selfMock, cachesMock, cacheStore, listeners, fetchMock };
}

describe('public/sw.js', () => {
  it('caches /offline with cache:reload plus referenced static assets on install and purges legacy v1 cache on activate', async () => {
    const offlineHtml = `
      <!doctype html>
      <html>
        <head>
          <title>SmartShift CRM</title>
          <link rel="stylesheet" href="/_next/static/css/offline-app.css" />
        </head>
        <body>
          <script src="/_next/static/chunks/offline-page.js"></script>
        </body>
      </html>
    `;

    const legacyCache = new Map<string, Response>([
      [
        'https://app.smartshiftnow.com/offline',
        new Response('<title>PropFlow</title>', { status: 200 }),
      ],
    ]);

    const { selfMock, cacheStore, listeners, fetchMock } = loadServiceWorker({
      initialCaches: {
        'wacrm-offline-v1': legacyCache,
      },
      fetchImpl: async (input) => {
        const url = new URL(
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url,
          'https://app.smartshiftnow.com'
        );
        if (url.pathname === '/offline') {
          return new Response(offlineHtml, {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        }
        return new Response('/* asset */', { status: 200 });
      },
    });

    const installPromises: Promise<unknown>[] = [];
    for (const cb of listeners.get('install') ?? []) {
      cb({
        waitUntil: (p: Promise<unknown>) => installPromises.push(p),
      });
    }
    await Promise.all(installPromises);

    expect(selfMock.skipWaiting).toHaveBeenCalledOnce();
    const firstRequest = fetchMock.mock.calls[0]?.[0] as Request;
    expect(firstRequest.cache).toBe('reload');

    const activatePromises: Promise<unknown>[] = [];
    for (const cb of listeners.get('activate') ?? []) {
      cb({
        waitUntil: (p: Promise<unknown>) => activatePromises.push(p),
      });
    }
    await Promise.all(activatePromises);

    expect(selfMock.clients.claim).toHaveBeenCalledOnce();
    expect(cacheStore.has('wacrm-offline-v1')).toBe(false);
    expect(cacheStore.has('smartshift-offline-v2')).toBe(true);

    const v2Cache = cacheStore.get('smartshift-offline-v2')!;
    expect(v2Cache.has('https://app.smartshiftnow.com/offline')).toBe(true);
    expect(
      v2Cache.has(
        'https://app.smartshiftnow.com/_next/static/css/offline-app.css'
      )
    ).toBe(true);
    expect(
      v2Cache.has(
        'https://app.smartshiftnow.com/_next/static/chunks/offline-page.js'
      )
    ).toBe(true);
    expect(v2Cache.has('https://app.smartshiftnow.com/icon')).toBe(true);
  });

  it('serves cached /offline and static CSS when offline, and never falls back to PropFlow branding', async () => {
    const cachedOffline = new Response('<title>SmartShift CRM</title>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });
    const cachedCss = new Response('body{background:#020617}', {
      status: 200,
      headers: { 'Content-Type': 'text/css' },
    });

    const { listeners } = loadServiceWorker({
      initialCaches: {
        'smartshift-offline-v2': new Map([
          ['https://app.smartshiftnow.com/offline', cachedOffline],
          [
            'https://app.smartshiftnow.com/_next/static/css/offline-app.css',
            cachedCss,
          ],
        ]),
      },
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    });

    let navResponsePromise: Promise<Response> | undefined;
    for (const cb of listeners.get('fetch') ?? []) {
      cb({
        request: {
          method: 'GET',
          mode: 'navigate',
          url: 'https://app.smartshiftnow.com/pipelines',
        },
        respondWith: (p: Promise<Response>) => {
          navResponsePromise = p;
        },
      });
    }
    const navRes = await navResponsePromise!;
    const navBody = await navRes.text();
    expect(navBody).toContain('SmartShift CRM');
    expect(navBody).not.toContain('PropFlow');

    let cssResponsePromise: Promise<Response> | undefined;
    for (const cb of listeners.get('fetch') ?? []) {
      cb({
        request: {
          method: 'GET',
          mode: 'no-cors',
          url: 'https://app.smartshiftnow.com/_next/static/css/offline-app.css',
        },
        respondWith: (p: Promise<Response>) => {
          cssResponsePromise = p;
        },
      });
    }
    const cssRes = await cssResponsePromise!;
    expect(await cssRes.text()).toBe('body{background:#020617}');
  });

  it('serves an inline SmartShift CRM fallback page if /offline is missing from cache', async () => {
    const { listeners } = loadServiceWorker({
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    });

    let navResponsePromise: Promise<Response> | undefined;
    for (const cb of listeners.get('fetch') ?? []) {
      cb({
        request: {
          method: 'GET',
          mode: 'navigate',
          url: 'https://app.smartshiftnow.com/pipelines',
        },
        respondWith: (p: Promise<Response>) => {
          navResponsePromise = p;
        },
      });
    }

    const res = await navResponsePromise!;
    const html = await res.text();
    expect(res.status).toBe(503);
    expect(html).toContain('<title>SmartShift CRM</title>');
    expect(html).not.toContain('PropFlow');
  });
});
