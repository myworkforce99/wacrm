'use client';

import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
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
import type { AiUsageResponse } from './types';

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
}: AiOpsTabProps) {
  const t = useTranslations('SuperAdmin');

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
              <p className="text-muted-foreground py-8 text-center text-sm">
                {t('noAiUsage')}
              </p>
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
                        {m.calls.toLocaleString()} calls ·{' '}
                        {m.total_tokens.toLocaleString()} tokens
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
              <p className="text-muted-foreground py-8 text-center text-sm">
                {t('noAiUsage')}
              </p>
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
                        {m.calls.toLocaleString()} calls ·{' '}
                        {m.total_tokens.toLocaleString()} tokens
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
