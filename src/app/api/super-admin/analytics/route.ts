import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { loadPlanCatalog } from '@/lib/billing/catalog';
import { PLAN_TIERS, resolvePlanTier } from '@/lib/billing/plans';
import { utcDayKeys, utcDaysAgoStart } from '@/lib/super-admin/scrub';

const DEFAULT_AI_DAYS = 30;
const DEFAULT_MSG_DAYS = 14;
const MAX_AI_ROWS = 25_000;
const MAX_MSG_ROWS = 50_000;
const TRIAL_EXPIRING_HOURS = 72;

interface AccountAnalyticsRow {
  id: string;
  name: string;
  plan_tier: string;
  subscription_status: string;
  current_period_end: string | null;
  seat_limit: number;
  created_at: string;
}

interface AiLogRow {
  provider: string;
  mode: string;
  total_tokens: number;
  created_at: string;
}

interface MessageStatusRow {
  status: string;
  created_at: string;
}

type RiskReason =
  'trial_expired' | 'trial_expiring_72h' | 'past_due' | 'paused';

/**
 * GET /api/super-admin/analytics?days=30&msgDays=14
 *
 * Platform-wide executive analytics for the Super Admin Overview tab:
 *   - Subscription KPIs & estimated MRR from `PLANS`
 *   - Plan-tier & subscription-status distributions
 *   - Expiring trials (<= 72h or expired) & past_due/paused watchlist
 *   - Daily AI token burn (last `days` UTC days, stacked by provider & mode)
 *   - Daily WhatsApp message throughput vs. failures (last `msgDays` UTC days)
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();

    const url = new URL(request.url);
    const rawDays = Number(url.searchParams.get('days'));
    const aiDays =
      Number.isFinite(rawDays) && rawDays >= 7
        ? Math.min(90, Math.floor(rawDays))
        : DEFAULT_AI_DAYS;

    const rawMsgDays = Number(url.searchParams.get('msgDays'));
    const msgDays =
      Number.isFinite(rawMsgDays) && rawMsgDays >= 7
        ? Math.min(30, Math.floor(rawMsgDays))
        : DEFAULT_MSG_DAYS;

    const now = new Date();
    const nowMs = now.getTime();
    const aiSince = utcDaysAgoStart(aiDays, now);
    const msgSince = utcDaysAgoStart(msgDays, now);

    const [accountsRes, aiLogsRes, messagesRes] = await Promise.all([
      admin
        .from('accounts')
        .select(
          'id, name, plan_tier, subscription_status, current_period_end, seat_limit, created_at'
        )
        .order('created_at', { ascending: false }),
      admin
        .from('ai_usage_log')
        .select('provider, mode, total_tokens, created_at')
        .gte('created_at', aiSince.toISOString())
        .limit(MAX_AI_ROWS),
      admin
        .from('messages')
        .select('status, created_at')
        .gte('created_at', msgSince.toISOString())
        .in('status', ['sent', 'delivered', 'read', 'failed'])
        .limit(MAX_MSG_ROWS),
    ]);

    if (accountsRes.error || aiLogsRes.error || messagesRes.error) {
      console.error(
        '[super-admin/analytics GET] query error:',
        accountsRes.error ?? aiLogsRes.error ?? messagesRes.error
      );
      return NextResponse.json(
        { error: 'Failed to load platform analytics' },
        { status: 500 }
      );
    }

    const accounts = (accountsRes.data ?? []) as AccountAnalyticsRow[];
    const aiLogs = (aiLogsRes.data ?? []) as AiLogRow[];
    const messageRows = (messagesRes.data ?? []) as MessageStatusRow[];

    let activePaying = 0;
    let trialing = 0;
    let pastDueOrPaused = 0;
    let canceled = 0;
    let trialsExpiringSoon = 0;
    let estimatedMrrUsd = 0;

    const planCounts = new Map<
      string,
      {
        tier: string;
        count: number;
        active_count: number;
        trialing_count: number;
        mrr_usd: number;
      }
    >();
    for (const tier of PLAN_TIERS) {
      planCounts.set(tier, {
        tier,
        count: 0,
        active_count: 0,
        trialing_count: 0,
        mrr_usd: 0,
      });
    }

    const statusOrder = [
      'active',
      'trialing',
      'past_due',
      'paused',
      'canceled',
    ] as const;
    const statusCounts = new Map<string, number>(
      statusOrder.map((s) => [s, 0])
    );

    const atRiskWorkspaces: Array<{
      id: string;
      name: string;
      plan_tier: string;
      subscription_status: string;
      current_period_end: string | null;
      seat_limit: number;
      risk_reason: RiskReason;
      hours_remaining: number | null;
    }> = [];

    const expiryCutoffMs = nowMs + TRIAL_EXPIRING_HOURS * 3_600_000;
    const catalog = await loadPlanCatalog();

    for (const acc of accounts) {
      const tier = resolvePlanTier(acc.plan_tier);
      const planDef = catalog.plans[tier];
      const planBucket = planCounts.get(tier)!;
      planBucket.count += 1;

      const status = acc.subscription_status || 'trialing';
      statusCounts.set(status, (statusCounts.get(status) ?? 0) + 1);

      if (status === 'active') {
        activePaying += 1;
        planBucket.active_count += 1;
        planBucket.mrr_usd += planDef.monthlyPriceUsd;
        estimatedMrrUsd += planDef.monthlyPriceUsd;
      } else if (status === 'trialing') {
        trialing += 1;
        planBucket.trialing_count += 1;
        if (acc.current_period_end) {
          const endMs = Date.parse(acc.current_period_end);
          if (Number.isFinite(endMs) && endMs <= expiryCutoffMs) {
            trialsExpiringSoon += 1;
            const hoursRemaining = Math.round((endMs - nowMs) / 3_600_000);
            atRiskWorkspaces.push({
              id: acc.id,
              name: acc.name,
              plan_tier: tier,
              subscription_status: status,
              current_period_end: acc.current_period_end,
              seat_limit: acc.seat_limit,
              risk_reason:
                endMs <= nowMs ? 'trial_expired' : 'trial_expiring_72h',
              hours_remaining: hoursRemaining,
            });
          }
        }
      } else if (status === 'past_due' || status === 'paused') {
        pastDueOrPaused += 1;
        atRiskWorkspaces.push({
          id: acc.id,
          name: acc.name,
          plan_tier: tier,
          subscription_status: status,
          current_period_end: acc.current_period_end,
          seat_limit: acc.seat_limit,
          risk_reason: status === 'past_due' ? 'past_due' : 'paused',
          hours_remaining: null,
        });
      } else if (status === 'canceled') {
        canceled += 1;
      }
    }

    const riskPriority: Record<RiskReason, number> = {
      past_due: 0,
      trial_expired: 1,
      trial_expiring_72h: 2,
      paused: 3,
    };
    atRiskWorkspaces.sort((a, b) => {
      const pDiff = riskPriority[a.risk_reason] - riskPriority[b.risk_reason];
      if (pDiff !== 0) return pDiff;
      return (a.hours_remaining ?? 0) - (b.hours_remaining ?? 0);
    });

    // Build Daily AI Token Burn buckets
    const aiDayList = utcDayKeys(aiDays, now);
    const aiDailyMap = new Map<
      string,
      {
        date: string;
        total_tokens: number;
        calls: number;
        gemini: number;
        openai: number;
        anthropic: number;
        auto_reply: number;
        draft: number;
        inbound_email: number;
        social_caption: number;
        playground: number;
      }
    >();
    for (const day of aiDayList) {
      aiDailyMap.set(day, {
        date: day,
        total_tokens: 0,
        calls: 0,
        gemini: 0,
        openai: 0,
        anthropic: 0,
        auto_reply: 0,
        draft: 0,
        inbound_email: 0,
        social_caption: 0,
        playground: 0,
      });
    }

    let aiTotalTokens = 0;
    let aiTotalCalls = 0;
    for (const row of aiLogs) {
      const dayKey = row.created_at?.slice(0, 10);
      const bucket = dayKey ? aiDailyMap.get(dayKey) : undefined;
      const tokens = row.total_tokens ?? 0;
      aiTotalTokens += tokens;
      aiTotalCalls += 1;
      if (!bucket) continue;

      bucket.total_tokens += tokens;
      bucket.calls += 1;
      if (row.provider === 'gemini') bucket.gemini += tokens;
      else if (row.provider === 'openai') bucket.openai += tokens;
      else if (row.provider === 'anthropic') bucket.anthropic += tokens;

      if (row.mode === 'auto_reply') bucket.auto_reply += tokens;
      else if (row.mode === 'draft') bucket.draft += tokens;
      else if (row.mode === 'inbound_email') bucket.inbound_email += tokens;
      else if (row.mode === 'social_caption') bucket.social_caption += tokens;
      else if (row.mode === 'playground') bucket.playground += tokens;
    }

    // Build Daily WhatsApp Message Throughput vs. Failures buckets
    const msgDayList = utcDayKeys(msgDays, now);
    const msgDailyMap = new Map<
      string,
      {
        date: string;
        sent: number;
        delivered: number;
        read: number;
        failed: number;
        total: number;
      }
    >();
    for (const day of msgDayList) {
      msgDailyMap.set(day, {
        date: day,
        sent: 0,
        delivered: 0,
        read: 0,
        failed: 0,
        total: 0,
      });
    }

    const msgTotals = {
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
      total: 0,
    };

    for (const row of messageRows) {
      const dayKey = row.created_at?.slice(0, 10);
      const bucket = dayKey ? msgDailyMap.get(dayKey) : undefined;
      const s = row.status;
      if (s === 'sent' || s === 'delivered' || s === 'read' || s === 'failed') {
        msgTotals[s] += 1;
        msgTotals.total += 1;
        if (bucket) {
          bucket[s] += 1;
          bucket.total += 1;
        }
      }
    }

    const failureRatePct =
      msgTotals.total > 0
        ? Number(((msgTotals.failed / msgTotals.total) * 100).toFixed(2))
        : 0;

    const primaryCurrency =
      catalog.plans.starter.currency ||
      catalog.plans.growth.currency ||
      catalog.plans.pro.currency ||
      'INR';

    return NextResponse.json({
      ai_window_days: aiDays,
      message_window_days: msgDays,
      kpis: {
        total_workspaces: accounts.length,
        active_paying: activePaying,
        trialing,
        past_due_or_paused: pastDueOrPaused,
        canceled,
        trials_expiring_soon: trialsExpiringSoon,
        estimated_mrr_usd: estimatedMrrUsd,
        mrr_currency: primaryCurrency,
        ai_tokens_window: aiTotalTokens,
        ai_calls_window: aiTotalCalls,
      },
      by_plan_tier: [...planCounts.values()],
      by_subscription_status: statusOrder.map((status) => ({
        status,
        count: statusCounts.get(status) ?? 0,
      })),
      at_risk_workspaces: atRiskWorkspaces,
      ai_daily: [...aiDailyMap.values()],
      messages_daily: [...msgDailyMap.values()],
      message_totals: {
        ...msgTotals,
        failure_rate_pct: failureRatePct,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
