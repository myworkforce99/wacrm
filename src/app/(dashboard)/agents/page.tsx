'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Sparkles, Settings2, BookOpen } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { PageBanner } from '@/components/visuals';
import { Skeleton } from '@/components/dashboard/skeleton';
import { AiPlayground } from '@/components/agents/ai-playground';
import { AiConfig } from '@/components/settings/ai-config';
import { AiKnowledgeCard } from '@/components/settings/ai-knowledge';
import { useAuth } from '@/hooks/use-auth';
import { canEditSettings } from '@/lib/auth/roles';

type Tab = 'playground' | 'knowledge' | 'setup';

export default function AgentsPage() {
  const t = useTranslations('Agents');
  const { accountId, accountRole } = useAuth();
  const canEdit = accountRole ? canEditSettings(accountRole) : false;
  const [tab, setTab] = useState<Tab>('playground');
  const [hasEmbeddingsKey, setHasEmbeddingsKey] = useState(false);
  const [decided, setDecided] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch('/api/ai/config');
          const data = await res.json().catch(() => ({}));
          if (!cancelled) {
            setHasEmbeddingsKey(Boolean(data?.has_embeddings_key));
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
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageBanner
        variant="agents-hub"
        title={
          <h1 className="text-foreground text-2xl font-bold tracking-tight">
            {t('title')}
          </h1>
        }
        description={t('description')}
      />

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
          <TabsList className="grid h-auto w-full grid-cols-3 gap-0.5 sm:inline-flex sm:w-auto sm:gap-1">
            <TabsTrigger
              value="playground"
              className="px-1.5 py-2 text-xs sm:px-3 sm:text-sm"
            >
              <Sparkles className="mr-1.5 hidden h-4 w-4 shrink-0 sm:inline-block" />
              <span className="truncate">{t('tabPlayground')}</span>
            </TabsTrigger>
            <TabsTrigger
              value="knowledge"
              className="px-1.5 py-2 text-xs sm:px-3 sm:text-sm"
            >
              <BookOpen className="mr-1.5 hidden h-4 w-4 shrink-0 sm:inline-block" />
              <span className="truncate">{t('tabKnowledge')}</span>
            </TabsTrigger>
            <TabsTrigger
              value="setup"
              className="px-1.5 py-2 text-xs sm:px-3 sm:text-sm"
            >
              <Settings2 className="mr-1.5 hidden h-4 w-4 shrink-0 sm:inline-block" />
              <span className="truncate">{t('tabSetup')}</span>
            </TabsTrigger>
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
        </Tabs>
      )}
    </div>
  );
}
