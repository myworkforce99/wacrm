import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  eqCalls: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

function makeAdminMock(rows: unknown[]) {
  const queryChain = {
    eq: (col: string, val: unknown) => {
      mocks.eqCalls(col, val);
      return queryChain;
    },
    gte: () => queryChain,
    order: () => queryChain,
    limit: () => Promise.resolve({ data: rows, error: null }),
  };

  return {
    from: (table: string) => {
      if (table === 'messages') {
        return {
          select: () => queryChain,
        };
      }
      return {
        select: () =>
          Promise.resolve({
            data: [
              { id: 'acc-1', name: 'Skyline Realty' },
              { id: 'acc-2', name: 'Metro Homes' },
            ],
            error: null,
          }),
      };
    },
  };
}

describe('GET /api/super-admin/messaging/failures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admin users with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(
      new ForbiddenError('Super admin access required')
    );
    const res = await GET(
      new Request('http://localhost/api/super-admin/messaging/failures')
    );
    expect(res.status).toBe(403);
  });

  it('rejects non-integer error code filter with 400', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: makeAdminMock([]),
    });
    const res = await GET(
      new Request(
        'http://localhost/api/super-admin/messaging/failures?code=abc'
      )
    );
    expect(res.status).toBe(400);
  });

  it('groups failed messages by Meta error_code with hints and filters', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: makeAdminMock([
        {
          id: 'm1',
          conversation_id: 'c1',
          content_type: 'text',
          template_name: null,
          status: 'failed',
          error_code: 131047,
          error_title: 'Re-engagement message',
          error_details: 'More than 24 hours have passed',
          created_at: '2026-12-06T01:00:00Z',
          conversation: { account_id: 'acc-1', contact_id: 'ct-1' },
        },
        {
          id: 'm2',
          conversation_id: 'c2',
          content_type: 'template',
          template_name: 'launch_v1',
          status: 'failed',
          error_code: 131042,
          error_title: 'Business eligibility payment issue',
          error_details: null,
          created_at: '2026-12-06T00:30:00Z',
          conversation: { account_id: 'acc-2', contact_id: 'ct-2' },
        },
        {
          id: 'm3',
          conversation_id: 'c3',
          content_type: 'text',
          template_name: null,
          status: 'failed',
          error_code: 131047,
          error_title: 'Re-engagement message',
          error_details: 'Outside 24h',
          created_at: '2026-12-05T20:00:00Z',
          conversation: { account_id: 'acc-2', contact_id: 'ct-3' },
        },
      ]),
    });

    const res = await GET(
      new Request(
        'http://localhost/api/super-admin/messaging/failures?accountId=acc-1&code=131047&days=14'
      )
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.window_days).toBe(14);
    expect(json.total_failures).toBe(3);
    expect(json.by_error_code[0]).toMatchObject({
      error_code: 131047,
      count: 2,
      affected_accounts: 2,
    });
    expect(json.by_error_code[0].hint).toContain('24-hour');
    expect(json.failures[0]).toMatchObject({
      id: 'm1',
      account_name: 'Skyline Realty',
      error_code: 131047,
    });
    expect(mocks.eqCalls).toHaveBeenCalledWith(
      'conversation.account_id',
      'acc-1'
    );
    expect(mocks.eqCalls).toHaveBeenCalledWith('error_code', 131047);
  });
});
