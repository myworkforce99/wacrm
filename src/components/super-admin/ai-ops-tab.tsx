'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { FlaskConical, KeyRound, Loader2, Save, Trash2 } from 'lucide-react';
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
import { BarChart } from '@/components/tremor/bar-chart';
import { EmptyIllustration } from '@/components/visuals';
import type {
  AiUsageResponse,
  PlatformConfigView,
  PlatformSecretKeyName,
} from './types';

export const DEFAULT_PROVIDER_SENTINEL = '__env__';

interface AiOpsTabProps {
  aiUsage: AiUsageResponse | null;
  aiLoading: boolean;
  aiProviderOverride: string;
  onAiProviderOverrideChange: (val: string) => void;
  aiModelOverride: string;
  onAiModelOverrideChange: (val: string) => void;
  savingAiSettings: boolean;
  onSaveAiSettings: () => void;
  platformConfig?: PlatformConfigView | null;
  savingPlatformConfig?: boolean;
  onSavePlatformConfig?: (payload: Record<string, unknown>) => Promise<boolean>;
  onTestAiProvider?: (
    provider: 'gemini' | 'openai' | 'anthropic'
  ) => Promise<void>;
  testingAiProvider?: string | null;
}

export function AiOpsTab({
  aiUsage,
  aiLoading,
  aiProviderOverride,
  onAiProviderOverrideChange,
  aiModelOverride,
  onAiModelOverrideChange,
  savingAiSettings,
  onSaveAiSettings,
  platformConfig,
  savingPlatformConfig = false,
  onSavePlatformConfig,
  onTestAiProvider,
  testingAiProvider = null,
}: AiOpsTabProps) {
  const t = useTranslations('SuperAdmin');

  const [geminiKey, setGeminiKey] = useState('');
  const [openaiKey, setOpenaiKey] = useState('');
  const [anthropicKey, setAnthropicKey] = useState('');
  const [embeddingsKey, setEmbeddingsKey] = useState('');
  const [timeoutMs, setTimeoutMs] = useState(() =>
    platformConfig?.ai_request_timeout_ms != null
      ? String(platformConfig.ai_request_timeout_ms)
      : ''
  );
  const [contextLimit, setContextLimit] = useState(() =>
    platformConfig?.ai_context_message_limit != null
      ? String(platformConfig.ai_context_message_limit)
      : ''
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    () => platformConfig?.updated_at ?? null
  );
  const [hydratedCfg, setHydratedCfg] = useState(() => Boolean(platformConfig));

  if (
    platformConfig &&
    (!hydratedCfg || platformConfig.updated_at !== lastSyncedAt)
  ) {
    setHydratedCfg(true);
    setLastSyncedAt(platformConfig.updated_at);
    setTimeoutMs(
      platformConfig.ai_request_timeout_ms != null
        ? String(platformConfig.ai_request_timeout_ms)
        : ''
    );
    setContextLimit(
      platformConfig.ai_context_message_limit != null
        ? String(platformConfig.ai_context_message_limit)
        : ''
    );
  }

  if (aiLoading || !aiUsage) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  const byModelChart = aiUsage.by_model.map((m) => ({
    label: `${m.provider}/${m.model}`,
    tokens: m.total_tokens,
    calls: m.calls,
  }));

  const byModeChart = aiUsage.by_mode.map((m) => ({
    mode: m.mode,
    tokens: m.total_tokens,
    calls: m.calls,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-foreground text-base font-semibold">
          {t('tabAiOps')}
        </h2>
        <p className="text-muted-foreground text-xs">{t('aiDesc')}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t('aiTotalTokens30d')}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {aiUsage.totals.total_tokens.toLocaleString()}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t('aiTotalCalls30d')}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {aiUsage.totals.calls.toLocaleString()}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t('aiEffectiveModel')}</CardDescription>
            <CardTitle className="truncate text-base">
              {aiUsage.effective_ai
                ? `${aiUsage.effective_ai.provider} / ${aiUsage.effective_ai.model}`
                : t('aiNoKeySet')}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* by_model & by_mode Breakdown Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('aiByModelTitle')}</CardTitle>
            <CardDescription className="text-xs">
              {t('aiByModelDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {aiUsage.by_model.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <EmptyIllustration
                  variant="super-admin-empty"
                  className="mb-2 h-16 md:h-20"
                />
                <p className="text-muted-foreground text-sm">
                  {t('noAiUsage')}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <BarChart
                  className="h-52"
                  data={byModelChart}
                  index="label"
                  categories={['tokens']}
                  colors={['blue']}
                  valueFormatter={(v) => v.toLocaleString()}
                  yAxisWidth={56}
                />
                <div className="divide-border divide-y text-xs">
                  {aiUsage.by_model.map((m) => (
                    <div
                      key={`${m.provider}:${m.model}`}
                      className="flex items-center justify-between py-1.5"
                    >
                      <span className="font-mono font-medium">
                        {m.provider} / {m.model}
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        {t('aiCallsTokens', {
                          calls: m.calls.toLocaleString(),
                          tokens: m.total_tokens.toLocaleString(),
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('aiByModeTitle')}</CardTitle>
            <CardDescription className="text-xs">
              {t('aiByModeDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {aiUsage.by_mode.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <EmptyIllustration
                  variant="super-admin-empty"
                  className="mb-2 h-16 md:h-20"
                />
                <p className="text-muted-foreground text-sm">
                  {t('noAiUsage')}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <BarChart
                  className="h-52"
                  data={byModeChart}
                  index="mode"
                  categories={['tokens']}
                  colors={['emerald']}
                  valueFormatter={(v) => v.toLocaleString()}
                  yAxisWidth={56}
                />
                <div className="divide-border divide-y text-xs">
                  {aiUsage.by_mode.map((m) => (
                    <div
                      key={m.mode}
                      className="flex items-center justify-between py-1.5"
                    >
                      <span className="font-mono font-medium">{m.mode}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {t('aiCallsTokens', {
                          calls: m.calls.toLocaleString(),
                          tokens: m.total_tokens.toLocaleString(),
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t('aiPlatformSettingsTitle')}
          </CardTitle>
          <CardDescription>{t('aiPlatformSettingsDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge
              variant={aiUsage.env_status.hasGeminiKey ? 'default' : 'outline'}
            >
              GEMINI_API_KEY:{' '}
              {aiUsage.env_status.hasGeminiKey ? 'OK' : 'missing'}
            </Badge>
            <Badge
              variant={aiUsage.env_status.hasOpenAiKey ? 'default' : 'outline'}
            >
              OPENAI_API_KEY:{' '}
              {aiUsage.env_status.hasOpenAiKey ? 'OK' : 'missing'}
            </Badge>
            <Badge
              variant={
                aiUsage.env_status.hasAnthropicKey ? 'default' : 'outline'
              }
            >
              ANTHROPIC_API_KEY:{' '}
              {aiUsage.env_status.hasAnthropicKey ? 'OK' : 'missing'}
            </Badge>
            <Badge
              variant={
                aiUsage.env_status.hasEmbeddingsKey ? 'default' : 'outline'
              }
            >
              EMBEDDINGS:{' '}
              {aiUsage.env_status.hasEmbeddingsKey ? 'OK' : 'lexical'}
            </Badge>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t('aiProviderOverride')}</Label>
              <Select
                value={aiProviderOverride}
                onValueChange={(v) =>
                  onAiProviderOverrideChange(v || DEFAULT_PROVIDER_SENTINEL)
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT_PROVIDER_SENTINEL}>
                    {t('useEnvDefault')}
                  </SelectItem>
                  <SelectItem value="gemini">Google Gemini</SelectItem>
                  <SelectItem value="openai">OpenAI</SelectItem>
                  <SelectItem value="anthropic">Anthropic (Claude)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>{t('aiModelOverride')}</Label>
              <Input
                value={aiModelOverride}
                onChange={(e) => onAiModelOverrideChange(e.target.value)}
                placeholder="e.g. gemini-2.5-flash"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={onSaveAiSettings} disabled={savingAiSettings}>
              {savingAiSettings && (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              )}
              {t('savePlatformAi')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {onSavePlatformConfig && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="text-primary size-4" />
              {t('aiKeysTunablesTitle')}
            </CardTitle>
            <CardDescription>{t('aiKeysTunablesDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  {
                    key: 'gemini_api_key' as PlatformSecretKeyName,
                    label: 'Gemini API Key',
                    value: geminiKey,
                    setter: setGeminiKey,
                    provider: 'gemini' as const,
                  },
                  {
                    key: 'openai_api_key' as PlatformSecretKeyName,
                    label: 'OpenAI API Key',
                    value: openaiKey,
                    setter: setOpenaiKey,
                    provider: 'openai' as const,
                  },
                  {
                    key: 'anthropic_api_key' as PlatformSecretKeyName,
                    label: 'Anthropic API Key',
                    value: anthropicKey,
                    setter: setAnthropicKey,
                    provider: 'anthropic' as const,
                  },
                  {
                    key: 'openai_embeddings_api_key' as PlatformSecretKeyName,
                    label: 'OpenAI Embeddings Key (Optional)',
                    value: embeddingsKey,
                    setter: setEmbeddingsKey,
                    provider: null,
                  },
                ] as const
              ).map((item) => {
                const status = platformConfig?.secrets[item.key];
                return (
                  <div key={item.key} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">{item.label}</Label>
                      <Badge
                        variant={
                          status?.source === 'db'
                            ? 'default'
                            : status?.configured
                              ? 'secondary'
                              : 'outline'
                        }
                        className="font-mono text-[10px]"
                      >
                        {status?.source === 'db'
                          ? `${t('secretSourceDb')} · ${status.masked ?? ''}`
                          : status?.source === 'env'
                            ? `${t('secretSourceEnv')} · ${status.masked ?? ''}`
                            : t('secretSourceNone')}
                      </Badge>
                    </div>
                    <div className="flex gap-2">
                      <Input
                        type="password"
                        value={item.value}
                        onChange={(e) => item.setter(e.target.value)}
                        placeholder={
                          status?.configured
                            ? t('storedLeaveBlank')
                            : t('enterSecretPlaceholder')
                        }
                        className="font-mono text-xs"
                      />
                      {item.provider &&
                        onTestAiProvider &&
                        status?.configured && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={testingAiProvider === item.provider}
                            onClick={() => void onTestAiProvider(item.provider)}
                          >
                            {testingAiProvider === item.provider ? (
                              <Loader2 className="mr-1 size-3.5 animate-spin" />
                            ) : (
                              <FlaskConical className="mr-1 size-3.5" />
                            )}
                            {t('testAiKeyBtn')}
                          </Button>
                        )}
                      {status?.source === 'db' && (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          title={t('clearDbOverride')}
                          disabled={savingPlatformConfig}
                          onClick={() =>
                            void onSavePlatformConfig({
                              clear_secrets: [item.key],
                            })
                          }
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">{t('aiTimeoutMsLabel')}</Label>
                <Input
                  type="number"
                  min={1000}
                  max={120000}
                  value={timeoutMs}
                  onChange={(e) => setTimeoutMs(e.target.value)}
                  placeholder={String(
                    platformConfig?.effective.ai_request_timeout_ms ?? 30000
                  )}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('aiContextLimitLabel')}</Label>
                <Input
                  type="number"
                  min={1}
                  max={200}
                  value={contextLimit}
                  onChange={(e) => setContextLimit(e.target.value)}
                  placeholder={String(
                    platformConfig?.effective.ai_context_message_limit ?? 20
                  )}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                disabled={savingPlatformConfig}
                onClick={async () => {
                  const secrets: Record<string, string> = {};
                  if (geminiKey.trim())
                    secrets.gemini_api_key = geminiKey.trim();
                  if (openaiKey.trim())
                    secrets.openai_api_key = openaiKey.trim();
                  if (anthropicKey.trim()) {
                    secrets.anthropic_api_key = anthropicKey.trim();
                  }
                  if (embeddingsKey.trim()) {
                    secrets.openai_embeddings_api_key = embeddingsKey.trim();
                  }
                  const parsedTimeout = timeoutMs.trim()
                    ? Number(timeoutMs)
                    : null;
                  const parsedContext = contextLimit.trim()
                    ? Number(contextLimit)
                    : null;
                  const ok = await onSavePlatformConfig({
                    ai_request_timeout_ms:
                      parsedTimeout && Number.isFinite(parsedTimeout)
                        ? parsedTimeout
                        : null,
                    ai_context_message_limit:
                      parsedContext && Number.isFinite(parsedContext)
                        ? parsedContext
                        : null,
                    ...(Object.keys(secrets).length > 0 ? { secrets } : {}),
                  });
                  if (ok) {
                    setGeminiKey('');
                    setOpenaiKey('');
                    setAnthropicKey('');
                    setEmbeddingsKey('');
                  }
                }}
              >
                {savingPlatformConfig ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <Save className="mr-1.5 size-4" />
                )}
                {t('saveAiKeysBtn')}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('aiUsageByTenant')}</CardTitle>
        </CardHeader>
        <CardContent>
          {aiUsage.by_tenant.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t('noAiUsage')}</p>
          ) : (
            <div className="divide-border divide-y">
              {aiUsage.by_tenant.map((row) => {
                const cap = row.ai_monthly_token_limit;
                const quotaTokens = row.monthly_tokens ?? row.total_tokens;
                const pct =
                  cap != null && cap > 0
                    ? Math.round((quotaTokens / cap) * 100)
                    : null;
                const nearCap = pct != null && pct >= 80;
                return (
                  <div
                    key={row.account_id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{row.account_name}</span>
                      <Badge variant="outline" className="capitalize">
                        {row.plan_tier}
                      </Badge>
                      {nearCap && (
                        <Badge
                          variant={pct >= 100 ? 'destructive' : 'secondary'}
                          className="text-[10px]"
                        >
                          {t('aiCapAlert', { pct })}
                        </Badge>
                      )}
                    </div>
                    <div className="text-muted-foreground text-xs tabular-nums">
                      {row.calls.toLocaleString()} calls ·{' '}
                      {row.total_tokens.toLocaleString()} tokens
                      {cap != null
                        ? ` · ${quotaTokens.toLocaleString()} / ${cap.toLocaleString()} mo`
                        : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
