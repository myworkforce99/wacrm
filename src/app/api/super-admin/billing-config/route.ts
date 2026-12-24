import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import {
  invalidatePlanCatalogCache,
  loadPlanCatalog,
} from '@/lib/billing/catalog';
import {
  getStripePriceIdForTier,
  PLAN_TIERS,
  type PlanTier,
} from '@/lib/billing/plans';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';

const PlanFeaturesSchema = z.object({
  ai_drafts: z.boolean(),
  ai_auto_reply: z.boolean(),
  broadcasts: z.boolean(),
  flows: z.boolean(),
  social_media: z.boolean(),
  api_access: z.boolean(),
});

const PlanPatchSchema = z.object({
  id: z.enum(['starter', 'growth', 'pro']),
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3,6}$/, 'Currency must be a 3-6 letter ISO code')
    .transform((s) => s.toUpperCase()),
  monthly_price: z.number().min(0).max(1_000_000),
  seat_limit: z.number().int().min(1).max(10_000),
  monthly_ai_tokens: z.number().int().min(0).max(100_000_000),
  max_broadcast_recipients: z.number().int().min(0).max(1_000_000),
  max_social_accounts: z.number().int().min(0).max(1_000),
  features: PlanFeaturesSchema,
  stripe_price_id: z.string().trim().max(120).nullable().optional(),
  is_popular: z.boolean().optional(),
  is_visible: z.boolean().optional(),
  sort_order: z.number().int().min(0).max(100).optional(),
});

const TrialPatchSchema = z.object({
  default_trial_days: z.number().int().min(0).max(365),
  default_trial_plan_tier: z.enum(['starter', 'growth', 'pro']),
  trial_expiry_mode: z.enum(['days', 'none']),
});

const BillingConfigPatchSchema = z
  .object({
    trial: TrialPatchSchema.optional(),
    plans: z.array(PlanPatchSchema).min(1).max(3).optional(),
    plan: PlanPatchSchema.optional(),
  })
  .refine(
    (v) =>
      v.trial !== undefined || v.plans !== undefined || v.plan !== undefined,
    {
      message: 'Provide trial settings and/or at least one plan update.',
    }
  );

function serializeCatalogResponse(
  catalog: Awaited<ReturnType<typeof loadPlanCatalog>>
) {
  const ordered = PLAN_TIERS.map((tier) => catalog.plans[tier]).sort(
    (a, b) => a.sortOrder - b.sortOrder
  );
  const envStripeFallback: Record<PlanTier, string | null> = {
    starter: getStripePriceIdForTier('starter'),
    growth: getStripePriceIdForTier('growth'),
    pro: getStripePriceIdForTier('pro'),
  };
  return {
    trial: {
      default_trial_days: catalog.trial.defaultTrialDays,
      default_trial_plan_tier: catalog.trial.defaultTrialPlanTier,
      trial_expiry_mode: catalog.trial.trialExpiryMode,
    },
    plans: ordered.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      currency: p.currency,
      monthly_price: p.monthlyPriceUsd,
      seat_limit: p.seatLimit,
      monthly_ai_tokens: p.monthlyAiTokens,
      max_broadcast_recipients: p.maxBroadcastRecipients,
      max_social_accounts: p.maxSocialAccounts,
      features: p.features,
      stripe_price_id:
        p.stripePriceId === envStripeFallback[p.id] ? null : p.stripePriceId,
      effective_stripe_price_id: p.stripePriceId,
      is_popular: p.isPopular,
      is_visible: p.isVisible,
      sort_order: p.sortOrder,
      updated_at: p.updatedAt,
    })),
    envStripeFallback,
    fetchedAt: catalog.fetchedAt,
  };
}

/**
 * GET /api/super-admin/billing-config
 *
 * Returns editable signup trial defaults and plan catalog configurations.
 */
