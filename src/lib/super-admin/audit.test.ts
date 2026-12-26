import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { recordSuperAdminAudit } from './audit';

describe('recordSuperAdminAudit', () => {
  it('inserts scrubbed metadata and client IP into super_admin_audit_logs', async () => {
    const insertMock = vi.fn().mockResolvedValue({ error: null });
    const fakeAdmin = {
      from: (table: string) => {
        expect(table).toBe('super_admin_audit_logs');
        return { insert: insertMock };
      },
    } as unknown as SupabaseClient;

    const ok = await recordSuperAdminAudit({
      admin: fakeAdmin,
      operatorUserId: 'sa-1',
      operatorEmail: 'ops@propflow.io',
      action: 'kill_switch.updated',
      targetAccountId: null,
      targetEntity: 'platform_settings',
      targetId: 'default',
      metadata: {
        broadcasts_enabled: false,
        access_token: 'SECRET_TOKEN',
      },
      request: new Request(
        'http://localhost/api/super-admin/platform-settings',
        {
          headers: { 'x-forwarded-for': '203.0.113.42, 10.0.0.1' },
        }
      ),
    });

    expect(ok).toBe(true);
    expect(insertMock).toHaveBeenCalledWith({
      operator_user_id: 'sa-1',
      operator_email: 'ops@propflow.io',
      action: 'kill_switch.updated',
      target_account_id: null,
      target_entity: 'platform_settings',
      target_id: 'default',
      metadata: {
        broadcasts_enabled: false,
        access_token: '[REDACTED]',
      },
      ip_address: '203.0.113.42',
    });
  });

  it('returns false gracefully when mock admin lacks insert or throws', async () => {
    const partialAdmin = {
      from: () => ({ select: () => Promise.resolve({ data: [] }) }),
    } as unknown as SupabaseClient;

    await expect(
      recordSuperAdminAudit({
        admin: partialAdmin,
        operatorUserId: 'sa-1',
        operatorEmail: 'ops@propflow.io',
        action: 'tenant.updated',
      })
    ).resolves.toBe(false);
  });
});
