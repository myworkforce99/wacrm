'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { MessageTemplate } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import {
  ArrowLeft,
  ChevronRight,
  LayoutTemplate,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { extractVariableIndices } from '@/lib/whatsapp/template-validators';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useCan } from '@/hooks/use-can';
import { cn } from '@/lib/utils';

export interface TemplateSendValues {
  body: string[];
  headerText?: string;
  buttonParams?: Record<number, string>;
}

export interface TemplatePrefillContext {
  contactName?: string | null;
  location?: string | null;
  propertyTitle?: string | null;
  price?: string | null;
}

interface TemplatePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (template: MessageTemplate, values: TemplateSendValues) => void;
  prefillContext?: TemplatePrefillContext;
}

function renderBodyPreview(body: string, params: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_, raw) => {
    const idx = Number(raw) - 1;
    const value = params[idx];
    return value && value.trim().length > 0 ? value : `{{${raw}}}`;
  });
}

interface UrlButtonSlot {
  index: number;
  text: string;
  url: string;
}

/**
 * Templates may need values for: body variables, a text-header
 * variable, and per-URL-button suffixes. Collect them all so the
 * send-message path doesn't 400 on missing parameters.
 */
function collectVariableSlots(template: MessageTemplate): {
  bodyVars: number[];
  headerVarCount: number;
  urlButtonSlots: UrlButtonSlot[];
} {
  const bodyVars = extractVariableIndices(template.body_text);
  const headerVarCount =
    template.header_type === 'text' && template.header_content
      ? extractVariableIndices(template.header_content).length
      : 0;
  const urlButtonSlots: UrlButtonSlot[] = [];
  (template.buttons ?? []).forEach((b, i) => {
    if (b.type === 'URL' && extractVariableIndices(b.url).length > 0) {
      urlButtonSlots.push({ index: i, text: b.text, url: b.url });
    }
  });
  return { bodyVars, headerVarCount, urlButtonSlots };
}

