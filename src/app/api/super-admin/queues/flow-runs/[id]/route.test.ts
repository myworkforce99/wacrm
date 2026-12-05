import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

describe('GET /api/super-admin/queues/flow-runs/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/queues/flow-runs/fr-1'),
      { params: Promise.resolve({ id: 'fr-1' }) }
    );
    expect(res.status).toBe(403);
  });

  it('returns scrubbed flow run and chronological flow_run_events', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'flow_runs') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: {
                        id: 'fr-1',
                        flow_id: 'fl-1',
                        account_id: 'acc-1',
                        contact_id: 'ct-1',
                        conversation_id: 'cv-1',
                        status: 'active',
                        current_node_key: 'http_1',
                        reprompt_count: 0,
                        end_reason: null,
                        vars: {
                          budget: '1.5 Cr',
                          authorization: 'Bearer SECRET_HEADER',
                        },
                        started_at: '2026-12-05T10:00:00Z',
                        last_advanced_at: '2026-12-05T10:05:00Z',
                        ended_at: null,
                        flow: { name: 'Qualifier' },
                      },
                      error: null,
                    }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: () =>
                    Promise.resolve({
                      data: [
                        {
                          id: 'ev-1',
                          flow_run_id: 'fr-1',
                          event_type: 'started',
                          node_key: 'start',
                          payload: { api_key: 'SECRET_KEY' },
                          created_at: '2026-12-05T10:00:00Z',
                        },
                      ],
                      error: null,
                    }),
                }),
              }),
            }),
          };
        },
      },
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/queues/flow-runs/fr-1'),
      { params: Promise.resolve({ id: 'fr-1' }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.flow_run.flow_name).toBe('Qualifier');
    expect(json.flow_run.vars.budget).toBe('1.5 Cr');
    expect(json.flow_run.vars.authorization).toBe('[REDACTED]');
    expect(json.events[0].payload.api_key).toBe('[REDACTED]');
  });
});
