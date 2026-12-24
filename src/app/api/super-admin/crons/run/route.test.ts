import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  siteVisitsHandler: vi.fn(),
  socialPostsHandler: vi.fn(),
  staleLeadsHandler: vi.fn(),
  weeklyReportHandler: vi.fn(),
  automationsHandler: vi.fn(),
  flowsHandler: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('@/app/api/cron/site-visits/route', () => ({
  GET: mocks.siteVisitsHandler,
}));
vi.mock('@/app/api/cron/social-posts/route', () => ({
  GET: mocks.socialPostsHandler,
}));
vi.mock('@/app/api/cron/stale-leads/route', () => ({
  GET: mocks.staleLeadsHandler,
}));
vi.mock('@/app/api/cron/weekly-report/route', () => ({
  GET: mocks.weeklyReportHandler,
}));
vi.mock('@/app/api/automations/cron/route', () => ({
  GET: mocks.automationsHandler,
}));
vi.mock('@/app/api/flows/cron/route', () => ({
  GET: mocks.flowsHandler,
}));

import { POST } from './route';

describe('POST /api/super-admin/crons/run', () => {
  const origSecret = process.env.CRON_SECRET;
  const origAutoSecret = process.env.AUTOMATION_CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = 'test-cron-secret-123';
    delete process.env.AUTOMATION_CRON_SECRET;
  });

  afterEach(() => {
    if (origSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = origSecret;
    if (origAutoSecret === undefined) delete process.env.AUTOMATION_CRON_SECRET;
    else process.env.AUTOMATION_CRON_SECRET = origAutoSecret;
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await POST(
      new Request('http://localhost/api/super-admin/crons/run', {
        method: 'POST',
        body: JSON.stringify({ job: 'social-posts' }),
      })
    );
    expect(res.status).toBe(403);
  });

  it('rejects unknown cron job names with 400', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {},
    });
    const res = await POST(
      new Request('http://localhost/api/super-admin/crons/run', {
        method: 'POST',
        body: JSON.stringify({ job: 'drop-database' }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('returns 503 if CRON_SECRET is missing', async () => {
    delete process.env.CRON_SECRET;
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {},
    });
    const res = await POST(
      new Request('http://localhost/api/super-admin/crons/run', {
        method: 'POST',
        body: JSON.stringify({ job: 'social-posts' }),
      })
    );
    expect(res.status).toBe(503);
  });

  it('invokes the selected cron handler with Bearer CRON_SECRET and returns parsed summary', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {},
    });
    mocks.socialPostsHandler.mockResolvedValue(
      new Response(JSON.stringify({ processed: 4, published: 3, failed: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await POST(
      new Request('http://localhost/api/super-admin/crons/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job: 'social-posts' }),
      })
    );

    expect(res.status).toBe(200);
    const passedReq = mocks.socialPostsHandler.mock.calls[0]?.[0] as Request;
    expect(passedReq.headers.get('authorization')).toBe(
      'Bearer test-cron-secret-123'
    );

    const json = await res.json();
    expect(json).toMatchObject({
      job: 'social-posts',
      ok: true,
      status: 200,
      result: { processed: 4, published: 3, failed: 1 },
    });
    expect(JSON.stringify(json)).not.toContain('test-cron-secret-123');
  });

  it('falls back to AUTOMATION_CRON_SECRET and captures handler errors safely', async () => {
    delete process.env.CRON_SECRET;
    process.env.AUTOMATION_CRON_SECRET = 'auto-cron-fallback-456';
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {},
    });
    mocks.socialPostsHandler.mockRejectedValue(new Error('DB connection lost'));

    const res = await POST(
      new Request('http://localhost/api/super-admin/crons/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job: 'social-posts' }),
      })
    );

    expect(res.status).toBe(500);
    const passedReq = mocks.socialPostsHandler.mock.calls[0]?.[0] as Request;
    expect(passedReq.headers.get('authorization')).toBe(
      'Bearer auto-cron-fallback-456'
    );
    const json = await res.json();
    expect(json).toMatchObject({
      job: 'social-posts',
      ok: false,
      status: 500,
      result: { error: 'DB connection lost' },
    });
    expect(JSON.stringify(json)).not.toContain('auto-cron-fallback-456');
  });

  it('invokes automations and flows cron handlers with their internal URLs', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {},
    });
    mocks.automationsHandler.mockResolvedValue(
      new Response(JSON.stringify({ processed: 2 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    mocks.flowsHandler.mockResolvedValue(
      new Response(JSON.stringify({ swept: 3 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const autoRes = await POST(
      new Request('http://localhost/api/super-admin/crons/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job: 'automations' }),
      })
    );
    expect(autoRes.status).toBe(200);
    expect((mocks.automationsHandler.mock.calls[0]?.[0] as Request).url).toBe(
      'http://internal/api/automations/cron'
    );
    await expect(autoRes.json()).resolves.toMatchObject({
      job: 'automations',
      ok: true,
      result: { processed: 2 },
    });

    const flowsRes = await POST(
      new Request('http://localhost/api/super-admin/crons/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job: 'flows' }),
      })
    );
    expect(flowsRes.status).toBe(200);
    expect((mocks.flowsHandler.mock.calls[0]?.[0] as Request).url).toBe(
      'http://internal/api/flows/cron'
    );
    await expect(flowsRes.json()).resolves.toMatchObject({
      job: 'flows',
      ok: true,
      result: { swept: 3 },
    });
  });
});
