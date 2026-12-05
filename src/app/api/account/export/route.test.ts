import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const requireRoleMock = vi.fn();
const recordAuditLogMock = vi.fn();

function buildChain(result: unknown) {
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => Promise.resolve(result),
    maybeSingle: () => Promise.resolve(result),
    then: (resolve: (v: unknown) => void) => resolve(result),
  };
  return chain;
}

const fromMock = vi.fn((table: string) => {
  switch (table) {
    case 'accounts':
      return buildChain({
        data: { id: 'acc-1', name: 'Skyline Realty', default_currency: 'INR' },
      });
    case 'contacts':
      return buildChain({ data: [{ id: 'c-1', name: 'Asha' }] });
    case 'conversations':
      return buildChain({ data: [{ id: 'conv-1', contact_id: 'c-1' }] });
    case 'messages':
      return buildChain({
        data: [{ id: 'msg-1', conversation_id: 'conv-1', content_text: 'Hi' }],
      });
    default:
      return buildChain({ data: [] });
  }
});

vi.mock('@/lib/auth/account', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/auth/account')>(
      '@/lib/auth/account'
    );
  return {
    ...actual,
    requireRole: (...args: unknown[]) => requireRoleMock(...args),
  };
});

vi.mock('@/lib/audit/log', () => ({
  recordAuditLog: (...args: unknown[]) => recordAuditLogMock(...args),
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({ from: fromMock }),
}));

import { GET } from './route';
import { __resetRateLimitForTests } from '@/lib/rate-limit';

describe('GET /api/account/export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetRateLimitForTests();
    requireRoleMock.mockResolvedValue({
      userId: 'user-admin',
      accountId: 'acc-1',
      role: 'admin',
      account: { id: 'acc-1', name: 'Skyline Realty' },
    });
  });

  it('rejects agents and viewers with 403', async () => {
    requireRoleMock.mockRejectedValueOnce(new ForbiddenError());
    const res = await GET(
      new Request('https://example.com/api/account/export')
    );
    expect(res.status).toBe(403);
    expect(recordAuditLogMock).not.toHaveBeenCalled();
  });

  it('returns attachment JSON with tenant data and logs audit event', async () => {
    const res = await GET(
      new Request('https://example.com/api/account/export')
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain(
      'attachment; filename="workspace-export-'
    );
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = (await res.json()) as {
      counts: { contacts: number; conversations: number; messages: number };
      data: { contacts: unknown[]; messages: unknown[] };
    };
    expect(body.counts.contacts).toBe(1);
    expect(body.counts.conversations).toBe(1);
    expect(body.counts.messages).toBe(1);
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-1',
        actorUserId: 'user-admin',
        action: 'workspace.exported',
      })
    );
  });
});
