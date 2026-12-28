'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SettingsPanelHead } from './settings-panel-head';
import { EmptyIllustration } from '@/components/visuals';
import {
  InteractiveBuilder,
  blankButtonsPayload,
} from '@/components/interactive/interactive-builder';
import {
  interactivePayloadPreviewText,
  type InteractiveMessagePayload,
} from '@/lib/whatsapp/interactive';
import type { QuickReply, QuickReplyKind } from '@/types';

interface DraftState {
  id?: string;
  title: string;
  kind: QuickReplyKind;
  content_text: string;
  interactive_payload: InteractiveMessagePayload;
}

function emptyDraft(): DraftState {
  return {
    title: '',
    kind: 'text',
    content_text: '',
    interactive_payload: blankButtonsPayload(),
  };
}

export function QuickRepliesManager() {
  const [items, setItems] = useState<QuickReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/quick-replies', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setItems((data.quick_replies as QuickReply[]) ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => setDraft(emptyDraft());
  const openEdit = (qr: QuickReply) =>
    setDraft({
      id: qr.id,
      title: qr.title,
      kind: qr.kind,
      content_text: qr.content_text ?? '',
      interactive_payload: qr.interactive_payload ?? blankButtonsPayload(),
    });

  const save = useCallback(async () => {
    if (!draft) return;
    if (!draft.title.trim()) {
      toast.error('Give the quick reply a name.');
      return;
    }
    const payload =
      draft.kind === 'interactive'
        ? {
            title: draft.title,
            kind: 'interactive',
            interactive_payload: draft.interactive_payload,
          }
        : {
            title: draft.title,
            kind: 'text',
            content_text: draft.content_text,
          };

    setSaving(true);
    try {
      const res = await fetch(
        draft.id ? `/api/quick-replies/${draft.id}` : '/api/quick-replies',
        {
          method: draft.id ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Couldn't save the quick reply.");
        return;
      }
      toast.success(draft.id ? 'Quick reply updated.' : 'Quick reply created.');
      setDraft(null);
      await load();
    } catch {
      toast.error("Couldn't save the quick reply.");
    } finally {
      setSaving(false);
    }
  }, [draft, load]);

  const confirmRemove = useCallback(async () => {
    if (!pendingDeleteId) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/quick-replies/${pendingDeleteId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        toast.error("Couldn't delete the quick reply.");
        return;
      }
      setPendingDeleteId(null);
      await load();
    } finally {
      setDeleting(false);
    }
  }, [pendingDeleteId, load]);

  return (
    <div>
      <SettingsPanelHead
        title="Quick replies"
        description="Reusable snippets — plain text or a saved interactive message — that agents can insert from the inbox composer."
        action={
          <Button onClick={openCreate}>
            <Plus className="mr-1 h-4 w-4" />
            New quick reply
          </Button>
        }
      />

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="text-muted-foreground h-5 w-5 animate-spin" />
        </div>
      ) : items.length === 0 ? (
        <div className="border-border bg-card/40 flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-8 text-center">
          <EmptyIllustration
            variant="quick-replies-empty"
            className="mb-2 h-20 md:h-24"
          />
          <p className="text-muted-foreground text-sm">
            No quick replies yet. Create one to reuse it across conversations.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((qr) => (
            <li
              key={qr.id}
              className="border-border bg-card flex items-start gap-3 rounded-lg border p-3"
            >
              {qr.kind === 'interactive' ? (
                <Zap className="text-primary mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <MessageSquare className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-foreground truncate text-sm font-medium">
                  {qr.title}
                </p>
                <p className="text-muted-foreground truncate text-xs">
                  {qr.kind === 'interactive' && qr.interactive_payload
                    ? interactivePayloadPreviewText(qr.interactive_payload)
                    : qr.content_text}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => openEdit(qr)}
                  aria-label={`Edit ${qr.title}`}
                  title={`Edit ${qr.title}`}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setPendingDeleteId(qr.id)}
                  aria-label={`Delete ${qr.title}`}
                  title={`Delete ${qr.title}`}
                  className="text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="flex max-h-[90vh] w-full max-w-[95vw] flex-col overflow-hidden p-4 sm:max-w-2xl sm:p-6">
          <DialogHeader>
            <DialogTitle>
              {draft?.id ? 'Edit quick reply' : 'New quick reply'}
            </DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="max-h-[70vh] space-y-3 overflow-y-auto">
              <div>
                <label className="text-muted-foreground mb-1 block text-xs">
                  Name
                </label>
                <Input
                  value={draft.title}
                  onChange={(e) =>
                    setDraft({ ...draft, title: e.target.value })
                  }
                  placeholder="e.g. Business hours"
                  className="bg-muted text-foreground"
                />
              </div>
              <div className="flex gap-2">
                <KindTab
                  active={draft.kind === 'text'}
                  label="Text"
                  onClick={() => setDraft({ ...draft, kind: 'text' })}
                />
                <KindTab
                  active={draft.kind === 'interactive'}
                  label="Interactive"
                  onClick={() => setDraft({ ...draft, kind: 'interactive' })}
                />
              </div>
              {draft.kind === 'text' ? (
                <Textarea
                  value={draft.content_text}
                  onChange={(e) =>
                    setDraft({ ...draft, content_text: e.target.value })
                  }
                  placeholder="The message text to insert"
                  className="bg-muted text-foreground min-h-28"
                />
              ) : (
                <InteractiveBuilder
                  value={draft.interactive_payload}
                  onChange={(p) =>
                    setDraft({ ...draft, interactive_payload: p })
                  }
                />
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDraft(null)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!pendingDeleteId}
        onOpenChange={(o) => {
          if (!o && !deleting) setPendingDeleteId(null);
        }}
      >
        <DialogContent className="w-full max-w-[95vw] p-4 sm:max-w-sm sm:p-6">
          <DialogHeader>
            <DialogTitle>Delete quick reply?</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">
            This action cannot be undone.
          </p>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setPendingDeleteId(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void confirmRemove()}
              disabled={deleting}
            >
              {deleting && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function KindTab({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? 'border-primary bg-primary/10 text-primary flex-1 rounded-md border px-3 py-1.5 text-sm font-medium'
          : 'border-border bg-muted text-muted-foreground hover:text-foreground flex-1 rounded-md border px-3 py-1.5 text-sm font-medium'
      }
    >
      {label}
    </button>
  );
}
