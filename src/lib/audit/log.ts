// ============================================================
// Server-side tenant Audit Log helper.
//
// Writes immutable compliance events to `public.audit_logs` via the
// service-role client so tenant users can never forge, update, or
// delete audit entries through browser RLS. Reads are gated by
// `audit_logs_admin_select` (`is_account_member(account_id, 'admin')`)
// and `requireRole('admin')` in `/api/account/audit-logs`.
//
// Recording an audit log is deliberately best-effort (never throws)
// so a transient logging hiccup cannot break primary CRM operations,
// while still surfacing structured errors to server logs.
// ============================================================

import { supabaseAdmin } from '@/lib/automations/admin-client';

export type AuditAction =
  | 'whatsapp.disconnected'
  | 'member.role_changed'
  | 'member.removed'
  | 'ownership.transferred'
  | 'api_key.created'
  | 'api_key.revoked'
  | 'workspace.exported'
  | 'workspace.updated'
  | 'workspace.deleted'
  | 'property.deleted'
  | 'social_account.disconnected';

export interface RecordAuditLogInput {
  accountId: string;
  actorUserId?: string | null;
  actorEmail?: string | null;
  action: AuditAction | (string & {});
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  request?: Request;
}

/**
 * Extract the best-effort client IP from standard proxy headers without
 * throwing on malformed inputs.
 */
export function extractClientIp(request?: Request): string | null {
  if (!request) return null;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp ? realIp.slice(0, 64) : null;
}

/**
 * Persist an audit event for a tenant workspace. Never throws so calling
 * routes remain resilient even if the `audit_logs` table has not yet been
 * migrated in a local dev DB.
 */
export async function recordAuditLog(
  input: RecordAuditLogInput
): Promise<boolean> {
  try {
    if (!input.accountId || !input.action) return false;

    const admin = supabaseAdmin();
    const { error } = await admin.from('audit_logs').insert({
      account_id: input.accountId,
      actor_user_id: input.actorUserId ?? null,
      actor_email: input.actorEmail ?? null,
      action: input.action,
      entity_type: input.entityType ?? null,
      entity_id: input.entityId ?? null,
      metadata: input.metadata ?? {},
      ip_address: extractClientIp(input.request),
    });

    if (error) {
      console.error('[audit] failed to record audit log:', {
        action: input.action,
        accountId: input.accountId,
        error: error.message,
      });
      return false;
    }

    return true;
  } catch (err) {
    console.error('[audit] unexpected error recording audit log:', err);
    return false;
  }
}