export async function GET() {
  try {
    await requireSuperAdmin();
    const catalog = await loadPlanCatalog({ bypassCache: true });
    return NextResponse.json(serializeCatalogResponse(catalog));
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * PATCH /api/super-admin/billing-config
 *
 * Updates new-user signup trial defaults on `platform_settings` (`id='default'`)
 * and/or plan tier pricing, quotas, feature flags, visibility, and Stripe Price IDs
 * in `plan_configs`. Does not backfill existing `accounts` rows.
 */
export async function PATCH(request: Request) {
  try {
    const actor = await requireSuperAdmin();

    const raw = await request.json().catch(() => null);
    const parsed = BillingConfigPatchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid request body' },
        { status: 400 }
      );
    }

    const { trial, plans, plan } = parsed.data;
    const now = new Date().toISOString();

    if (trial) {
      const normalizedDays =
        trial.trial_expiry_mode === 'none' ? 0 : trial.default_trial_days;
      const { error: trialErr } = await actor.admin
        .from('platform_settings')
        .upsert(
          {
            id: 'default',
            default_trial_days: normalizedDays,
            default_trial_plan_tier: trial.default_trial_plan_tier,
            trial_expiry_mode: trial.trial_expiry_mode,
            updated_by: actor.userId,
            updated_at: now,
          },
          { onConflict: 'id' }
        );

      if (trialErr) {
        console.error(
          '[super-admin/billing-config PATCH] trial error:',
          trialErr
        );
        return NextResponse.json(
          { error: 'Failed to save trial defaults' },
          { status: 500 }
        );
      }

      await recordSuperAdminAudit({
        admin: actor.admin,
        operatorUserId: actor.userId,
        operatorEmail: actor.email,
        action: 'billing_config.updated',
        targetEntity: 'platform_settings',
        targetId: 'default',
        request,
        metadata: {
          default_trial_days: normalizedDays,
          default_trial_plan_tier: trial.default_trial_plan_tier,
          trial_expiry_mode: trial.trial_expiry_mode,
        },
      });
    }

    const planPatches = [...(plans ?? []), ...(plan ? [plan] : [])];
    if (planPatches.length > 0) {
      const rows = planPatches.map((p, idx) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        currency: p.currency,
        monthly_price: p.monthly_price,
        seat_limit: p.seat_limit,
        monthly_ai_tokens: p.monthly_ai_tokens,
        max_broadcast_recipients: p.max_broadcast_recipients,
        max_social_accounts: p.max_social_accounts,
        features: p.features,
        stripe_price_id: p.stripe_price_id?.trim() || null,
        is_popular: p.is_popular ?? p.id === 'growth',
        is_visible: p.is_visible ?? true,
        sort_order: p.sort_order ?? idx + 1,
        updated_by: actor.userId,
        updated_at: now,
      }));

      const { error: planErr } = await actor.admin
        .from('plan_configs')
        .upsert(rows, { onConflict: 'id' });

      if (planErr) {
        console.error(
          '[super-admin/billing-config PATCH] plans error:',
          planErr
        );
        return NextResponse.json(
          { error: 'Failed to save plan catalog' },
          { status: 500 }
        );
      }

      await recordSuperAdminAudit({
        admin: actor.admin,
        operatorUserId: actor.userId,
        operatorEmail: actor.email,
        action: 'plan_config.updated',
        targetEntity: 'plan_configs',
        targetId: planPatches.map((p) => p.id).join(','),
        request,
        metadata: {
          updated_tiers: planPatches.map((p) => ({
            id: p.id,
            currency: p.currency,
            monthly_price: p.monthly_price,
            seat_limit: p.seat_limit,
            monthly_ai_tokens: p.monthly_ai_tokens,
          })),
        },
      });
    }

    invalidatePlanCatalogCache();
    const freshCatalog = await loadPlanCatalog({ bypassCache: true });
    return NextResponse.json(serializeCatalogResponse(freshCatalog));
  } catch (err) {
    return toErrorResponse(err);
  }
}