export function TemplatePicker({
  open,
  onOpenChange,
  onSelect,
  prefillContext,
}: TemplatePickerProps) {
  const t = useTranslations('Inbox.templatePicker');
  const canEditSettings = useCan('edit-settings');

  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [selected, setSelected] = useState<MessageTemplate | null>(null);
  const [params, setParams] = useState<string[]>([]);
  const [headerText, setHeaderText] = useState<string>('');
  const [buttonParams, setButtonParams] = useState<Record<number, string>>({});

  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setTemplates([]);
        return;
      }

      const { data, error } = await supabase
        .from('message_templates')
        .select('*')
        .eq('status', 'APPROVED')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Failed to fetch templates:', error);
        setTemplates([]);
      } else {
        setTemplates((data as MessageTemplate[]) ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/whatsapp/templates/sync', {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Failed to sync templates from Meta');
        return;
      }
      toast.success(
        `Synced ${data.total ?? 0} templates (${data.inserted ?? 0} new, ${data.updated ?? 0} updated)`
      );
      await fetchTemplates();
    } catch {
      toast.error('Network error syncing templates');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void fetchTemplates();
  }, [open]);

  function resetSelection() {
    setSelected(null);
    setParams([]);
    setHeaderText('');
    setButtonParams({});
  }

  function handleOpenChange(next: boolean) {
    if (!next) resetSelection();
    onOpenChange(next);
  }

  function pickTemplate(template: MessageTemplate) {
    const slots = collectVariableSlots(template);
    const noInputsNeeded =
      slots.bodyVars.length === 0 &&
      slots.headerVarCount === 0 &&
      slots.urlButtonSlots.length === 0;
    if (noInputsNeeded) {
      onSelect(template, { body: [] });
      handleOpenChange(false);
      return;
    }
    setSelected(template);
    const bodyText = template.body_text || '';
    const usedFallbacks = new Set<string>();
    const initialParams = slots.bodyVars.map((varIndex, pos) => {
      if (!prefillContext) return '';
      const marker = `{{${varIndex}}}`;
      const idx = bodyText.indexOf(marker);
      const before =
        idx > 0 ? bodyText.slice(Math.max(0, idx - 48), idx).toLowerCase() : '';

      if (
        /\b(hi|hello|dear|namaste|hey|name|customer|lead)\b/.test(before) ||
        (pos === 0 && !/location|area|property|price|budget/.test(before))
      ) {
        return prefillContext.contactName?.trim() || '';
      }
      if (/\b(price|budget|offer|amount|cost)\b|₹|inr/.test(before)) {
        return prefillContext.price?.trim() || '';
      }
      if (/\b(location|area|locality|city|sector|search in)\b/.test(before)) {
        const val =
          prefillContext.location?.trim() ||
          prefillContext.propertyTitle?.trim() ||
          '';
        if (val) usedFallbacks.add(val);
        return val;
      }
      if (
        /\b(property|project|listing|home|flat|villa|bhk|visiting)\b/.test(
          before
        )
      ) {
        const val =
          prefillContext.propertyTitle?.trim() ||
          prefillContext.location?.trim() ||
          '';
        if (val) usedFallbacks.add(val);
        return val;
      }
      const candidates = [
        prefillContext.propertyTitle?.trim(),
        prefillContext.location?.trim(),
        prefillContext.price?.trim(),
      ].filter((v): v is string => Boolean(v));
      const next = candidates.find((v) => !usedFallbacks.has(v)) ?? '';
      if (next) usedFallbacks.add(next);
      return pos > 0 ? next : '';
    });
    setParams(initialParams);
    setHeaderText('');
    setButtonParams({});
  }

  function confirm() {
    if (!selected) return;
    const values: TemplateSendValues = { body: params };
    if (headerText.trim()) values.headerText = headerText.trim();
    if (Object.keys(buttonParams).length > 0) {
      values.buttonParams = Object.fromEntries(
        Object.entries(buttonParams).map(([k, v]) => [Number(k), v.trim()])
      );
    }
    onSelect(selected, values);
    handleOpenChange(false);
  }

  const slots = useMemo(
    () => (selected ? collectVariableSlots(selected) : null),
    [selected]
  );
  const canConfirm =
    !!selected &&
    !!slots &&
    slots.bodyVars.every((_, i) => (params[i] ?? '').trim().length > 0) &&
    (slots.headerVarCount === 0 || headerText.trim().length > 0) &&
    slots.urlButtonSlots.every(
      (s) => (buttonParams[s.index] ?? '').trim().length > 0
    );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="border-border bg-popover flex max-h-[90vh] w-full max-w-[95vw] flex-col overflow-hidden p-4 sm:max-w-lg sm:p-6">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <DialogTitle className="text-popover-foreground flex items-center gap-2">
              <LayoutTemplate className="text-primary h-4 w-4" />
              {selected ? selected.name : t('sendTemplate')}
            </DialogTitle>
            {!selected && (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-foreground h-7 gap-1.5 px-2 text-xs"
                onClick={canEditSettings ? handleSync : fetchTemplates}
                disabled={loading || syncing}
                title={canEditSettings ? t('syncFromMeta') : t('refresh')}
              >
                <RefreshCw
                  className={cn(
                    'h-3.5 w-3.5',
                    (loading || syncing) && 'animate-spin'
                  )}
                />
                {syncing
                  ? t('syncing')
                  : canEditSettings
                    ? t('syncFromMeta')
                    : t('refresh')}
              </Button>
            )}
          </div>
          <DialogDescription className="text-muted-foreground">
            {selected ? t('fillPlaceholders') : t('pickTemplate')}
          </DialogDescription>
        </DialogHeader>

        {!selected ? (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="text-primary h-5 w-5 animate-spin" />
              </div>
            ) : templates.length === 0 ? (
              <div className="border-border bg-background/50 rounded-md border p-6 text-center">
                <p className="text-popover-foreground text-sm">
                  {t('noApprovedTemplates')}
                </p>
                <p className="text-muted-foreground mt-1 text-xs">
                  {t('noApprovedTemplatesHint')}
                </p>
                {canEditSettings ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-4 gap-2 text-xs"
                    onClick={handleSync}
                    disabled={syncing}
                  >
                    {syncing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {syncing ? t('syncing') : t('syncFromMeta')}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground mt-3 gap-1.5 text-xs"
                    onClick={fetchTemplates}
                    disabled={loading}
                  >
                    <RefreshCw
                      className={cn('h-3 w-3', loading && 'animate-spin')}
                    />
                    {t('refresh')}
                  </Button>
                )}
              </div>
            ) : (
              templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => pickTemplate(t)}
                  className="border-border bg-background/50 hover:border-primary/40 hover:bg-popover w-full rounded-md border p-3 text-left transition-colors"
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-popover-foreground truncate text-sm font-medium">
                          {t.name}
                        </p>
                        <Badge className="border-primary/30 bg-primary/20 text-primary border text-[10px]">
                          {t.category}
                        </Badge>
                        {t.language && (
                          <span className="text-muted-foreground text-[10px] uppercase">
                            {t.language}
                          </span>
                        )}
                      </div>
                      <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">
                        {t.body_text}
                      </p>
                    </div>
                    <ChevronRight className="text-muted-foreground h-4 w-4 flex-shrink-0" />
                  </div>
                </button>
              ))
            )}
          </div>
        ) : (
          <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
            <div className="border-border bg-background/50 rounded-md border p-3">
              <p className="text-muted-foreground mb-1 text-xs">
                {t('preview')}
              </p>
              <p className="text-popover-foreground text-sm whitespace-pre-wrap">
                {renderBodyPreview(selected.body_text, params)}
              </p>
              {selected.footer_text && (
                <p className="text-muted-foreground mt-2 text-xs italic">
                  {selected.footer_text}
                </p>
              )}
            </div>
            {slots && slots.headerVarCount > 0 && (
              <div className="space-y-1">
                <Label className="text-popover-foreground text-xs">
                  {`Header {{1}}`}
                </Label>
                <Input
                  value={headerText}
                  onChange={(e) => setHeaderText(e.target.value)}
                  placeholder={t('headerValuePlaceholder')}
                  className="border-border bg-muted text-foreground placeholder:text-muted-foreground"
                />
              </div>
            )}
            {slots?.bodyVars.map((v, i) => (
              <div key={v} className="space-y-1">
                <Label className="text-popover-foreground text-xs">{`Body {{${v}}}`}</Label>
                <Input
                  value={params[i] ?? ''}
                  onChange={(e) => {
                    const next = [...params];
                    next[i] = e.target.value;
                    setParams(next);
                  }}
                  placeholder={t('bodyValuePlaceholder', { val: `{{${v}}}` })}
                  className="border-border bg-muted text-foreground placeholder:text-muted-foreground"
                />
              </div>
            ))}
            {slots?.urlButtonSlots.map((slot) => (
              <div key={slot.index} className="space-y-1">
                <Label className="text-popover-foreground text-xs">
                  {`URL button "${slot.text}" — value for `}
                  {`{{1}}`}
                </Label>
                <Input
                  value={buttonParams[slot.index] ?? ''}
                  onChange={(e) =>
                    setButtonParams((prev) => ({
                      ...prev,
                      [slot.index]: e.target.value,
                    }))
                  }
                  placeholder={t('urlSuffixValuePlaceholder')}
                  className="border-border bg-muted text-foreground placeholder:text-muted-foreground"
                />
                <p className="text-muted-foreground text-[10px] break-all">
                  {t('finalUrl', {
                    url: slot.url.replace(
                      /\{\{1\}\}/g,
                      buttonParams[slot.index] || '{{1}}'
                    ),
                  })}
                </p>
              </div>
            ))}
          </div>
        )}

        <DialogFooter className="gap-2">
          {selected ? (
            <>
              <Button
                variant="outline"
                onClick={resetSelection}
                className="border-border text-popover-foreground hover:bg-muted"
              >
                <ArrowLeft className="h-4 w-4" />
                {t('back')}
              </Button>
              <Button
                disabled={!canConfirm}
                onClick={confirm}
                className="bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {t('send')}
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              onClick={() => handleOpenChange(false)}
              className="border-border text-popover-foreground hover:bg-muted"
            >
              {t('cancel')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
