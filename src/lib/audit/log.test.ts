import { beforeEach, describe, expect, it, vi } from 'vitest';

const insertMock = vi.fn();
const fromMock = vi.fn(() => ({ insert: insertMock }));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: () => ({ from: fromMock }),
}));

import { extractClientIp, recordAuditLog } from './log';

describe('extractClientIp', () => {
  it('returns the first IP from x-forwarded-for', () => {
    const req = new Request('https://example.com', {
      headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
    });
    expect(extractClientIp(req)).toBe('203.0.113.10');
  });

  it('falls back to x-real-ip', () => {
    const req = new Request('https://example.com', {
      headers: { 'x-real-ip': '198.51.100.42' },
    });
    expect(extractClientIp(req)).toBe('198.51.100.42');
  });

  it('returns null when no headers or request are provided', () => {
    expect(extractClientIp()).toBeNull();
    expect(extractClientIp(new Request('https://example.com'))).toBeNull();
  });
});

describe('recordAuditLog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    insertMock.mockResolvedValue({ error: null });
  });

  it('inserts an audit log row scoped by accountId', async () => {
    const req = new Request('https://example.com', {
      headers: { 'x-forwarded-for': '203.0.113.5' },
    });

    const ok = await recordAuditLog({
      accountId: 'acc-1',
      actorUserId: 'user-1',
      actorEmail: 'owner@example.com',
      action: 'api_key.created',
      entityType: 'api_key',
      entityId: 'key-1',
      metadata: { name: 'Zapier' },
      request: req,
    });

    expect(ok).toBe(true);
    expect(fromMock).toHaveBeenCalledWith('audit_logs');
    expect(insertMock).toHaveBeenCalledWith({
      account_id: 'acc-1',
      actor_user_id: 'user-1',
      actor_email: 'owner@example.com',
      action: 'api_key.created',
      entity_type: 'api_key',
      entity_id: 'key-1',
      metadata: { name: 'Zapier' },
      ip_address: '203.0.113.5',
    });
  });

  it('swallows DB errors and returns false without throwing', async () => {
    insertMock.mockResolvedValueOnce({ error: { message: 'db down' } });
    const ok = await recordAuditLog({
      accountId: 'acc-1',
      action: 'whatsapp.disconnected',
    });
    expect(ok).toBe(false);
  });

  it('returns false when accountId or action is empty', async () => {
    const ok = await recordAuditLog({ accountId: '', action: 'test' });
    expect(ok).toBe(false);
    expect(insertMock).not.toHaveBeenCalled();
  });
});
