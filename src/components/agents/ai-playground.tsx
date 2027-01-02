'use client';

import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  Bot,
  RotateCcw,
  Send,
  Loader2,
  UserCircle2,
  ArrowRight,
  Sparkles,
  Info,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { EmptyIllustration } from '@/components/visuals';
import { Button } from '@/components/ui/button';
import { GatedButton } from '@/components/ui/gated-button';
import { useCan } from '@/hooks/use-can';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

interface Turn {
  role: 'user' | 'assistant';
  content: string;
  handoff?: boolean;
}

/** Renders bold text (**text**), bullet lines (* / - / •), and INR amounts cleanly */
function FormattedMessage({ content }: { content: string }) {
  const lines = content.split('\n');

  return (
    <div className="space-y-1 text-sm leading-relaxed break-words">
      {lines.map((line, lIdx) => {
        const trimmed = line.trim();
        const isBullet =
          trimmed.startsWith('• ') ||
          trimmed.startsWith('* ') ||
          trimmed.startsWith('- ');
        const textContent = isBullet ? trimmed.replace(/^[•*-]\s+/, '') : line;

        const parts = textContent.split(
          /(\*\*[^*]+\*\*|₹[\d,.]+(?:\s*(?:Cr|Lakh|k))?)/g
        );

        const renderedLine = parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="text-foreground font-semibold">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('₹')) {
            return (
              <span
                key={pIdx}
                className="font-semibold text-emerald-600 dark:text-emerald-400"
              >
                {part}
              </span>
            );
          }
          return <span key={pIdx}>{part}</span>;
        });

        if (isBullet) {
          return (
            <div key={lIdx} className="ml-2 flex items-start gap-1.5">
              <span className="text-primary mt-1 text-xs">•</span>
              <span className="flex-1">{renderedLine}</span>
            </div>
          );
        }

        return (
          <p key={lIdx} className={line === '' ? 'h-2' : ''}>
            {renderedLine}
          </p>
        );
      })}
    </div>
  );
}

