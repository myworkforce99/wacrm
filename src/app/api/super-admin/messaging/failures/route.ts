import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { scrubSecrets, utcDaysAgoStart } from '@/lib/super-admin/scrub';

const DEFAULT_DAYS = 7;
const MAX_DAYS = 90;
const MAX_ROWS = 500;

const META_ERROR_HINTS: Record<number, string> = {
  190: 'Access token invalid or expired — re-authenticate or replace System User token',
  131026: 'Undeliverable — recipient is not on WhatsApp or blocked the number',
  131031:
    'WABA locked or restricted by Meta — check Business Manager Account Quality',
  131042:
    'Business eligibility / payment issue — add a valid payment method in WhatsApp Manager',
  131047: '24-hour customer service window closed — send an approved template',
  131049: 'Per-user Meta marketing frequency cap reached',
  131056:
    'Pair rate limit — too many messages sent to the same recipient rapidly',
  132000: 'Template parameter count does not match Meta definition',
  132001:
    'Template does not exist or is not approved in the requested language',
  132015: 'Template is paused by Meta due to quality or feedback',
};

interface FailedMessageRow {
  id: string;
  conversation_id: string;
  content_type: string;
  template_name: string | null;
  status: string;
  error_code: number | null;
  error_title: string | null;
  error_details: string | null;
  created_at: string;
  conversation:
    | { account_id: string; contact_id: string | null }
    | Array<{ account_id: string; contact_id: string | null }>
    | null;
}

/**
 * GET /api/super-admin/messaging/failures?accountId=&code=&days=7
 *
 * Platform-wide Meta Cloud API message failure inspector. Groups failures
 * by `error_code` with operator remediation hints and lists recent failed
 * messages joined with tenant workspace names.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const accountId = url.searchParams.get('accountId')?.trim() || '';
    const rawCode = url.searchParams.get('code')?.trim() || '';
    const rawDays = Number(url.searchParams.get('days'));

    const days =
      Number.isFinite(rawDays) && rawDays >= 1
        ? Math.min(MAX_DAYS, Math.floor(rawDays))
        : DEFAULT_DAYS;

    const codeNum = rawCode !== '' ? Number(rawCode) : null;
    if (rawCode !== '' && (!Number.isInteger(codeNum) || (codeNum ?? 0) < 0)) {
      return NextResponse.json(
        { error: 'Invalid error code filter' },
        { status: 400 }
      );
    }

    const sinceIso = utcDaysAgoStart(days).toISOString();

    let query = admin
      .from('messages')
      .select(
        'id, conversation_id, content_type, template_name, status, error_code, error_title, error_details, created_at, conversation:conversations!inner(account_id, contact_id)'
      )
      .eq('status', 'failed')
      .gte('created_at', sinceIso);

    if (accountId) {
      query = query.eq('conversation.account_id', accountId);
    }
    if (codeNum !== null) {
      query = query.eq('error_code', codeNum);
    }

    const orderedQuery = query
      .order('created_at', { ascending: false })
      .limit(MAX_ROWS);

    const [messagesRes, accountsRes] = await Promise.all([
      orderedQuery,
      admin.from('accounts').select('id, name'),
    ]);

    if (messagesRes.error) {
      console.error(
        '[super-admin/messaging/failures GET] query error:',
        messagesRes.error
      );
      return NextResponse.json(
        { error: 'Failed to load messaging failures' },
        { status: 500 }
      );
    }

    const accountName = new Map<string, string>();
    for (const a of accountsRes.data ?? []) {
      accountName.set(a.id, a.name);
    }

    const rows = (messagesRes.data ?? []) as FailedMessageRow[];
    const groupMap = new Map<
      string,
      {
        error_code: number | null;
        error_title: string | null;
        count: number;
        hint: string | null;
        latest_at: string;
        account_ids: Set<string>;
      }
    >();

    const failures = rows.map((row) => {
      const conv = Array.isArray(row.conversation)
        ? row.conversation[0]
        : row.conversation;
      const acctId = conv?.account_id ?? '';
      const key = row.error_code !== null ? String(row.error_code) : 'unknown';

      const existing = groupMap.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.error_title && row.error_title) {
          existing.error_title = row.error_title;
        }
        if (row.created_at > existing.latest_at) {
          existing.latest_at = row.created_at;
        }
        if (acctId) existing.account_ids.add(acctId);
      } else {
        groupMap.set(key, {
          error_code: row.error_code,
          error_title: row.error_title,
          count: 1,
          hint:
            row.error_code !== null
              ? (META_ERROR_HINTS[row.error_code] ?? null)
              : null,
          latest_at: row.created_at,
          account_ids: new Set(acctId ? [acctId] : []),
        });
      }

      return {
        id: row.id,
        account_id: acctId,
        account_name: accountName.get(acctId) ?? acctId,
        conversation_id: row.conversation_id,
        contact_id: conv?.contact_id ?? null,
        content_type: row.content_type,
        template_name: row.template_name,
        error_code: row.error_code,
        error_title: row.error_title,
        error_details: row.error_details,
        created_at: row.created_at,
      };
    });

    const byErrorCode = Array.from(groupMap.values())
      .map((g) => ({
        error_code: g.error_code,
        error_title: g.error_title,
        count: g.count,
        hint: g.hint,
        latest_at: g.latest_at,
        affected_accounts: g.account_ids.size,
      }))
      .sort((a, b) => b.count - a.count);

    return NextResponse.json(
      scrubSecrets({
        window_days: days,
        total_failures: failures.length,
        by_error_code: byErrorCode,
        failures: failures.slice(0, 100),
      })
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
