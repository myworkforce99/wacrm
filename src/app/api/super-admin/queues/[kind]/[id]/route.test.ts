import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  updateCalls: vi.fn(),
  eventInsertCalls: vi.fn(),
  auditInsertCalls: vi.fn(),
  claimBroadcastDelivery: vi.fn(),
  planBroadcastResume: vi.fn(),
  markBroadcastSending: vi.fn(),
  deliverBroadcast: vi.fn(),
  releaseBroadcastDelivery: vi.fn(),
}));

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return {
    ...actual,
    after: vi.fn((fn: () => void | Promise<void>) => {
      void fn();
    }),
  };
});

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('@/lib/whatsapp/broadcast-resume', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/whatsapp/broadcast-resume')
  >('@/lib/whatsapp/broadcast-resume');
  return {
    ...actual,
    claimBroadcastDelivery: mocks.claimBroadcastDelivery,
    planBroadcastResume: mocks.planBroadcastResume,
    markBroadcastSending: mocks.markBroadcastSending,
    releaseBroadcastDelivery: mocks.releaseBroadcastDelivery,
  };
});

vi.mock('@/lib/whatsapp/broadcast-core', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/whatsapp/broadcast-core')
  >('@/lib/whatsapp/broadcast-core');
  return {
    ...actual,
    deliverBroadcast: mocks.deliverBroadcast,
    finalizeBroadcastStatus: vi.fn().mockResolvedValue(undefined),
  };
});

import { POST } from './route';

function makeSimpleAdminMock(result: Record<string, unknown> | null) {
  return {
    from: (table: string) => {
      if (table === 'super_admin_audit_logs') {
        return {
          insert: (payload: unknown) => {
            mocks.auditInsertCalls(payload);
            return Promise.resolve({ error: null });
          },
        };
      }
      if (table === 'flow_run_events') {
        return {
          insert: (payload: unknown) => {
            mocks.eventInsertCalls(payload);
            return Promise.resolve({ error: null });
          },
        };
      }
      return {
        update: (payload: unknown) => {
          mocks.updateCalls(table, payload);
          return {
            eq: () => ({
              select: () => ({
                maybeSingle: () =>
                  Promise.resolve({ data: result, error: null }),
              }),
            }),
          };
        },
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: result, error: null }),
          }),
        }),
      };
    },
  };
}

describe('POST /api/super-admin/queues/[kind]/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await POST(
      new Request('http://localhost/api/super-admin/queues/flow_run/fr-1', {
        method: 'POST',
        body: JSON.stringify({ action: 'force_end' }),
      }),
      { params: Promise.resolve({ kind: 'flow_run', id: 'fr-1' }) }
    );
    expect(res.status).toBe(403);
  });

  it('rejects unsupported queue kind or mismatched action with 400', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: makeSimpleAdminMock(null),
    });

    const badKind = await POST(
      new Request('http://localhost/api/super-admin/queues/unknown/1', {
        method: 'POST',
        body: JSON.stringify({ action: 'requeue' }),
      }),
      { params: Promise.resolve({ kind: 'unknown', id: '1' }) }
    );
    expect(badKind.status).toBe(400);

    const badAction = await POST(
      new Request('http://localhost/api/super-admin/queues/flow_run/fr-1', {
        method: 'POST',
        body: JSON.stringify({ action: 'reenable' }),
      }),
      { params: Promise.resolve({ kind: 'flow_run', id: 'fr-1' }) }
    );
    expect(badAction.status).toBe(400);
  });

  it('requeues a failed social post', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: makeSimpleAdminMock({
        id: 'sp-1',
        account_id: 'acc-1',
        status: 'scheduled',
      }),
    });

    const res = await POST(
      new Request('http://localhost/api/super-admin/queues/social_post/sp-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'requeue' }),
      }),
      { params: Promise.resolve({ kind: 'social_post', id: 'sp-1' }) }
    );
    expect(res.status).toBe(200);
    expect(mocks.updateCalls).toHaveBeenCalledWith(
      'social_posts',
      expect.objectContaining({
        status: 'scheduled',
        failure_reason: null,
      })
    );
    expect(mocks.auditInsertCalls).toHaveBeenCalledWith(
      expect.objectContaining({
        target_account_id: 'acc-1',
        target_entity: 'social_post',
        target_id: 'sp-1',
      })
    );
  });

  it('force-ends a stalled flow run and logs a timeout event', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: makeSimpleAdminMock({
        id: 'fr-1',
        account_id: 'acc-2',
        status: 'timed_out',
        end_reason: 'super_admin_terminated',
      }),
    });

    const res = await POST(
      new Request('http://localhost/api/super-admin/queues/flow_run/fr-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'force_end' }),
      }),
      { params: Promise.resolve({ kind: 'flow_run', id: 'fr-1' }) }
    );
    expect(res.status).toBe(200);
    expect(mocks.updateCalls).toHaveBeenCalledWith(
      'flow_runs',
      expect.objectContaining({
        status: 'timed_out',
        end_reason: 'super_admin_terminated',
      })
    );
    expect(mocks.eventInsertCalls).toHaveBeenCalledWith(
      expect.objectContaining({
        flow_run_id: 'fr-1',
        event_type: 'timeout',
      })
    );
    expect(mocks.auditInsertCalls).toHaveBeenCalledWith(
      expect.objectContaining({
        target_account_id: 'acc-2',
        target_entity: 'flow_run',
        target_id: 'fr-1',
      })
    );
  });

  it('reenables a disabled webhook endpoint and resets failure_count', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: makeSimpleAdminMock({
        id: 'wh-1',
        account_id: 'acc-3',
        is_active: true,
        failure_count: 0,
      }),
    });

    const res = await POST(
      new Request(
        'http://localhost/api/super-admin/queues/webhook_endpoint/wh-1',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reenable' }),
        }
      ),
      { params: Promise.resolve({ kind: 'webhook_endpoint', id: 'wh-1' }) }
    );
    expect(res.status).toBe(200);
    expect(mocks.updateCalls).toHaveBeenCalledWith('webhook_endpoints', {
      is_active: true,
      failure_count: 0,
    });
    expect(mocks.auditInsertCalls).toHaveBeenCalledWith(
      expect.objectContaining({
        target_account_id: 'acc-3',
        target_entity: 'webhook_endpoint',
        target_id: 'wh-1',
      })
    );
  });

  it('resumes a stuck broadcast via broadcast-resume machinery', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: makeSimpleAdminMock({
        id: 'bc-1',
        account_id: 'acc-1',
        status: 'sending',
      }),
    });
    mocks.claimBroadcastDelivery.mockResolvedValue(true);
    mocks.planBroadcastResume.mockResolvedValue({
      plan: { broadcastId: 'bc-1', planned: [{ recipientRowId: 'r1' }] },
      remaining: 0,
      unsendable: 0,
    });
    mocks.markBroadcastSending.mockResolvedValue(undefined);
    mocks.deliverBroadcast.mockResolvedValue(undefined);
    mocks.releaseBroadcastDelivery.mockResolvedValue(undefined);

    const res = await POST(
      new Request('http://localhost/api/super-admin/queues/broadcast/bc-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resume' }),
      }),
      { params: Promise.resolve({ kind: 'broadcast', id: 'bc-1' }) }
    );
    expect(res.status).toBe(202);
    const json = await res.json();
    expect(json).toMatchObject({
      success: true,
      broadcast_id: 'bc-1',
      resuming: 1,
    });
  });
});
