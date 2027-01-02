'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { PageBanner } from '@/components/visuals';
import { Skeleton } from '@/components/dashboard/skeleton';
import { AiPlayground } from '@/components/agents/ai-playground';
import { AiUsageCard } from '@/components/agents/ai-usage';
import { AiConfig } from '@/components/settings/ai-config';
import { AiKnowledgeCard } from '@/components/settings/ai-knowledge';
import { useAuth } from '@/hooks/use-auth';
import { canEditSettings } from '@/lib/auth/roles';

type Tab = 'playground' | 'knowledge' | 'setup' | 'usage';

export default function AgentsPage() {
  const t = useTranslations('Agents');
  const { accountId, accountRole } = useAuth();
  const canEdit = accountRole ? canEditSettings(accountRole) : false;
  const [tab, setTab] = useState<Tab>('playground');
  const [hasEmbeddingsKey, setHasEmbeddingsKey] = useState(false);
  const [autoReplyConflict, setAutoReplyConflict] = useState(false);
  const [decided, setDecided] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const supabase = createClient();
          const [res, autoRes] = await Promise.all([
            fetch('/api/ai/config'),
            supabase
              .from('automations')
              .select('id', { count: 'exact', head: true })
              .eq('is_active', true)
              .in('trigger_type', ['new_message_received', 'keyword_match']),
          ]);
          const data = await res.json().catch(() => ({}));
          if (!cancelled) {
            setHasEmbeddingsKey(Boolean(data?.has_embeddings_key));
            setAutoReplyConflict(
              Boolean(
                data?.configured &&
                data?.is_active &&
                data?.auto_reply_enabled &&
                (autoRes.count ?? 0) > 0
              )
            );
            setTab(data?.configured || !canEdit ? 'playground' : 'setup');
          }
        } catch {
          if (!cancelled) setTab(canEdit ? 'setup' : 'playground');
        } finally {
          if (!cancelled) setDecided(true);
        }
      })();
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [canEdit]);

  return (
    <div className="flex w-full flex-col gap-6">
      <PageBanner variant="agents-hub" description={t('description')} />

      <div className="border-border bg-muted/40 text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border px-3.5 py-2.5 text-xs">
        <span className="text-foreground font-semibold">{t('guideLabel')}</span>
        <span>{t('guideText')}</span>
        <Link
          href="/automations"
          className="text-primary font-medium hover:underline"
        >
          {t('guideAutomationsLink')}
        </Link>
        <span>•</span>
        <Link
          href="/flows"
          className="text-primary font-medium hover:underline"
        >
          {t('guideFlowsLink')}
        </Link>
      </div>

      {autoReplyConflict && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="flex-1">
            <span>{t('automationConflictNotice')} </span>
            <Link href="/automations" className="font-semibold underline">
              {t('reviewAutomationsLink')}
            </Link>
          </div>
        </div>
      )}

      {!decided ? (
        <div className="space-y-4">
          <Skeleton className="h-10 w-72 rounded-lg" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as Tab)}
          className="mt-2"
        >
          <TabsList
            className={`grid h-auto w-full ${canEdit ? 'grid-cols-4' : 'grid-cols-3'} gap-0.5 sm:inline-flex sm:w-auto sm:gap-1`}
          >
            <TabsTrigger
              value="playground"
              className="min-h-11 px-1.5 py-2 text-xs sm:min-h-0 sm:px-3 sm:text-sm"
            >
              <Sparkles className="mr-1.5 hidden h-4 w-4 shrink-0 sm:inline-block" />
              <span className="truncate">{t('tabPlayground')}</span>
            </TabsTrigger>
            <TabsTrigger
              value="knowledge"
              className="min-h-11 px-1.5 py-2 text-xs sm:min-h-0 sm:px-3 sm:text-sm"
            >
              <BookOpen className="mr-1.5 hidden h-4 w-4 shrink-0 sm:inline-block" />
              <span className="truncate">{t('tabKnowledge')}</span>
            </TabsTrigger>
            <TabsTrigger
              value="setup"
              className="min-h-11 px-1.5 py-2 text-xs sm:min-h-0 sm:px-3 sm:text-sm"
            >
              <Settings2 className="mr-1.5 hidden h-4 w-4 shrink-0 sm:inline-block" />
              <span className="truncate">{t('tabSetup')}</span>
            </TabsTrigger>
            {canEdit && (
              <TabsTrigger
                value="usage"
                className="min-h-11 px-1.5 py-2 text-xs sm:min-h-0 sm:px-3 sm:text-sm"
              >
                <BarChart3 className="mr-1.5 hidden h-4 w-4 shrink-0 sm:inline-block" />
                <span className="truncate">{t('tabUsage')}</span>
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="playground" className="mt-4">
            <AiPlayground
              onGoToSetup={canEdit ? () => setTab('setup') : undefined}
              onGoToKnowledge={() => setTab('knowledge')}
            />
          </TabsContent>

          <TabsContent value="knowledge" className="mt-4">
            <AiKnowledgeCard
              accountId={accountId}
              canEdit={canEdit}
              hasEmbeddingsKey={hasEmbeddingsKey}
            />
          </TabsContent>

          <TabsContent value="setup" className="mt-4">
            <AiConfig showKnowledgeCard={false} />
          </TabsContent>

          {canEdit && (
            <TabsContent value="usage" className="mt-4">
              <AiUsageCard />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}
