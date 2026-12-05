import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { daysAgoStart } from '@/lib/dashboard/date-utils';
import {
  getPlatformAiEnvStatus,
  loadPlatformAiSettings,
  resolvePlatformAiCredentials,
} from '@/lib/ai/platform';

const DEFAULT_WINDOW_DAYS = 30;
const MAX_ROWS = 25_000;

interface UsageRow {
  account_id: string;
  mode: string;
  provider: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  created_at: string;
}

/**
 * GET /api/super-admin/ai-usage?days=30
 *
 * Platform-wide AI spend/token aggregation across all workspaces,
 * plus active platform provider/model settings and `.env` status.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();

    const url = new URL(request.url);
    const rawDays = Number(url.searchParams.get('days'));
    const days =
      Number.isFinite(rawDays) && rawDays >= 1
        ? Math.min(90, Math.floor(rawDays))
        : DEFAULT_WINDOW_DAYS;

    const since = daysAgoStart(days - 1);

    const [logsRes, accountsRes, settingsOverride] = await Promise.all([
      admin
        .from('ai_usage_log')
        .select(
          'account_id, mode, provider, model, prompt_tokens, completion_tokens, total_tokens, created_at'
        )
        .gte('created_at', since.toISOString())
        .order('created_at', { ascending: false })
        .limit(MAX_ROWS),
      admin
        .from('accounts')
        .select('id, name, plan_tier, ai_monthly_token_limit'),
      loadPlatformAiSettings(),
    ]);

    if (logsRes.error) {
      console.error('[super-admin/ai-usage GET] fetch error:', logsRes.error);
      return NextResponse.json(
        { error: 'Failed to load AI usage' },
        { status: 500 }
      );
    }

    const accountMeta = new Map<
      string,
      { name: string; plan_tier: string; ai_monthly_token_limit: number | null }
    >();
    for (const a of accountsRes.data ?? []) {
      accountMeta.set(a.id, {
        name: a.name,
        plan_tier: a.plan_tier,
        ai_monthly_token_limit: a.ai_monthly_token_limit ?? null,
      });
    }

    const rows = (logsRes.data ?? []) as UsageRow[];

    let promptTokens = 0;
    let completionTokens = 0;
    let totalTokens = 0;

    const byTenant = new Map<
      string,
      {
        account_id: string;
        account_name: string;
        plan_tier: string;
        ai_monthly_token_limit: number | null;
        calls: number;
        prompt_tokens: number;
        completion_tokens: number;
        total_tokens: number;
      }
    >();

    const byModel = new Map<
      string,
      { provider: string; model: string; calls: number; total_tokens: number }
    >();

    const byMode = new Map<
      string,
      { mode: string; calls: number; total_tokens: number }
    >();

    for (const r of rows) {
      promptTokens += r.prompt_tokens ?? 0;
      completionTokens += r.completion_tokens ?? 0;
      totalTokens += r.total_tokens ?? 0;

      const meta = accountMeta.get(r.account_id);
      const tEntry = byTenant.get(r.account_id) ?? {
        account_id: r.account_id,
        account_name: meta?.name ?? r.account_id,
        plan_tier: meta?.plan_tier ?? 'starter',
        ai_monthly_token_limit: meta?.ai_monthly_token_limit ?? null,
        calls: 0,
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
      };
      tEntry.calls += 1;
      tEntry.prompt_tokens += r.prompt_tokens ?? 0;
      tEntry.completion_tokens += r.completion_tokens ?? 0;
      tEntry.total_tokens += r.total_tokens ?? 0;
      byTenant.set(r.account_id, tEntry);

      const mk = `${r.provider}:${r.model}`;
      const mEntry = byModel.get(mk) ?? {
        provider: r.provider,
        model: r.model,
        calls: 0,
        total_tokens: 0,
      };
      mEntry.calls += 1;
      mEntry.total_tokens += r.total_tokens ?? 0;
      byModel.set(mk, mEntry);

      const modeEntry = byMode.get(r.mode) ?? {
        mode: r.mode,
        calls: 0,
        total_tokens: 0,
      };
      modeEntry.calls += 1;
      modeEntry.total_tokens += r.total_tokens ?? 0;
      byMode.set(r.mode, modeEntry);
    }

    const effective = resolvePlatformAiCredentials(settingsOverride);

    return NextResponse.json({
      window_days: days,
      totals: {
        calls: rows.length,
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: totalTokens,
      },
      by_tenant: [...byTenant.values()].sort(
        (a, b) => b.total_tokens - a.total_tokens
      ),
      by_model: [...byModel.values()].sort(
        (a, b) => b.total_tokens - a.total_tokens
      ),
      by_mode: [...byMode.values()].sort(
        (a, b) => b.total_tokens - a.total_tokens
      ),
      platform_settings: settingsOverride ?? {
        ai_provider: null,
        ai_model: null,
      },
      effective_ai: effective
        ? { provider: effective.provider, model: effective.model }
        : null,
      env_status: getPlatformAiEnvStatus(),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
