// ============================================================
// Super Admin operator Audit Log helper.
//
// Writes immutable operator action records to `public.super_admin_audit_logs`
// via the service-role client (RLS enabled with zero tenant policies).
// Always best-effort (never throws) and scrubs sensitive properties
// before persisting metadata.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { extractClientIp } from '@/lib/audit/log';
import { getSuperAdminClient } from '@/lib/auth/super-admin';
import { scrubSecrets } from '@/lib/super-admin/scrub';

export type SuperAdminAuditAction =
  | 'tenant.updated'
  | 'tenant.trial_extended'
  | 'tenant.stripe_synced'
  | 'whatsapp.provisioned'
  | 'whatsapp.updated'
  | 'whatsapp.reset'
  | 'whatsapp.templates_synced'
  | 'ai.settings_updated'
  | 'queue.remediated'
  | 'cron.triggered'
  | 'user.rescued'
  | 'support.test_lead_injected'
  | 'platform_admin.added'
  | 'platform_admin.removed'
  | 'kill_switch.updated'
  | 'billing_config.updated'
  | 'plan_config.updated';

export interface RecordSuperAdminAuditInput {
  admin?: SupabaseClient;
  operatorUserId: string | null;
  operatorEmail: string | null;
  action: SuperAdminAuditAction | (string & {});
  targetAccountId?: string | null;
  targetEntity?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  request?: Request;
}

/**
 * Best-effort persistence of a Super Admin operator action into
 * `super_admin_audit_logs`. Never throws so primary operator actions or
 * unit-test mocks without an audit table mock remain unaffected.
 */
export async function recordSuperAdminAudit(
  input: RecordSuperAdminAuditInput
): Promise<boolean> {
  try {
    if (!input.action) return false;

    const client =
      input.admin ??
      (process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
        ? getSuperAdminClient()
        : null);

    if (!client || typeof client.from !== 'function') {
      return false;
    }

    const table = client.from('super_admin_audit_logs');
    if (!table || typeof table.insert !== 'function') {
      return false;
    }

    const { error } = await table.insert({
      operator_user_id: input.operatorUserId,
      operator_email: input.operatorEmail,
      action: input.action,
      target_account_id: input.targetAccountId ?? null,
      target_entity: input.targetEntity ?? null,
      target_id: input.targetId ?? null,
      metadata: scrubSecrets(input.metadata ?? {}),
      ip_address: extractClientIp(input.request),
    });

    if (error) {
      console.error('[super-admin/audit] failed to insert log:', error.message);
      return false;
    }

    return true;
  } catch (err) {
    console.error('[super-admin/audit] unexpected error:', err);
    return false;
  }
}
