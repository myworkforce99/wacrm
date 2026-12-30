'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Clock,
  CreditCard,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { formatPlanPrice, type PlanFeature } from '@/lib/billing/plans';
import { formatDateTime } from '@/lib/date';
import type {
  BillingConfigResponse,
  BillingPlanConfigItem,
  BillingTrialConfigState,
  PlatformConfigView,
} from './types';

interface PlansBillingTabProps {
  config: BillingConfigResponse | null;
  loading: boolean;
  savingTrial: boolean;
  savingTier: string | null;
  onRefresh: () => void;
  onSaveTrial: (trial: BillingTrialConfigState) => void;
  onSavePlan: (plan: BillingPlanConfigItem) => void;
  onSaveAllPlans: (plans: BillingPlanConfigItem[]) => void;
  platformConfig?: PlatformConfigView | null;
  savingPlatformConfig?: boolean;
  onSavePlatformConfig?: (payload: Record<string, unknown>) => Promise<boolean>;
}

const FEATURE_KEYS: Array<{
  key: PlanFeature;
  labelKey:
    | 'featureAiDraftsLabel'
    | 'featureAiAutoReplyLabel'
    | 'featureBroadcastsLabel'
    | 'featureFlowsLabel'
    | 'featureSocialMediaLabel'
    | 'featureApiAccessLabel';
}> = [
  { key: 'ai_drafts', labelKey: 'featureAiDraftsLabel' },
  { key: 'ai_auto_reply', labelKey: 'featureAiAutoReplyLabel' },
  { key: 'broadcasts', labelKey: 'featureBroadcastsLabel' },
  { key: 'flows', labelKey: 'featureFlowsLabel' },
  { key: 'social_media', labelKey: 'featureSocialMediaLabel' },
  { key: 'api_access', labelKey: 'featureApiAccessLabel' },
];

const TRIAL_DAY_PRESETS = [0, 7, 14, 30];
const CURRENCY_PRESETS = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'];