export function AiPlayground({
  onGoToSetup,
  onGoToKnowledge,
}: {
  onGoToSetup?: () => void;
  onGoToKnowledge?: () => void;
}) {
  const t = useTranslations('Agents.playground');
  const canSimulate = useCan('edit-settings');
  const canConfigure = useCan('edit-settings');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState<string>('');
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const quickPrompts = [
    t('quickPrompt1'),
    t('quickPrompt2'),
    t('quickPrompt3'),
    t('quickPrompt4'),
  ];

  useEffect(() => {
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch('/api/ai/config');
          if (res.ok) {
            const data = await res.json().catch(() => ({}));
            if (data.system_prompt) setSystemPrompt(data.system_prompt);
            setConfigured(Boolean(data.configured));
          } else {
            setConfigured(false);
          }
        } catch {
          setConfigured(false);
        }
      })();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [turns, sending]);

  const sendMessage = async (textToSend?: string) => {
    if (!canSimulate) return;
    const text = (textToSend || input).trim();
    if (!text || sending) return;

    const next: Turn[] = [...turns, { role: 'user', content: text }];
    setTurns(next);
    setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/ai/playground', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: next.map((turn) => ({
            role: turn.role,
            content: turn.content,
          })),
          systemPrompt: systemPrompt || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (data.code === 'ai_not_configured') {
          toast.error(t('notConfigured'));
        } else {
          toast.error(data.error ?? t('noReply'));
        }
        setTurns(turns);
        if (!textToSend) setInput(text);
        return;
      }

      setTurns([
        ...next,
        {
          role: 'assistant',
          content:
            typeof data.reply === 'string' && data.reply.trim()
              ? data.reply
              : '',
          handoff: Boolean(data.handoff),
        },
      ]);
    } catch {
      toast.error(t('unreachable'));
      setTurns(turns);
      if (!textToSend) setInput(text);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  return (
    <div className="border-border bg-card flex h-[calc(100dvh-348px)] min-h-[300px] flex-col rounded-xl border shadow-xs sm:h-[650px]">
      {/* Interactive Controls Header */}
      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b p-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Bot className="text-primary size-5 shrink-0" />
          <div className="flex items-center gap-2">
            <span className="text-foreground text-sm font-semibold tracking-tight">
              {t('title')}
            </span>
            <span className="border-primary/20 bg-primary/10 text-primary rounded-full border px-2 py-0.5 text-[10px] font-medium">
              {t('simulationBadge')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* System Prompt Preview Popover */}
          <Popover open={promptOpen} onOpenChange={setPromptOpen}>
            <PopoverTrigger
              aria-label={t('systemPromptPreview')}
              className="border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-2.5 py-1 text-xs transition-colors sm:h-8 sm:min-h-0 sm:min-w-0"
              title={t('systemPromptPreview')}
            >
              <Info className="size-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">{t('promptButton')}</span>
            </PopoverTrigger>
            <PopoverContent
              className="border-border bg-popover w-80 max-w-[calc(100vw-2rem)] space-y-2 p-4 text-xs sm:w-96"
              align="end"
            >
              <div className="border-border flex items-center justify-between border-b pb-1.5">
                <h4 className="text-foreground flex items-center gap-1.5 font-semibold">
                  <Sparkles className="text-primary size-3.5" />
                  {t('systemPromptPreview')}
                </h4>
              </div>
              <p className="text-muted-foreground text-[11px] leading-relaxed">
                {t('systemPromptHint')}
              </p>
              <div className="bg-muted border-border text-foreground max-h-48 overflow-y-auto rounded-md border p-2.5 font-mono text-[11px] whitespace-pre-wrap">
                {systemPrompt || t('defaultSystemPrompt')}
              </div>
              {onGoToSetup && (
                <Button
                  variant="link"
                  size="sm"
                  onClick={() => {
                    setPromptOpen(false);
                    onGoToSetup();
                  }}
                  className="text-primary h-auto p-0 text-xs"
                >
                  {t('editPromptLink')}
                </Button>
              )}
            </PopoverContent>
          </Popover>

          {/* Reset Transcript */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setTurns([])}
            disabled={turns.length === 0 || sending}
            className="text-muted-foreground hover:text-foreground min-h-11 min-w-11 px-2 text-xs sm:px-3 lg:h-8 lg:min-h-0 lg:min-w-0"
          >
            <RotateCcw className="size-3.5 sm:mr-1.5" />
            <span className="hidden sm:inline">{t('reset')}</span>
          </Button>
        </div>
      </div>

      {/* Role & configuration alerts */}
      {!canSimulate && (
        <div className="border-border bg-muted/50 text-muted-foreground flex items-center gap-2 border-b px-3 py-2 text-xs sm:px-4">
          <ShieldAlert className="size-3.5 shrink-0 text-amber-500" />
          <span>{t('viewerReadOnlyNotice')}</span>
        </div>
      )}
      {configured === false && canSimulate && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 sm:px-4 dark:text-amber-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-3.5 shrink-0" />
            {t('notConfiguredNotice')} {!canConfigure && t('askAdminConfigure')}
          </span>
          {canConfigure && onGoToSetup && (
            <button
              type="button"
              onClick={onGoToSetup}
              className="font-semibold underline hover:no-underline"
            >
              {t('goToSetup')}
            </button>
          )}
        </div>
      )}

      {/* Transcript Chat Area */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4"
      >
        {turns.length === 0 && (
          <div className="text-muted-foreground flex h-full flex-col items-center justify-center p-2 text-center sm:p-4">
            <EmptyIllustration
              variant="agents-playground"
              className="mb-2 h-16 sm:mb-3 sm:h-24 md:h-32"
            />
            <p className="text-foreground text-sm font-semibold sm:text-lg">
              {t('emptyTitle')}
            </p>
            <p className="text-muted-foreground mt-1 max-w-md text-xs leading-relaxed sm:text-sm">
              {t('emptyDesc')}
            </p>

            {/* Quick Prompts Suggestions */}
            <div className="mt-3 w-full max-w-lg space-y-1.5 sm:mt-6 sm:space-y-2">
              <p className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase sm:text-xs">
                {t('quickPrompts')}
              </p>
              <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
                {quickPrompts.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={!canSimulate || sending}
                    onClick={() => void sendMessage(q)}
                    className="border-border bg-muted/60 hover:bg-muted hover:border-primary/40 text-foreground rounded-full border px-2.5 py-1 text-left text-[11px] transition-all disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 sm:py-1.5 sm:text-xs"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-center gap-3">
              {onGoToKnowledge && (
                <Button
                  variant="link"
                  size="sm"
                  onClick={onGoToKnowledge}
                  className="text-primary h-auto p-0 text-xs"
                >
                  {t('manageKnowledgeLink')}{' '}
                  <ArrowRight className="ml-1 size-3" />
                </Button>
              )}
            </div>
          </div>
        )}

        {turns.map((turn, i) => (
          <div
            key={i}
            className={cn(
              'flex gap-2.5',
              turn.role === 'user' ? 'justify-end' : 'justify-start'
            )}
          >
            {turn.role === 'assistant' && (
              <div className="bg-primary/10 text-primary mt-1 flex size-7 shrink-0 items-center justify-center rounded-full">
                <Bot className="size-4" />
              </div>
            )}

            <div
              className={cn(
                'max-w-[85%] rounded-2xl px-4 py-3 shadow-2xs sm:max-w-[75%]',
                turn.role === 'user'
                  ? 'bg-primary text-primary-foreground rounded-br-xs'
                  : 'bg-muted/80 text-foreground border-border/60 rounded-bl-xs border'
              )}
            >
              {turn.content && <FormattedMessage content={turn.content} />}

              {turn.role === 'assistant' && turn.handoff && (
                <div className="mt-2.5 flex items-center gap-1.5 border-t border-amber-500/20 pt-2 text-xs font-medium text-amber-500">
                  <UserCircle2 className="size-3.5" />
                  <span>{t('handoff')}</span>
                </div>
              )}
            </div>

            {turn.role === 'user' && (
              <div className="bg-muted text-muted-foreground mt-1 flex size-7 shrink-0 items-center justify-center rounded-full">
                <UserCircle2 className="size-4" />
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="text-muted-foreground flex items-center gap-2 pl-2 text-sm">
            <div className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full">
              <Bot className="size-4" />
            </div>
            <div className="bg-muted border-border flex items-center gap-2 rounded-xl border px-3 py-2 text-xs">
              <Loader2 className="text-primary size-3.5 animate-spin" />
              <span>{t('thinking')}</span>
            </div>
          </div>
        )}
      </div>

      {/* Composer Input Area */}
      {!canSimulate ? (
        <div className="border-border bg-card/60 text-muted-foreground border-t px-4 py-3 text-xs">
          {t('viewerReadOnlyNotice')}
        </div>
      ) : (
        <div className="border-border bg-card/60 flex items-end gap-2 border-t p-3">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={!canSimulate}
            placeholder={
              !canSimulate ? t('readOnlyPlaceholder') : t('placeholder')
            }
            rows={1}
            className="border-border bg-muted/80 text-foreground placeholder-muted-foreground focus:border-primary/50 flex-1 resize-none rounded-xl border px-3.5 py-2.5 text-xs transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          />
          <GatedButton
            size="sm"
            canAct={canSimulate}
            gateReason={t('gateSimulate')}
            onClick={() => void sendMessage()}
            disabled={!input.trim() || sending}
            className="h-10 w-10 shrink-0 rounded-xl p-0"
            aria-label={t('sendAriaLabel')}
          >
            {sending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
          </GatedButton>
        </div>
      )}
    </div>
  );
}
