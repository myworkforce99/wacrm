import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  rulesSelect: '',
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

describe('GET /api/super-admin/support/portals/[accountId]', () => {
  const origDomain = process.env.INBOUND_EMAIL_DOMAIN;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rulesSelect = '';
    process.env.INBOUND_EMAIL_DOMAIN = 'inbound.propflow.io';
  });

  afterEach(() => {
    process.env.INBOUND_EMAIL_DOMAIN = origDomain;
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await GET(
      new Request('http://localhost/api/super-admin/support/portals/acc-1'),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(403);
  });

  it('queries real lead_routing_rules columns and returns scrubbed payload', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'accounts') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: {
                        id: 'acc-1',
                        name: 'Skyline Realty',
                        inbound_email_prefix: 'sky12345',
                        portal_connections: {
                          '99acres': {
                            connected: true,
                            api_key: 'LEGACY_SECRET',
                          },
                        },
                      },
                      error: null,
                    }),
                }),
              }),
            };
          }
          if (table === 'api_keys') {
            return {
              select: () => ({
                eq: () => ({
                  order: () =>
                    Promise.resolve({
                      data: [
                        {
                          id: 'k1',
                          name: 'Portal Webhook',
                          key_prefix: 'wacrm_live_abc123',
                          scopes: ['contacts:write'],
                          last_used_at: null,
                          expires_at: null,
                          revoked_at: null,
                          created_at: '2026-12-01T00:00:00Z',
                        },
                      ],
                      error: null,
                    }),
                }),
              }),
            };
          }
          return {
            select: (cols: string) => {
              mocks.rulesSelect = cols;
              return {
                eq: () => ({
                  order: () =>
                    Promise.resolve({
                      data: [
                        {
                          id: 'r1',
                          account_id: 'acc-1',
                          priority: 1,
                          condition_type: 'budget_gte',
                          condition_value: '10000000',
                          action_type: 'assign_to_role',
                          action_value: 'agent',
                          is_active: true,
                          created_at: '2026-12-01T00:00:00Z',
                        },
                      ],
                      error: null,
                    }),
                }),
              };
            },
          };
        },
      },
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/support/portals/acc-1'),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(200);
    expect(mocks.rulesSelect).toContain('action_value');
    expect(mocks.rulesSelect).not.toContain('target_agent_id');
    const json = await res.json();
    expect(json.account.capture_email).toBe(
      'leads+sky12345@inbound.propflow.io'
    );
    expect(json.account.portal_connections['99acres'].api_key).toBe(
      '[REDACTED]'
    );
    expect(json.api_keys[0].key_prefix).toBe('wacrm_live_abc123');
    expect(json.routing_rules[0].action_value).toBe('agent');
  });

  it('returns 500 instead of swallowing lead_routing_rules DB errors', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'accounts') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: {
                        id: 'acc-1',
                        name: 'Skyline Realty',
                        inbound_email_prefix: 'sky12345',
                        portal_connections: {},
                      },
                      error: null,
                    }),
                }),
              }),
            };
          }
          if (table === 'api_keys') {
            return {
              select: () => ({
                eq: () => ({
                  order: () => Promise.resolve({ data: [], error: null }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                order: () =>
                  Promise.resolve({
                    data: null,
                    error: { message: 'column does not exist' },
                  }),
              }),
            }),
          };
        },
      },
    });

    const res = await GET(
      new Request('http://localhost/api/super-admin/support/portals/acc-1'),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(500);
  });
});