export function PlansBillingTab({
  config,
  loading,
  savingTrial,
  savingTier,
  onRefresh,
  onSaveTrial,
  onSavePlan,
  onSaveAllPlans,
  platformConfig,
  savingPlatformConfig = false,
  onSavePlatformConfig,
}: PlansBillingTabProps) {
  const t = useTranslations('SuperAdmin');

  const [stripeSecretKey, setStripeSecretKey] = useState('');
  const [stripeWebhookSecret, setStripeWebhookSecret] = useState('');
  const [paymentMethodTypes, setPaymentMethodTypes] = useState(
    () => platformConfig?.stripe_payment_method_types ?? ''
  );
  const [lastPlatformSyncedAt, setLastPlatformSyncedAt] = useState<
    string | null
  >(() => platformConfig?.updated_at ?? null);
  const [hydratedStripe, setHydratedStripe] = useState(() =>
    Boolean(platformConfig)
  );

  if (
    platformConfig &&
    (!hydratedStripe || platformConfig.updated_at !== lastPlatformSyncedAt)
  ) {
    setHydratedStripe(true);
    setLastPlatformSyncedAt(platformConfig.updated_at);
    setPaymentMethodTypes(platformConfig.stripe_payment_method_types);
  }

  const [trialDraft, setTrialDraft] = useState<BillingTrialConfigState>(() => ({
    default_trial_days: config?.trial.default_trial_days ?? 14,
    default_trial_plan_tier: config?.trial.default_trial_plan_tier ?? 'starter',
    trial_expiry_mode: config?.trial.trial_expiry_mode ?? 'days',
  }));
  const [plansDraft, setPlansDraft] = useState<BillingPlanConfigItem[]>(
    () => config?.plans ?? []
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    () => config?.fetchedAt ?? null
  );

  // Sync draft state when fresh data arrives from the server
  if (config && config.fetchedAt !== lastSyncedAt) {
    setLastSyncedAt(config.fetchedAt);
    setTrialDraft(config.trial);
    setPlansDraft(config.plans);
  }
  if (config && plansDraft.length === 0 && config.plans.length > 0) {
    setTrialDraft(config.trial);
    setPlansDraft(config.plans);
  }

  const updatePlanField = (
    tier: BillingPlanConfigItem['id'],
    updater: (prev: BillingPlanConfigItem) => BillingPlanConfigItem
  ) => {
    setPlansDraft((prev) => prev.map((p) => (p.id === tier ? updater(p) : p)));
  };

  const selectedTrialPlan =
    plansDraft.find((p) => p.id === trialDraft.default_trial_plan_tier) ??
    config?.plans.find((p) => p.id === trialDraft.default_trial_plan_tier);

  if (loading && !config) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t('plansBillingTitle')}</h2>
          <p className="text-muted-foreground text-xs">
            {t('plansBillingDesc')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 size-3.5" />
            )}
            {t('refresh')}
          </Button>
          {plansDraft.length > 0 && (
            <Button
              size="sm"
              onClick={() => onSaveAllPlans(plansDraft)}
              disabled={savingTier !== null}
            >
              {savingTier === 'all' ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <Save className="mr-1.5 size-3.5" />
              )}
              {t('saveAllPlansBtn')}
            </Button>
          )}
        </div>
      </div>

      {/* New User Signup Trial Defaults */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="text-primary size-4" />
                {t('trialDefaultsTitle')}
              </CardTitle>
              <CardDescription>{t('trialDefaultsDesc')}</CardDescription>
            </div>
            <Button
              size="sm"
              onClick={() => onSaveTrial(trialDraft)}
              disabled={savingTrial}
            >
              {savingTrial ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <Save className="mr-1.5 size-3.5" />
              )}
              {t('saveTrialDefaultsBtn')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label>{t('trialModeLabel')}</Label>
              <Select
                value={trialDraft.trial_expiry_mode}
                onValueChange={(v) => {
                  const mode = (v as 'days' | 'none') || 'days';
                  setTrialDraft((prev) => ({
                    ...prev,
                    trial_expiry_mode: mode,
                    default_trial_days:
                      mode === 'none'
                        ? 0
                        : prev.default_trial_days <= 0
                          ? 14
                          : prev.default_trial_days,
                  }));
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="days">{t('trialModeDays')}</SelectItem>
                  <SelectItem value="none">{t('trialModeNone')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sa-trial-days">
                {t('trialDurationDaysLabel')}
              </Label>
              <Input
                id="sa-trial-days"
                type="number"
                min={0}
                max={365}
                disabled={trialDraft.trial_expiry_mode === 'none'}
                value={trialDraft.default_trial_days}
                onChange={(e) => {
                  const n = Math.max(
                    0,
                    Math.min(365, Number(e.target.value) || 0)
                  );
                  setTrialDraft((prev) => ({
                    ...prev,
                    default_trial_days: Math.floor(n),
                  }));
                }}
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {TRIAL_DAY_PRESETS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    disabled={trialDraft.trial_expiry_mode === 'none'}
                    onClick={() =>
                      setTrialDraft((prev) => ({
                        ...prev,
                        trial_expiry_mode: days === 0 ? 'none' : 'days',
                        default_trial_days: days,
                      }))
                    }
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      trialDraft.default_trial_days === days
                        ? 'border-primary bg-primary/10 text-primary dark:bg-primary/20 dark:text-blue-300'
                        : 'border-border text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    {days === 0 ? t('noTrialShort') : `${days}d`}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{t('defaultTrialTierLabel')}</Label>
              <Select
                value={trialDraft.default_trial_plan_tier}
                onValueChange={(v) =>
                  setTrialDraft((prev) => ({
                    ...prev,
                    default_trial_plan_tier:
                      (v as BillingTrialConfigState['default_trial_plan_tier']) ||
                      'starter',
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="starter">
                    {plansDraft.find((p) => p.id === 'starter')?.name ||
                      'Starter'}
                  </SelectItem>
                  <SelectItem value="growth">
                    {plansDraft.find((p) => p.id === 'growth')?.name ||
                      'Growth'}
                  </SelectItem>
                  <SelectItem value="pro">
                    {plansDraft.find((p) => p.id === 'pro')?.name || 'Pro'}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="border-border bg-muted/40 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs">
            <Info className="text-primary mt-0.5 size-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="text-foreground font-medium">
                {trialDraft.trial_expiry_mode === 'none' ||
                trialDraft.default_trial_days <= 0
                  ? t('trialPreviewImmediate', {
                      tier:
                        selectedTrialPlan?.name ||
                        trialDraft.default_trial_plan_tier,
                    })
                  : t('trialPreviewDays', {
                      days: trialDraft.default_trial_days,
                      tier:
                        selectedTrialPlan?.name ||
                        trialDraft.default_trial_plan_tier,
                      seats: selectedTrialPlan?.seat_limit ?? 3,
                    })}
              </p>
              <p className="text-muted-foreground">
                {t('trialNoBackfillHint')}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Plan Tiers Editor */}
      <div className="grid gap-6 lg:grid-cols-3">
        {plansDraft.map((plan) => {
          const isSavingThis = savingTier === plan.id || savingTier === 'all';
          const envFallback = config?.envStripeFallback?.[plan.id] ?? null;

          return (
            <Card
              key={plan.id}
              className={
                plan.is_popular ? 'border-primary ring-primary/20 ring-1' : ''
              }
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CreditCard className="text-primary size-4" />
                    <CardTitle className="text-base">{plan.name}</CardTitle>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {plan.id}
                    </Badge>
                  </div>
                  <span className="text-foreground text-sm font-semibold tabular-nums">
                    {formatPlanPrice(plan.monthly_price, plan.currency)}/mo
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs">
                    <Switch
                      checked={plan.is_popular}
                      onCheckedChange={(checked) =>
                        updatePlanField(plan.id, (p) => ({
                          ...p,
                          is_popular: checked,
                        }))
                      }
                    />
                    <span className="flex items-center gap-1">
                      <Sparkles className="text-primary size-3" />
                      {t('planPopularFlag')}
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs">
                    <Switch
                      checked={plan.is_visible}
                      onCheckedChange={(checked) =>
                        updatePlanField(plan.id, (p) => ({
                          ...p,
                          is_visible: checked,
                        }))
                      }
                    />
                    <span>{t('planVisibleFlag')}</span>
                  </label>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor={`${plan.id}-name`} className="text-xs">
                      {t('planNameLabel')}
                    </Label>
                    <Input
                      id={`${plan.id}-name`}
                      value={plan.name}
                      onChange={(e) =>
                        updatePlanField(plan.id, (p) => ({
                          ...p,
                          name: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${plan.id}-currency`} className="text-xs">
                      {t('planCurrencyLabel')}
                    </Label>
                    <div className="flex gap-1.5">
                      <Input
                        id={`${plan.id}-currency`}
                        value={plan.currency}
                        maxLength={6}
                        onChange={(e) =>
                          updatePlanField(plan.id, (p) => ({
                            ...p,
                            currency: e.target.value.toUpperCase(),
                          }))
                        }
                        className="font-mono uppercase"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {CURRENCY_PRESETS.map((cur) => (
                        <button
                          key={cur}
                          type="button"
                          onClick={() =>
                            updatePlanField(plan.id, (p) => ({
                              ...p,
                              currency: cur,
                            }))
                          }
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                            plan.currency === cur
                              ? 'border-primary bg-primary/10 text-primary dark:bg-primary/20 dark:text-blue-300'
                              : 'border-border text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          {cur}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor={`${plan.id}-description`} className="text-xs">
                    {t('planDescriptionLabel')}
                  </Label>
                  <Input
                    id={`${plan.id}-description`}
                    value={plan.description}
                    onChange={(e) =>
                      updatePlanField(plan.id, (p) => ({
                        ...p,
                        description: e.target.value,
                      }))
                    }
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label
                      htmlFor={`${plan.id}-monthly-price`}
                      className="text-xs"
                    >
                      {t('planMonthlyPriceLabel')}
                    </Label>
                    <Input
                      id={`${plan.id}-monthly-price`}
                      type="number"
                      min={0}
                      step="0.01"
                      value={plan.monthly_price}
                      onChange={(e) =>
                        updatePlanField(plan.id, (p) => ({
                          ...p,
                          monthly_price: Math.max(
                            0,
                            Number(e.target.value) || 0
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor={`${plan.id}-seat-limit`}
                      className="text-xs"
                    >
                      {t('planSeatLimitLabel')}
                    </Label>
                    <Input
                      id={`${plan.id}-seat-limit`}
                      type="number"
                      min={1}
                      max={10000}
                      value={plan.seat_limit}
                      onChange={(e) =>
                        updatePlanField(plan.id, (p) => ({
                          ...p,
                          seat_limit: Math.max(
                            1,
                            Math.floor(Number(e.target.value) || 1)
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${plan.id}-ai-tokens`} className="text-xs">
                      {t('planAiTokensLabel')}
                    </Label>
                    <Input
                      id={`${plan.id}-ai-tokens`}
                      type="number"
                      min={0}
                      step={1000}
                      value={plan.monthly_ai_tokens}
                      onChange={(e) =>
                        updatePlanField(plan.id, (p) => ({
                          ...p,
                          monthly_ai_tokens: Math.max(
                            0,
                            Math.floor(Number(e.target.value) || 0)
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor={`${plan.id}-broadcast-cap`}
                      className="text-xs"
                    >
                      {t('planBroadcastCapLabel')}
                    </Label>
                    <Input
                      id={`${plan.id}-broadcast-cap`}
                      type="number"
                      min={0}
                      value={plan.max_broadcast_recipients}
                      onChange={(e) =>
                        updatePlanField(plan.id, (p) => ({
                          ...p,
                          max_broadcast_recipients: Math.max(
                            0,
                            Math.floor(Number(e.target.value) || 0)
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor={`${plan.id}-social-cap`}
                      className="text-xs"
                    >
                      {t('planSocialCapLabel')}
                    </Label>
                    <Input
                      id={`${plan.id}-social-cap`}
                      type="number"
                      min={0}
                      value={plan.max_social_accounts}
                      onChange={(e) =>
                        updatePlanField(plan.id, (p) => ({
                          ...p,
                          max_social_accounts: Math.max(
                            0,
                            Math.floor(Number(e.target.value) || 0)
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor={`${plan.id}-sort-order`}
                      className="text-xs"
                    >
                      {t('planSortOrderLabel')}
                    </Label>
                    <Input
                      id={`${plan.id}-sort-order`}
                      type="number"
                      min={0}
                      max={100}
                      value={plan.sort_order}
                      onChange={(e) =>
                        updatePlanField(plan.id, (p) => ({
                          ...p,
                          sort_order: Math.max(
                            0,
                            Math.floor(Number(e.target.value) || 0)
                          ),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label
                    htmlFor={`${plan.id}-stripe-price-id`}
                    className="text-xs"
                  >
                    {t('planStripePriceIdLabel')}
                  </Label>
                  <Input
                    id={`${plan.id}-stripe-price-id`}
                    value={plan.stripe_price_id ?? ''}
                    placeholder={
                      envFallback
                        ? t('planStripeEnvFallback', { id: envFallback })
                        : 'price_...'
                    }
                    onChange={(e) =>
                      updatePlanField(plan.id, (p) => ({
                        ...p,
                        stripe_price_id: e.target.value || null,
                      }))
                    }
                    className="font-mono text-xs"
                  />
                </div>

                <div className="border-border space-y-2 border-t pt-3">
                  <p className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                    {t('planFeaturesTitle')}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {FEATURE_KEYS.map(({ key, labelKey }) => (
                      <label
                        key={key}
                        className="border-border flex cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                      >
                        <span className="leading-tight">{t(labelKey)}</span>
                        <Switch
                          checked={plan.features[key]}
                          onCheckedChange={(checked) =>
                            updatePlanField(plan.id, (p) => ({
                              ...p,
                              features: {
                                ...p.features,
                                [key]: checked,
                              },
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-muted-foreground text-[11px]">
                    {plan.updated_at
                      ? formatDateTime(plan.updated_at, 'medium')
                      : ''}
                  </span>
                  <Button
                    size="sm"
                    onClick={() => onSavePlan(plan)}
                    disabled={isSavingThis || savingTier !== null}
                  >
                    {isSavingThis ? (
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                    ) : (
                      <Save className="mr-1.5 size-3.5" />
                    )}
                    {t('savePlanTierBtn')}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {onSavePlatformConfig && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="text-primary size-4" />
              {t('stripeCredentialsTitle')}
            </CardTitle>
            <CardDescription>{t('stripeCredentialsDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs">{t('stripeSecretKeyLabel')}</Label>
                  <Badge
                    variant={
                      platformConfig?.secrets.stripe_secret_key?.source === 'db'
                        ? 'default'
                        : platformConfig?.secrets.stripe_secret_key?.configured
                          ? 'secondary'
                          : 'outline'
                    }
                    className="font-mono text-[10px]"
                  >
                    {platformConfig?.secrets.stripe_secret_key?.source === 'db'
                      ? `${t('secretSourceDb')} · ${platformConfig.secrets.stripe_secret_key.masked ?? ''}`
                      : platformConfig?.secrets.stripe_secret_key?.source ===
                          'env'
                        ? `${t('secretSourceEnv')} · ${platformConfig.secrets.stripe_secret_key.masked ?? ''}`
                        : t('secretSourceNone')}
                  </Badge>
                </div>
                <div className="flex gap-2">
                  <Input
                    type="password"
                    value={stripeSecretKey}
                    onChange={(e) => setStripeSecretKey(e.target.value)}
                    placeholder={
                      platformConfig?.secrets.stripe_secret_key?.configured
                        ? t('storedLeaveBlank')
                        : t('enterSecretPlaceholder')
                    }
                    className="font-mono text-xs"
                  />
                  {platformConfig?.secrets.stripe_secret_key?.source ===
                    'db' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      title={t('clearDbOverride')}
                      disabled={savingPlatformConfig}
                      onClick={() =>
                        void onSavePlatformConfig({
                          clear_secrets: ['stripe_secret_key'],
                        })
                      }
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs">
                    {t('stripeWebhookSecretLabel')}
                  </Label>
                  <Badge
                    variant={
                      platformConfig?.secrets.stripe_webhook_secret?.source ===
                      'db'
                        ? 'default'
                        : platformConfig?.secrets.stripe_webhook_secret
                              ?.configured
                          ? 'secondary'
                          : 'outline'
                    }
                    className="font-mono text-[10px]"
                  >
                    {platformConfig?.secrets.stripe_webhook_secret?.source ===
                    'db'
                      ? `${t('secretSourceDb')} · ${platformConfig.secrets.stripe_webhook_secret.masked ?? ''}`
                      : platformConfig?.secrets.stripe_webhook_secret
                            ?.source === 'env'
                        ? `${t('secretSourceEnv')} · ${platformConfig.secrets.stripe_webhook_secret.masked ?? ''}`
                        : t('secretSourceNone')}
                  </Badge>
                </div>
                <div className="flex gap-2">
                  <Input
                    type="password"
                    value={stripeWebhookSecret}
                    onChange={(e) => setStripeWebhookSecret(e.target.value)}
                    placeholder={
                      platformConfig?.secrets.stripe_webhook_secret?.configured
                        ? t('storedLeaveBlank')
                        : t('enterSecretPlaceholder')
                    }
                    className="font-mono text-xs"
                  />
                  {platformConfig?.secrets.stripe_webhook_secret?.source ===
                    'db' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      title={t('clearDbOverride')}
                      disabled={savingPlatformConfig}
                      onClick={() =>
                        void onSavePlatformConfig({
                          clear_secrets: ['stripe_webhook_secret'],
                        })
                      }
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('stripePaymentMethodsLabel')}
                </Label>
                <Input
                  value={paymentMethodTypes}
                  onChange={(e) => setPaymentMethodTypes(e.target.value)}
                  placeholder={
                    platformConfig?.effective.stripe_payment_method_types ||
                    'card (blank = Stripe Dynamic)'
                  }
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                disabled={savingPlatformConfig}
                onClick={async () => {
                  const secrets: Record<string, string> = {};
                  if (stripeSecretKey.trim()) {
                    secrets.stripe_secret_key = stripeSecretKey.trim();
                  }
                  if (stripeWebhookSecret.trim()) {
                    secrets.stripe_webhook_secret = stripeWebhookSecret.trim();
                  }
                  const ok = await onSavePlatformConfig({
                    stripe_payment_method_types: paymentMethodTypes || null,
                    ...(Object.keys(secrets).length > 0 ? { secrets } : {}),
                  });
                  if (ok) {
                    setStripeSecretKey('');
                    setStripeWebhookSecret('');
                  }
                }}
              >
                {savingPlatformConfig ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <Save className="mr-1.5 size-4" />
                )}
                {t('saveStripeCredentialsBtn')}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
