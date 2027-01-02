'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  CalendarPlus,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import {
  type PendingCallPrompt,
  usePostCallPrompt,
} from '@/hooks/use-post-call-prompt';

type CallOutcome =
  'spoke' | 'interested' | 'callback' | 'no_answer' | 'not_interested';

interface ResolvedContact {
  id: string;
  name: string | null;
  phone: string | null;
}

interface SpeechRecognitionAlternative {
  transcript?: string;
}

interface SpeechRecognitionResult {
  0?: SpeechRecognitionAlternative;
  isFinal?: boolean;
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const CALL_OUTCOMES: Array<{
  value: CallOutcome;
  labelKey: string;
  icon: typeof Phone;
}> = [
  { value: 'spoke', labelKey: 'outcomeSpoke', icon: Phone },
  { value: 'interested', labelKey: 'outcomeInterested', icon: ThumbsUp },
  { value: 'callback', labelKey: 'outcomeCallback', icon: CalendarPlus },
  { value: 'no_answer', labelKey: 'outcomeNoAnswer', icon: PhoneOff },
  {
    value: 'not_interested',
    labelKey: 'outcomeNotInterested',
    icon: ThumbsDown,
  },
];

function PostCallForm({
  call,
  onClose,
}: {
  call: PendingCallPrompt;
  onClose: () => void;
}) {
  const t = useTranslations('PostCall');
  const { accountId, user } = useAuth();
  const queryClient = useQueryClient();

  const [contact, setContact] = useState<ResolvedContact | null>(() =>
    call.contactId
      ? {
          id: call.contactId,
          name: call.contactName ?? null,
          phone: call.phone,
        }
      : null
  );
  const [outcome, setOutcome] = useState<CallOutcome>('spoke');
  const [notes, setNotes] = useState('');
  const [createTask, setCreateTask] = useState(false);
  const [saving, setSaving] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechAvailable = getSpeechCtor() !== null;

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    async function lookupContact() {
      if (!accountId) return;
      if (call.contactId) {
        const { data } = await supabase
          .from('contacts')
          .select('id, name, phone')
          .eq('account_id', accountId)
          .eq('id', call.contactId)
          .maybeSingle();
        if (active && data) {
          setContact(data as ResolvedContact);
        }
        return;
      }

      const digits = call.phone.replace(/\D/g, '');
      const tail = digits.slice(-10);
      if (!tail) return;
      const { data } = await supabase
        .from('contacts')
        .select('id, name, phone')
        .eq('account_id', accountId)
        .ilike('phone', `%${tail}`)
        .limit(1)
        .maybeSingle();
      if (active && data) {
        setContact(data as ResolvedContact);
      }
    }

    void lookupContact();
    return () => {
      active = false;
      recognitionRef.current?.stop();
    };
  }, [accountId, call.contactId, call.phone]);

  function toggleDictation() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.continuous = false;
      rec.interimResults = false;
      rec.onresult = (event) => {
        const first = event.results?.[0]?.[0]?.transcript?.trim();
        if (first) {
          setNotes((prev) => (prev ? `${prev} ${first}` : first));
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!accountId || !user) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const outcomeLabel = t(
        CALL_OUTCOMES.find((o) => o.value === outcome)?.labelKey ??
          'outcomeSpoke'
      );
      const displayName = contact?.name || call.contactName || call.phone;

      if (contact?.id) {
        const noteText = notes.trim()
          ? `Call Log (${outcomeLabel}): ${notes.trim()}`
          : `Call Log: ${outcomeLabel}`;
        const { error: noteErr } = await supabase.from('contact_notes').insert({
          account_id: accountId,
          contact_id: contact.id,
          user_id: user.id,
          note_text: noteText,
        });
        if (noteErr) {
          throw new Error(noteErr.message);
        }
      }

      if (createTask) {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(10, 0, 0, 0);

        const taskTitle =
          outcome === 'no_answer'
            ? `Retry call: ${displayName}`
            : `Call follow-up: ${displayName}`;
        const res = await fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: taskTitle,
            contact_id: contact?.id ?? null,
            due_at: tomorrow.toISOString(),
            assigned_to: user.id,
          }),
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error || t('saveError'));
        }
      }

      toast.success(t('savedSuccess'));
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  }

  const displayName = contact?.name || call.contactName || call.phone;

  return (
    <form onSubmit={handleSave} className="space-y-4 px-4 pt-2">
      <SheetHeader className="p-0">
        <SheetTitle className="flex items-center gap-2 text-base">
          <Phone className="text-primary size-4" />
          <span>{t('title', { contact: displayName })}</span>
        </SheetTitle>
        <SheetDescription className="text-xs">{call.phone}</SheetDescription>
      </SheetHeader>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold">{t('outcomeLabel')}</Label>
        <div className="flex flex-wrap gap-1.5">
          {CALL_OUTCOMES.map((opt) => {
            const Icon = opt.icon;
            const selected = outcome === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setOutcome(opt.value);
                  if (opt.value === 'callback' || opt.value === 'no_answer') {
                    setCreateTask(true);
                  }
                }}
                className={cn(
                  'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                  selected
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <Icon className="size-3.5" />
                <span>{t(opt.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="post-call-notes" className="text-xs font-semibold">
            {t('notesLabel')}
          </Label>
          {speechAvailable && (
            <button
              type="button"
              onClick={toggleDictation}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                listening
                  ? 'border-destructive/50 bg-destructive/10 text-destructive'
                  : 'border-border text-muted-foreground hover:text-foreground'
              )}
            >
              {listening ? (
                <>
                  <MicOff className="size-3" />
                  <span>{t('stopVoice')}</span>
                </>
              ) : (
                <>
                  <Mic className="size-3" />
                  <span>{t('dictate')}</span>
                </>
              )}
            </button>
          )}
        </div>
        <Textarea
          id="post-call-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t('notesPlaceholder')}
          rows={2}
          maxLength={1000}
          className="text-xs"
        />
      </div>

      <div className="border-border/70 bg-muted/30 flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
        <div className="space-y-0.5">
          <Label
            htmlFor="post-call-task"
            className="cursor-pointer text-xs font-semibold"
          >
            {t('followUpLabel')}
          </Label>
          <p className="text-muted-foreground text-[11px]">
            {t('followUpHint')}
          </p>
        </div>
        <Switch
          id="post-call-task"
          checked={createTask}
          onCheckedChange={setCreateTask}
        />
      </div>

      <SheetFooter className="flex-row items-center justify-between gap-2 p-0 pt-1">
        {contact?.id ? (
          <Link
            href={`/inbox?contactId=${contact.id}`}
            onClick={onClose}
            className="text-primary hover:bg-primary/10 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium"
          >
            <MessageCircle className="size-3.5" />
            <span>{t('openInbox')}</span>
          </Link>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={saving}
          >
            {t('skip')}
          </Button>
          <Button type="submit" size="sm" disabled={saving}>
            {saving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
            {t('saveBtn')}
          </Button>
        </div>
      </SheetFooter>
    </form>
  );
}

/**
 * Global headless listener that opens a compact 5-second post-call quick-log
 * bottom sheet when an agent returns from an outbound `tel:` call.
 */
export function PostCallQuickLogMount() {
  const { activeCall, dismissCall } = usePostCallPrompt();

  return (
    <Sheet
      open={Boolean(activeCall)}
      onOpenChange={(open) => {
        if (!open) dismissCall();
      }}
    >
      <SheetContent
        side="bottom"
        className="mx-auto max-w-lg rounded-t-2xl pb-6"
      >
        {activeCall && (
          <PostCallForm
            key={`${activeCall.phone}-${activeCall.startedAt}`}
            call={activeCall}
            onClose={dismissCall}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
