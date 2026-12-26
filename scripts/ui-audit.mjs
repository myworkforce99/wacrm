// scripts/ui-audit.mjs
// Crawls every WaCRM route at mobile (390px) + desktop (1440px) widths and produces:
//   audit/screens/<route>-<viewport>.png            clean full-page screenshot
//   audit/screens/<route>-<viewport>.annotated.png  same, with numbered boxes on candidate slots
//   audit/manifest.json                             machine-readable list of candidate slots
//
// Setup:  npm i -D playwright && npx playwright install chromium
// Run:    npm run dev   (in another terminal)
//         node scripts/ui-audit.mjs
// Optional env vars:
//   BASE_URL=http://localhost:3000
//   STORAGE_STATE=scripts/.auth/state.json
//   OUT_DIR=audit
//   EXTRA_ROUTES=/properties/123,/flows/456,/super-admin
//
// First run opens a browser so you can log in once; the session is saved to STORAGE_STATE.

import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const STORAGE_STATE = process.env.STORAGE_STATE ?? 'scripts/.auth/state.json';
const OUT = process.env.OUT_DIR ?? 'audit';

const SETTINGS_TABS = [
  'profile',
  'security',
  'appearance',
  'whatsapp',
  'templates',
  'quick-replies',
  'fields',
  'deals',
  'members',
  'api',
  'routing',
  'billing',
  'cost-sheet',
  'workspace',
  'audit-logs',
];

const EXTRA_ROUTES = (process.env.EXTRA_ROUTES ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const ROUTES = [
  '/dashboard',
  '/inbox',
  '/contacts',
  '/contacts/import',
  '/site-visits',
  '/pipelines',
  '/properties',
  '/social-media',
  '/team',
  '/broadcasts',
  '/broadcasts/new',
  '/automations',
  '/automations/new',
  '/flows',
  '/agents',
  '/integrations',
  '/notifications',
  '/settings',
  ...SETTINGS_TABS.map((tab) => `/settings?tab=${tab}`),
  ...EXTRA_ROUTES,
];

// Public / auth pages are audited without the saved session.
// Note: `/` redirects to `/dashboard` when authenticated, so it must be in PUBLIC_ROUTES.
const PUBLIC_ROUTES = [
  '/',
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/offline',
  '/privacy',
  '/terms',
  '/data-deletion',
  '/data-deletion/status',
];

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
];

