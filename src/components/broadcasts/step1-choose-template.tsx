'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { MessageTemplate } from '@/types';
import { Button } from '@/components/ui/button';
import {
  Loader2,
  ArrowRight,
  RefreshCw,
  Search,
  UploadCloud,
} from 'lucide-react';
import { EmptyIllustration } from '@/components/visuals';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { extractVariableIndices } from '@/lib/whatsapp/template-validators';
import { useTranslations } from 'next-intl';

interface SelectableTemplate extends MessageTemplate {
  _needsMetaApproval?: boolean;
  _isGlobal?: boolean;
}

const categoryColors: Record<string, string> = {
  Marketing:
    'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20',
  Utility: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20',
  Authentication:
    'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
};

interface Step1Props {
  selectedTemplate: MessageTemplate | null;
  onSelect: (template: MessageTemplate) => void;
  onNext: () => void;
  onBack: () => void;
}

export function Step1ChooseTemplate({
  selectedTemplate,
  onSelect,
  onNext,
  onBack,
}: Step1Props) {
  const t = useTranslations('Broadcasts.wizard');
  const [templates, setTemplates] = useState<SelectableTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterTag, setFilterTag] = useState<'all' | 'real-estate'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  async function fetchTemplates() {
    try {
      const supabase = createClient();
      const { data, error: fetchError } = await supabase
        .from('message_templates')
        .select('*')
        .eq('status', 'APPROVED')
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;

      const { data: globalData, error: globalError } = await supabase
        .from('broadcast_templates')
        .select('*')
        .order('created_at', { ascending: false });

      if (globalError) throw globalError;

      const normalizeCategory = (
        cat: string | null | undefined
      ): 'Marketing' | 'Utility' | 'Authentication' => {
        const upper = (cat || '').toUpperCase();
        if (upper === 'UTILITY') return 'Utility';
        if (upper === 'AUTHENTICATION') return 'Authentication';
        return 'Marketing';
      };

      const approvedLocal = (data ?? []) as SelectableTemplate[];
      const approvedKeys = new Set(
        approvedLocal.map(
          (m) =>
            `${m.name.trim().toLowerCase()}::${(m.language ?? 'en_US').trim().toLowerCase()}`
        )
      );

      // Show catalog starters not yet approved on this WABA with a clear
      // "Needs Meta Approval" flag + Submit button instead of faking APPROVED.
      const unapprovedGlobal: SelectableTemplate[] = (globalData ?? [])
        .filter((gt) => {
          const key = `${String(gt.name).trim().toLowerCase()}::${String(
            gt.language ?? 'en_US'
          )
            .trim()
            .toLowerCase()}`;
          return !approvedKeys.has(key);
        })
        .map((gt) => ({
          ...gt,
          status: 'DRAFT',
          category: normalizeCategory(gt.category),
          user_id: 'system',
          _needsMetaApproval: true,
          _isGlobal: true,
        }));

      setTemplates([...approvedLocal, ...unapprovedGlobal]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('chooseTemplate.errorLoad')
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSyncFromMeta() {
    setSyncing(true);
    try {
      const res = await fetch('/api/whatsapp/templates/sync', {
        method: 'POST',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json?.error || t('chooseTemplate.syncFailed'));
        return;
      }
      toast.success(t('chooseTemplate.synced'));
      await fetchTemplates();
    } catch {
      toast.error(t('chooseTemplate.syncFailed'));
    } finally {
      setSyncing(false);
    }
  }

  async function handleSubmitCatalogTemplate(tmpl: SelectableTemplate) {
    setSubmittingId(tmpl.id);
    try {
      const bodyIndices = extractVariableIndices(tmpl.body_text ?? '');
      const headerIndices =
        tmpl.header_type === 'text'
          ? extractVariableIndices(tmpl.header_content ?? '')
          : [];
      const storedSamples = tmpl.sample_values;
      const bodySamples =
        Array.isArray(storedSamples?.body) &&
        storedSamples.body.length === bodyIndices.length &&
        storedSamples.body.every((v) => String(v ?? '').trim().length > 0)
          ? storedSamples.body
          : null;
      if (bodyIndices.length > 0 && !bodySamples) {
        toast.error(
          'This template needs real sample values before submitting to Meta. Recreate it in Settings → Templates.'
        );
        return;
      }
      const payload = {
        name: tmpl.name,
        category: tmpl.category,
        language: tmpl.language ?? 'en_US',
        header_type: tmpl.header_type ?? undefined,
        header_content: tmpl.header_content ?? undefined,
        header_media_url: tmpl.header_media_url ?? undefined,
        body_text: tmpl.body_text,
        footer_text: tmpl.footer_text ?? undefined,
        buttons: tmpl.buttons ?? undefined,
        sample_values: {
          ...(bodySamples ? { body: bodySamples } : {}),
          ...(headerIndices.length > 0 && storedSamples?.header?.length
            ? { header: storedSamples.header }
            : {}),
        },
      };
      const res = await fetch('/api/whatsapp/templates/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json?.error || t('chooseTemplate.submitFailed'));
        return;
      }
      toast.success(t('chooseTemplate.submittedToMeta'));
      await fetchTemplates();
    } catch {
      toast.error(t('chooseTemplate.submitFailed'));
    } finally {
      setSubmittingId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="text-primary h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <p className="text-destructive text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-foreground text-lg font-semibold">
          {t('chooseTemplate.title')}
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">
          {t('chooseTemplate.subtitle')}
        </p>
      </div>

      <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative max-w-sm flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search templates..."
            className="border-border bg-muted/50 text-foreground pl-8"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={filterTag === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterTag('all')}
          >
            All Templates
          </Button>
          <Button
            variant={filterTag === 'real-estate' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterTag('real-estate')}
          >
            Real Estate
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleSyncFromMeta()}
            disabled={syncing}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`}
            />
            {t('chooseTemplate.syncFromMeta')}
          </Button>
        </div>
      </div>

      {templates.length === 0 ? (
        <div className="border-border bg-card/50 flex flex-col items-center justify-center rounded-xl border py-8 text-center">
          <EmptyIllustration
            variant="templates-empty"
            className="mb-2 h-20 md:h-24"
          />
          <p className="text-muted-foreground text-sm">
            {t('chooseTemplate.noTemplates')}
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            {t('chooseTemplate.createFirst')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {templates
            .filter((t: MessageTemplate) => {
              if (filterTag !== 'all') {
                const tags = (t as MessageTemplate & { tags?: string[] }).tags;
                if (!Array.isArray(tags) || !tags.includes(filterTag))
                  return false;
              }
              if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase();
                const nameMatch = t.name.toLowerCase().includes(q);
                const bodyMatch = t.body_text?.toLowerCase().includes(q);
                if (!nameMatch && !bodyMatch) return false;
              }
              return true;
            })
            .map((template) => {
              const isSelected = selectedTemplate?.id === template.id;
              const isBlocked = Boolean(template._needsMetaApproval);
              const catColor =
                categoryColors[template.category] ?? categoryColors.Utility;

              return (
                <div
                  key={template.id}
                  role={isBlocked ? undefined : 'button'}
                  tabIndex={isBlocked ? -1 : 0}
                  onClick={() => {
                    if (!isBlocked) onSelect(template);
                  }}
                  onKeyDown={(e) => {
                    if (!isBlocked && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onSelect(template);
                    }
                  }}
                  className={`flex flex-col gap-3 rounded-xl border p-4 text-left transition-all ${
                    isBlocked
                      ? 'bg-card/40 border-amber-500/30 opacity-85'
                      : isSelected
                        ? 'border-primary bg-primary/5 ring-primary/30 cursor-pointer ring-1'
                        : 'border-border bg-card/50 hover:border-border hover:bg-card cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-foreground text-sm font-medium break-all">
                      {template.name}
                    </h3>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${catColor}`}
                    >
                      {template.category}
                    </span>
                  </div>
                  <p className="text-muted-foreground line-clamp-3 text-xs">
                    {template.body_text}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-muted-foreground">
                      {template.language ?? 'en_US'}
                    </span>
                    {isBlocked && (
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-medium text-amber-500">
                          {t('chooseTemplate.needsMetaApproval')}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={submittingId === template.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSubmitCatalogTemplate(template);
                          }}
                          className="h-6 px-2 text-[10px]"
                        >
                          {submittingId === template.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <UploadCloud className="h-3 w-3" />
                          )}
                          {t('chooseTemplate.submitToMeta')}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      )}

      <div className="border-border flex items-center justify-between border-t pt-4">
        <Button
          variant="outline"
          onClick={onBack}
          className="border-border text-muted-foreground"
        >
          {t('back')}
        </Button>
        <Button
          onClick={onNext}
          disabled={!selectedTemplate}
          className="bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {t('next')}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
