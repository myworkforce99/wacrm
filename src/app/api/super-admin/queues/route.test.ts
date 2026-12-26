import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  webhookSelect: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

function makeChain(data: unknown[]) {
  const chain = {
    eq: () => chain,
    in: () => chain,
    or: () => chain,
    lt: () => chain,
    order: () => chain,
    limit: () => Promise.resolve({ data, error: null }),
  };
  return chain;
}

describe('GET /api/super-admin/queues', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/queues')
    );
    expect(res.status).toBe(403);
  });

  it('returns all 5 actionable queues with hydrated account_name and no webhook secrets', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'social_posts') {
            return {
              select: () =>
                makeChain([
                  {
                    id: 'sp-1',
                    account_id: 'acc-1',
                    social_account_id: 'sa-1',
                    status: 'failed',
                    failure_reason: 'Media fetch failed',
                    retry_count: 3,
                    scheduled_at: '2026-12-05T10:00:00Z',
                    last_attempt_at: '2026-12-05T10:05:00Z',
                    created_at: '2026-12-05T09:00:00Z',
                    social_account: {
                      platform: 'instagram',
                      display_name: '@skyline',
                    },
                  },
                ]),
            };
          }
          if (table === 'broadcasts') {
            return {
              select: () =>
                makeChain([
                  {
                    id: 'bc-1',
                    account_id: 'acc-1',
                    name: 'Diwali Launch',
                    template_name: 'new_launch',
                    template_language: 'en_US',
                    status: 'sending',
                    total_recipients: 100,
                    sent_count: 42,
                    delivered_count: 40,
                    failed_count: 2,
                    delivery_locked_at: null,
                    created_at: '2026-12-05T08:00:00Z',
                    updated_at: '2026-12-05T08:10:00Z',
                  },
                ]),
            };
          }
          if (table === 'flow_runs') {
            return {
              select: () =>
                makeChain([
                  {
                    id: 'fr-1',
                    flow_id: 'fl-1',
                    account_id: 'acc-1',
                    contact_id: 'ct-1',
                    conversation_id: 'cv-1',
                    status: 'active',
                    current_node_key: 'ask_budget',
                    reprompt_count: 1,
                    end_reason: null,
                    started_at: '2026-12-05T06:00:00Z',
                    last_advanced_at: '2026-12-05T06:05:00Z',
                    ended_at: null,
                    flow: { name: 'Buyer Qualifier' },
                  },
                ]),
            };
          }
          if (table === 'automation_pending_executions') {
            return {
              select: () =>
                makeChain([
                  {
                    id: 'ap-1',
                    automation_id: 'au-1',
                    account_id: 'acc-1',
                    contact_id: 'ct-1',
                    log_id: 'al-1',
                    next_step_position: 2,
                    branch: 'yes',
                    status: 'pending',
                    run_at: '2026-12-05T09:00:00Z',
                    created_at: '2026-12-05T08:00:00Z',
                  },
                ]),
            };
          }
          if (table === 'webhook_endpoints') {
            return {
              select: (cols: string) => {
                mocks.webhookSelect(cols);
                return makeChain([
                  {
                    id: 'wh-1',
                    account_id: 'acc-1',
                    url: 'https://crm.example.com/hook',
                    events: ['message.received'],
                    is_active: false,
                    failure_count: 15,
                    last_delivery_at: null,
                    created_at: '2026-11-01T00:00:00Z',
                  },
                ]);
              },
            };
          }
          return {
            select: () =>
              Promise.resolve({
                data: [{ id: 'acc-1', name: 'Skyline Realty' }],
                error: null,
              }),
          };
        },
      },
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/queues')
    );
    expect(res.status).toBe(200);
    expect(mocks.webhookSelect.mock.calls[0]?.[0]).not.toContain('secret');

    const json = await res.json();
    expect(json.counts).toEqual({
      social_posts: 1,
      broadcasts: 1,
      flow_runs: 1,
      automation_pending: 1,
      webhook_endpoints: 1,
    });
    expect(json.flow_runs[0]).toMatchObject({
      id: 'fr-1',
      flow_name: 'Buyer Qualifier',
      account_name: 'Skyline Realty',
    });
    expect(json.webhook_endpoints[0]).toMatchObject({
      id: 'wh-1',
      is_active: false,
      failure_count: 15,
      account_name: 'Skyline Realty',
    });
  });
});