const slug = (r) => {
  if (r === '/') return 'home';
  return r
    .replace(/^\//, '')
    .replace(/\?tab=/g, '__tab-')
    .replace(/[?&=]/g, '_')
    .replace(/\//g, '_');
};

async function ensureLogin(browser) {
  if (fsSync.existsSync(STORAGE_STATE)) return;
  console.log(
    'No saved session. Log in in the opened window; it will continue automatically.'
  );
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/login`);
  await page.waitForURL(/\/dashboard/, { timeout: 5 * 60_000 });
  await fs.mkdir(path.dirname(STORAGE_STATE), { recursive: true });
  await ctx.storageState({ path: STORAGE_STATE });
  await ctx.close();
}

// Runs inside the page. Returns candidate slots (outermost-to-innermost; the LLM decides which matter).
function detectCandidates() {
  const MAX = 80;
  const out = [];
  const seen = new Map();
  const root = document.querySelector('main, [role="main"]') || document.body;

  const cssPath = (el) => {
    const parts = [];
    let cur = el;
    while (
      cur &&
      cur.nodeType === 1 &&
      parts.length < 5 &&
      cur !== document.body
    ) {
      if (cur.id) {
        parts.unshift(`#${cur.id}`);
        break;
      }
      const slot = cur.getAttribute('data-slot');
      let part = cur.tagName.toLowerCase();
      if (slot) part += `[data-slot="${slot}"]`;
      else if (cur.parentElement) {
        const sibs = [...cur.parentElement.children].filter(
          (c) => c.tagName === cur.tagName
        );
        if (sibs.length > 1) part += `:nth-of-type(${sibs.indexOf(cur) + 1})`;
      }
      parts.unshift(part);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };

  const add = (el, kind, min = { w: 120, h: 48 }) => {
    let kinds = seen.get(el);
    if (kinds?.has(kind)) return;
    const r = el.getBoundingClientRect();
    if (r.width < min.w || r.height < min.h) return;
    const cs = getComputedStyle(el);
    if (
      cs.display === 'none' ||
      cs.visibility === 'hidden' ||
      cs.opacity === '0'
    )
      return;
    // Ignore the app chrome (sidebar, bottom nav, desktop header, mobile top app bar).
    if (el.closest('nav, aside, header')) return;
    if (!kinds) {
      kinds = new Set();
      seen.set(el, kinds);
    }
    kinds.add(kind);
    const hasVisual =
      !!el.querySelector(
        'img, picture, canvas, video, svg:not(.lucide):not([class*="lucide"])'
      ) ||
      (cs.backgroundImage && cs.backgroundImage !== 'none');
    out.push({
      kind,
      selector: cssPath(el),
      rect: {
        x: Math.round(r.left + scrollX),
        y: Math.round(r.top + scrollY),
        w: Math.round(r.width),
        h: Math.round(r.height),
      },
      text: (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 120),
      hasVisual,
      childCount: el.children.length,
    });
  };

  const px = (v) => parseFloat(v) || 0;

  // Page header (PageHeader renders a div wrapping h1; public pages may wrap h1 directly)
  root.querySelectorAll('h1').forEach((h) => {
    if (h.closest('nav, aside, header')) return;
    const box = h.closest('div');
    if (box)
      add(
        box.parentElement && box.parentElement !== root
          ? box.parentElement
          : box,
        'page-header',
        { w: 200, h: 40 }
      );
  });

  // Banners / alerts
  root
    .querySelectorAll(
      '[role="alert"], [role="status"], [class*="banner"], [class*="alert"]'
    )
    .forEach((el) => add(el, 'banner-or-alert', { w: 160, h: 32 }));

  // Empty states
  const emptyRe =
    /(^|\s)(no [\w ]+|nothing|empty|get started|no results|yet|not connected|no data)\b/i;
  root.querySelectorAll('div, section, p').forEach((el) => {
    const t = (el.innerText || '').trim();
    if (
      t.length > 0 &&
      t.length < 160 &&
      el.children.length <= 6 &&
      emptyRe.test(t)
    ) {
      add(el, 'empty-state', { w: 120, h: 40 });
    }
  });

  // Tables and long lists (usually NOT decorated, flagged so the LLM can skip them)
  root
    .querySelectorAll('table, [role="table"], [role="grid"]')
    .forEach((el) => add(el, 'table'));
  root.querySelectorAll('ul, ol, [role="list"]').forEach((el) => {
    if (el.children.length >= 3) add(el, 'list');
  });

  // Cards / panels
  root.querySelectorAll('div, section, article, li').forEach((el) => {
    const cs = getComputedStyle(el);
    const rounded = px(cs.borderTopLeftRadius) >= 8;
    const outlined = px(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none';
    const filled =
      cs.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
      cs.backgroundColor !== 'transparent';
    if (rounded && (outlined || filled)) add(el, 'card', { w: 200, h: 80 });
  });

  // Prioritise by position, cap the count
  out.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
  return out.slice(0, MAX).map((c, i) => ({ id: i + 1, ...c }));
}

// Runs inside the page. Draws numbered boxes over candidates.
function drawOverlay(cands) {
  const wrap = document.createElement('div');
  wrap.id = '__audit_overlay';
  wrap.style.cssText =
    'position:absolute;inset:0;pointer-events:none;z-index:2147483647';
  const colors = {
    card: '#2563eb',
    'empty-state': '#dc2626',
    'banner-or-alert': '#d97706',
    'page-header': '#7c3aed',
    table: '#6b7280',
    list: '#059669',
  };
  cands.forEach((c) => {
    const box = document.createElement('div');
    const col = colors[c.kind] ?? '#000';
    box.style.cssText = `position:absolute;left:${c.rect.x}px;top:${c.rect.y}px;width:${c.rect.w}px;height:${c.rect.h}px;outline:2px dashed ${col};outline-offset:-2px`;
    const tag = document.createElement('span');
    tag.textContent = String(c.id);
    tag.style.cssText = `position:absolute;left:0;top:0;background:${col};color:#fff;font:700 11px/1 system-ui;padding:2px 4px`;
    box.appendChild(tag);
    wrap.appendChild(box);
  });
  document.body.appendChild(wrap);
}

async function auditPage(
  browser,
  { route, vp, storageState, isPublic = false }
) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    storageState,
    reducedMotion: 'reduce',
  });
  const page = await ctx.newPage();
  const shots = path.join(OUT, 'screens');
  const base = `${slug(route)}-${vp.name}`;
  try {
    await page.goto(`${BASE_URL}${route}`, {
      waitUntil: 'networkidle',
      timeout: 45_000,
    });
    // Wait for DashboardShell auth/profile loading spinner to settle if present.
    await page
      .waitForFunction(() => !document.querySelector('.animate-spin'), {
        timeout: 10_000,
      })
      .catch(() => {});
    await page.waitForTimeout(800);

    if (!isPublic && new URL(page.url()).pathname === '/login') {
      throw new Error(
        `Session expired (redirected to /login). Delete ${STORAGE_STATE} and re-run.`
      );
    }

    // DashboardShell scrolls inside <main> (h-[100dvh] overflow-hidden), so grow the viewport to fit the tallest scroller.
    const needed = await page.evaluate(() => {
      let max = Math.max(innerHeight, document.documentElement.scrollHeight);
      document.querySelectorAll('*').forEach((el) => {
        const cs = getComputedStyle(el);
        if (
          /(auto|scroll)/.test(cs.overflowY) &&
          el.scrollHeight > el.clientHeight + 20
        ) {
          max = Math.max(
            max,
            innerHeight + (el.scrollHeight - el.clientHeight)
          );
        }
      });
      return Math.min(max, 5000);
    });
    await page.setViewportSize({ width: vp.width, height: needed });
    await page.waitForTimeout(500);

    await page.screenshot({ path: path.join(shots, `${base}.png`) });
    const candidates = await page.evaluate(detectCandidates);
    await page.evaluate(drawOverlay, candidates);
    await page.screenshot({ path: path.join(shots, `${base}.annotated.png`) });

    return {
      route,
      viewport: vp.name,
      pageHeight: needed,
      screenshot: `screens/${base}.png`,
      annotated: `screens/${base}.annotated.png`,
      candidates,
    };
  } catch (err) {
    console.warn(`! ${route} (${vp.name}) failed: ${err.message}`);
    return { route, viewport: vp.name, error: err.message, candidates: [] };
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch({
  headless: !!fsSync.existsSync(STORAGE_STATE),
});
await ensureLogin(browser);
await fs.mkdir(path.join(OUT, 'screens'), { recursive: true });

const manifest = [];
for (const route of ROUTES) {
  for (const vp of VIEWPORTS) {
    console.log(`auditing ${route} @ ${vp.name}`);
    manifest.push(
      await auditPage(browser, { route, vp, storageState: STORAGE_STATE })
    );
  }
}
for (const route of PUBLIC_ROUTES) {
  for (const vp of VIEWPORTS) {
    console.log(`auditing ${route} @ ${vp.name} (public)`);
    manifest.push(
      await auditPage(browser, {
        route,
        vp,
        storageState: undefined,
        isPublic: true,
      })
    );
  }
}
await browser.close();

await fs.writeFile(
  path.join(OUT, 'manifest.json'),
  JSON.stringify(manifest, null, 2)
);
const total = manifest.reduce((n, m) => n + m.candidates.length, 0);
console.log(
  `Done. ${manifest.length} page captures, ${total} candidate slots -> ${OUT}/manifest.json`
);
