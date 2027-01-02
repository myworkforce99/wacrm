'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { usePresence } from '@/hooks/use-presence';
import { PresenceDot } from '@/components/presence/presence-dot';
import { presenceLabel } from '@/lib/presence';
import { cn } from '@/lib/utils';
import type {
  Conversation,
  Message,
  MessageReaction,
  Contact,
  ConversationStatus,
  MessageTemplate,
  Profile,
  InteractiveMessagePayload,
} from '@/types';
import {
  ChevronDown,
  UserPlus,
  UserCheck,
  Check,
  Clock,
  ArrowLeft,
  ArrowRightLeft,
  RefreshCw,
  PanelRightOpen,
  PanelRightClose,
  User,
  Lock,
} from 'lucide-react';
import { formatINR } from '@/lib/currency';
import {
  canManageLead,
  canClaimLead,
  canManageMembers,
  canReleaseLead,
  canSendMessages,
  canViewOnly,
} from '@/lib/auth/roles';
import { format, isToday, isYesterday, differenceInHours } from 'date-fns';
import { useTranslations } from 'next-intl';
import { EmptyIllustration } from '@/components/visuals';
import { Badge } from '@/components/ui/badge';
import { SlaBadge } from '@/components/ui/sla-badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { MessageBubble } from './message-bubble';
import { MessageActions } from './message-actions';
import { MediaLightbox } from './media-lightbox';
import { collectMediaGallery } from '@/lib/media/gallery';
import {
  MessageComposer,
  CHAT_MEDIA_BUCKET,
  type SendMediaPayload,
} from './message-composer';
import { deleteAccountMedia } from '@/lib/storage/upload-media';
import { TemplatePicker } from './template-picker';
import { InboxPropertyShareSheet } from './property-share-sheet';
import { AiThreadBanner } from './ai-thread-banner';
import { buildReplyPreview } from './reply-quote';
import { renderTemplateBody } from '@/lib/whatsapp/template-body';
import { contactHandle } from '@/lib/whatsapp/wa-identity';
import { toast } from 'sonner';

interface ReplyDraft {
  id: string;
  authorLabel: string;
  preview: string;
}

interface MessageThreadProps {
  conversation: Conversation | null;
  contact: Contact | null;
  messages: Message[];
  onMessagesLoaded: (messages: Message[]) => void;
  onNewMessage: (message: Message) => void;
  onUpdateMessage: (id: string, updates: Partial<Message>) => void;
  onStatusChange: (conversationId: string, status: ConversationStatus) => void;
  onAssignChange: (
    conversationId: string,
    assignedAgentId: string | null
  ) => void;
  /**
   * On mobile, the thread is shown full-screen with the conversation list
   * hidden. This callback lets the page deselect the active conversation
   * and reveal the list again. Rendered as a back-arrow in the header on
   * mobile only.
   */
  onBack?: () => void;
  /**
   * Increment to force the messages + reactions fetch effects to refire.
   * Parent bumps this on realtime reconnect / tab visibility → visible
   * so the open thread catches up on any events sent while the WS was
   * disconnected or the tab was throttled. Optional so existing callers
   * keep working.
   */
  resyncToken?: number;
  /**
   * Fired by the manual-refresh button in the thread header. The parent
   * typically bumps the same `resyncToken` it controls — this gives the
   * user a way to force a refetch when they suspect realtime missed an
   * event (or they're impatient). Optional so existing callers keep
   * working; the button is only rendered when this is provided.
   */
  onRefresh?: () => void;
  /**
   * Desktop-only contact-panel toggle. The page owns the open/closed
   * state (it's the one that renders the sidebar), so the thread just
   * reflects it and asks the page to flip it. Both optional so existing
   * callers keep working; the toggle button only renders when
   * `onToggleContactPanel` is wired up.
   */
  contactPanelOpen?: boolean;
  onToggleContactPanel?: () => void;
  onOpenContactSidebar?: () => void;
  initialDraftText?: string | null;
}

function formatDateSeparator(
  dateStr: string,
  t: ReturnType<typeof useTranslations>
): string {
  const date = new Date(dateStr);
  if (isToday(date)) return t('today');
  if (isYesterday(date)) return t('yesterday');
  return format(date, 'dd MMMM yyyy');
}

type FlatThreadItem =
  | { type: 'date'; id: string; date: string }
  | { type: 'message'; id: string; message: Message };

const STATUS_OPTIONS: {
  label: string;
  value: ConversationStatus;
  color: string;
}[] = [
  { label: 'Open', value: 'open', color: 'text-primary' },
  { label: 'Pending', value: 'pending', color: 'text-amber-400' },
  { label: 'Closed', value: 'closed', color: 'text-muted-foreground' },
];

/**
 * WhatsApp-style doodle background applied to the chat area (both the
 * active thread and the empty state). The SVG tile lives at
 * `/public/inbox-doodle.svg`; the slate-950 colour sits underneath so
 * the doodles read as a subtle pattern rather than a stark grid.
 *
 * Defined once at module scope so the two render paths can't drift —
 * if we ever switch the asset, both spots update together.
 */
const DOODLE_BG_CLASSES =
  "bg-background bg-[url('/inbox-doodle.svg')] bg-repeat";

export function MessageThread({
  conversation,
  contact,
  messages,
  onMessagesLoaded,
  onNewMessage,
  onUpdateMessage,
  onStatusChange,
  onAssignChange,
  onBack,
  resyncToken = 0,
  onRefresh,
  contactPanelOpen,
  onToggleContactPanel,
  onOpenContactSidebar,
  initialDraftText,
}: MessageThreadProps) {
  const t = useTranslations('Inbox.messageThread');
  const tTimer = useTranslations('Inbox.sessionTimer');
  const tQuote = useTranslations('Inbox.replyQuote');

  const { user, profile, account, accountRole } = useAuth();
  const canManage = accountRole
    ? canManageLead(accountRole, conversation?.assigned_agent_id, user?.id)
    : false;
  const canClaim = accountRole
    ? canClaimLead(accountRole, conversation?.assigned_agent_id)
    : false;
  const canRelease = accountRole
    ? canReleaseLead(accountRole, conversation?.assigned_agent_id, user?.id)
    : false;
  const canSend = accountRole ? canSendMessages(accountRole) : false;
  const isViewOnly = accountRole ? canViewOnly(accountRole) : false;
  const isManager = accountRole ? canManageMembers(accountRole) : false;
  const isUnassigned = !conversation?.assigned_agent_id;
  const isAssignedToOther =
    Boolean(conversation?.assigned_agent_id) &&
    conversation?.assigned_agent_id !== user?.id &&
    !isManager;
  const { getPresence, getRow, now } = usePresence();
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [propertyShareOpen, setPropertyShareOpen] = useState(false);
  const [composerInsertText, setComposerInsertText] = useState<string | null>(
    null
  );
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [reactions, setReactions] = useState<MessageReaction[]>([]);
  const reactionsRef = useRef<MessageReaction[]>([]);
  useEffect(() => {
    reactionsRef.current = reactions;
  }, [reactions]);
  // Purely visual spin state for the manual-refresh button. The actual
  // refetch is fire-and-forget through `onRefresh` (which bumps the
  // parent's resyncToken); the 700ms spin is just feedback so the click
  // doesn't feel like a no-op. Cleared via the timer ref on unmount.
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);
  const handleRefreshClick = useCallback(() => {
    if (isRefreshing || !onRefresh) return;
    setIsRefreshing(true);
    onRefresh();
    refreshTimerRef.current = setTimeout(() => {
      setIsRefreshing(false);
      refreshTimerRef.current = null;
    }, 700);
  }, [isRefreshing, onRefresh]);
  const [replyTo, setReplyTo] = useState<ReplyDraft | null>(null);
  // Which attachment the media viewer is showing. Lives here rather than in
  // the bubble so the viewer can page through every image/video in the
  // thread (issue #373). Paired with the conversation it belongs to and read
  // back through that check below, so switching threads closes the viewer
  // without an effect racing the messages refetch.
  const [openMedia, setOpenMedia] = useState<{
    conversationId: string;
    messageId: string;
  } | null>(null);

  // Profiles are bounded by RLS to rows the current user is allowed to
  // see — today that's just the current user, but the dropdown keeps the
  // shape ready for shared-team workspaces without a refactor.
  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    supabase
      .from('profiles')
      .select('*')
      .order('full_name')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error('Failed to fetch profiles:', error);
          return;
        }
        setProfiles((data as Profile[]) ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 24-hour session timer
  const sessionInfo = useMemo(() => {
    if (!messages.length) return { expired: false, remaining: '' };

    // Find last customer message
    const lastCustomerMsg = [...messages]
      .reverse()
      .find((m) => m.sender_type === 'customer');

    if (!lastCustomerMsg)
      return { expired: true, remaining: tTimer('noCustomerMessages') };

    const hoursSince = differenceInHours(
      new Date(),
      new Date(lastCustomerMsg.created_at)
    );
    const expired = hoursSince >= 24;

    if (expired) {
      return { expired: true, remaining: tTimer('expired') };
    }

    const hoursLeft = 24 - hoursSince;
    const remaining =
      hoursLeft >= 1
        ? tTimer('xhRemaining', { hours: Math.floor(hoursLeft) })
        : tTimer('xmRemaining', { minutes: Math.floor(hoursLeft * 60) });

    return { expired, remaining };
  }, [messages, tTimer]);

  // Store latest callback in a ref so fetchMessages doesn't need to
  // depend on `onMessagesLoaded` — otherwise parent re-renders cause
  // fetchMessages to change → useEffect re-fires → refetch → realtime
  // UPDATE on conversations.unread_count → parent re-renders → LOOP.
  // The ref is written inside an effect so the mutation doesn't happen
  // during render (React 19 refs rule); consumers only read `.current`
  // inside the async fetch completion, which runs after the render.
  const onMessagesLoadedRef = useRef(onMessagesLoaded);
  useEffect(() => {
    onMessagesLoadedRef.current = onMessagesLoaded;
  });

  const conversationId = conversation?.id;
  const hasUnread = (conversation?.unread_count ?? 0) > 0;

  const mediaMessageId =
    openMedia && openMedia.conversationId === conversationId
      ? openMedia.messageId
      : null;
  const handleMediaChange = useCallback(
    (messageId: string | null) => {
      setOpenMedia(
        messageId && conversationId ? { conversationId, messageId } : null
      );
    },
    [conversationId]
  );

  // Fetch messages whenever the selected conversation changes. Kept
  // separate from the unread-reset effect so that incoming messages
  // arriving while the thread is open don't trigger a full refetch —
  // they only flip hasUnread, which only the reset effect listens to.
  useEffect(() => {
    if (!conversationId) return;

    const supabase = createClient();
    let cancelled = false;

    (async () => {
      setLoading(true);

      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });

      if (cancelled) return;

      if (error) {
        console.error('Failed to fetch messages:', error);
      } else {
        onMessagesLoadedRef.current(data ?? []);
      }

      if (!cancelled) setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
    // `resyncToken` is included so the parent can force a refetch when
    // the realtime channel reconnects or the tab regains focus —
    // realtime is best-effort and any message events sent while the WS
    // was disconnected or throttled are otherwise lost.
  }, [conversationId, resyncToken]);

  // Reactions fetch — pulls the current state from the DB. Kept separate
  // from the channel subscription below so a `resyncToken` bump just
  // refetches the rows without also tearing down and rebuilding the
  // realtime channel.
  useEffect(() => {
    if (!conversationId) {
      setReactions([]);
      return;
    }
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase
        .from('message_reactions')
        .select('*')
        .eq('conversation_id', conversationId);
      if (cancelled) return;
      if (error) {
        console.error('Failed to fetch reactions:', error);
        return;
      }
      setReactions((data as MessageReaction[]) ?? []);
    })();

    return () => {
      cancelled = true;
    };
  }, [conversationId, resyncToken]);

  // Reactions realtime subscription per conversation. Subscribing here
  // (not at the page level) keeps the channel scoped to the visible
  // conversation and avoids cross-conversation chatter on a busy inbox.
  useEffect(() => {
    if (!conversationId) return;
    const supabase = createClient();

    const channel = supabase
      .channel(
        `reactions:${conversationId}-${Math.random().toString(36).slice(2, 9)}`
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'message_reactions',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as MessageReaction;
          setReactions((prev) => {
            if (prev.some((r) => r.id === row.id)) return prev;
            // Swap any matching optimistic temp row for the real one so
            // the pill doesn't double up after a successful POST.
            const tempIdx = prev.findIndex(
              (r) =>
                r.id.startsWith('temp-') &&
                r.message_id === row.message_id &&
                r.actor_type === row.actor_type &&
                r.actor_id === row.actor_id
            );
            if (tempIdx >= 0) {
              const copy = prev.slice();
              copy[tempIdx] = row;
              return copy;
            }
            return [...prev, row];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'message_reactions',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as MessageReaction;
          setReactions((prev) => prev.map((r) => (r.id === row.id ? row : r)));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'message_reactions',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const old = payload.old as Partial<MessageReaction>;
          if (!old?.id) return;
          setReactions((prev) => prev.filter((r) => r.id !== old.id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId]);

  // Clear any in-progress reply draft when the active conversation changes —
  // a quote pulled from conversation A shouldn't bleed into conversation B.
  useEffect(() => {
    setReplyTo(null);
  }, [conversationId]);

  // Reset the server-side unread_count to 0 whenever an unread count
  // surfaces on the active conversation — covers both (a) opening a
  // conversation that had unread messages and (b) new messages arriving
  // while the user is already viewing the thread (webhook server-bumps
  // unread_count to N+1; the realtime UPDATE propagates it into the
  // client, which re-runs this effect and flips it back to 0).
  //
  // Guarding on hasUnread prevents the eq-update loop: once unread_count
  // is 0 the condition is false, so no further UPDATE is issued.
  useEffect(() => {
    if (!conversationId || !hasUnread) return;
    const supabase = createClient();
    supabase
      .from('conversations')
      .update({ unread_count: 0 })
      .eq('id', conversationId)
      .then(({ error }) => {
        if (error) console.error('Failed to reset unread_count:', error);
      });
  }, [conversationId, hasUnread]);

  const flatItems = useMemo<FlatThreadItem[]>(() => {
    const items: FlatThreadItem[] = [];
    let currentDate = '';

    for (const msg of messages) {
      const day = format(new Date(msg.created_at), 'yyyy-MM-dd');
      if (day !== currentDate) {
        currentDate = day;
        items.push({ type: 'date', id: `date-${day}`, date: msg.created_at });
      }
      items.push({ type: 'message', id: msg.id, message: msg });
    }

    return items;
  }, [messages]);

  const rowVirtualizer = useVirtualizer({
    count: flatItems.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (flatItems[index]?.type === 'date' ? 36 : 72),
    overscan: 5,
  });

  // Auto-scroll to bottom on new messages or conversation switch
  useEffect(() => {
    if (flatItems.length > 0) {
      rowVirtualizer.scrollToIndex(flatItems.length - 1, { align: 'end' });
    }
  }, [flatItems.length, rowVirtualizer, conversation?.id]);

  const handleSend = useCallback(
    async (text: string, replyToId?: string) => {
      if (!conversation) return;

      const tempId = `temp-${Date.now()}`;

      // Optimistic update — shows the message immediately with "sending" status
      const optimisticMsg: Message = {
        id: tempId,
        conversation_id: conversation.id,
        sender_type: 'agent',
        content_type: 'text',
        content_text: text,
        status: 'sending',
        created_at: new Date().toISOString(),
        reply_to_message_id: replyToId,
      };
      onNewMessage(optimisticMsg);
      setReplyTo(null);

      try {
        const res = await fetch('/api/whatsapp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversation_id: conversation.id,
            message_type: 'text',
            content_text: text,
            reply_to_message_id: replyToId,
          }),
        });

        const payload = await res.json().catch(() => ({}));

        if (!res.ok) {
          const reason = payload?.error || `HTTP ${res.status}`;
          console.error('Failed to send message:', reason);
          toast.error(t('sendFailed', { reason }));
          // Mark the optimistic bubble as failed so the user sees what happened
          onUpdateMessage(tempId, { status: 'failed' });
          return;
        }

        // Success — the realtime INSERT event will replace the temp bubble
        // with the real DB row. If realtime hasn't arrived yet, at least
        // flip status to 'sent' so the UI stops showing "sending".
        onUpdateMessage(tempId, { status: 'sent' });
        if (!conversation.assigned_agent_id && user?.id) {
          onAssignChange(conversation.id, user.id);
        }
      } catch (err) {
        console.error('Failed to send message:', err);
        const reason = err instanceof Error ? err.message : 'network error';
        toast.error(t('sendFailed', { reason }));
        onUpdateMessage(tempId, { status: 'failed' });
      }
    },
    [conversation, onAssignChange, onNewMessage, onUpdateMessage, t, user?.id]
  );

  const handleSendMedia = useCallback(
    async (payload: SendMediaPayload) => {
      if (!conversation) return;

      // Documents show their filename in our own bubble (and to the
      // recipient as the Meta caption when no caption was typed); other
      // kinds use the caption as-is. Audio carries no caption.
      const contentText =
        payload.kind === 'document'
          ? payload.caption || payload.filename || 'Document'
          : payload.caption;

      const tempId = `temp-${Date.now()}`;
      const optimisticMsg: Message = {
        id: tempId,
        conversation_id: conversation.id,
        sender_type: 'agent',
        content_type: payload.kind,
        content_text: contentText,
        media_url: payload.mediaUrl,
        status: 'sending',
        created_at: new Date().toISOString(),
        reply_to_message_id: payload.replyToId,
      };
      onNewMessage(optimisticMsg);
      setReplyTo(null);

      try {
        const res = await fetch('/api/whatsapp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversation_id: conversation.id,
            message_type: payload.kind,
            media_url: payload.mediaUrl,
            content_text: contentText,
            filename: payload.filename,
            reply_to_message_id: payload.replyToId,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          const reason = data?.error || `HTTP ${res.status}`;
          console.error('Failed to send media:', reason);
          toast.error(t('sendFailed', { reason }));
          onUpdateMessage(tempId, { status: 'failed' });
          // The upload never reached the recipient — GC the orphaned
          // object rather than leaving it in the public bucket forever.
          if (payload.path) {
            void deleteAccountMedia(CHAT_MEDIA_BUCKET, payload.path).catch(
              () => {}
            );
          }
          return;
        }

        onUpdateMessage(tempId, { status: 'sent' });
        if (!conversation.assigned_agent_id && user?.id) {
          onAssignChange(conversation.id, user.id);
        }
      } catch (err) {
        console.error('Failed to send media:', err);
        const reason = err instanceof Error ? err.message : 'network error';
        toast.error(t('sendFailed', { reason }));
        onUpdateMessage(tempId, { status: 'failed' });
        if (payload.path) {
          void deleteAccountMedia(CHAT_MEDIA_BUCKET, payload.path).catch(
            () => {}
          );
        }
      }
    },
    [conversation, onAssignChange, onNewMessage, onUpdateMessage, t, user?.id]
  );

  const handleSendInteractive = useCallback(
    async (payload: InteractiveMessagePayload, replyToId?: string) => {
      if (!conversation) return;

      const tempId = `temp-${Date.now()}`;
      // Optimistic bubble — renders the buttons/list immediately via the
      // interactive_payload, same as the persisted row will.
      const optimisticMsg: Message = {
        id: tempId,
        conversation_id: conversation.id,
        sender_type: 'agent',
        content_type: 'interactive',
        content_text: payload.body,
        interactive_payload: payload,
        status: 'sending',
        created_at: new Date().toISOString(),
        reply_to_message_id: replyToId,
      };
      onNewMessage(optimisticMsg);

      try {
        const res = await fetch('/api/whatsapp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversation_id: conversation.id,
            message_type: 'interactive',
            interactive_payload: payload,
            reply_to_message_id: replyToId,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          const reason = data?.error || `HTTP ${res.status}`;
          console.error('Failed to send interactive message:', reason);
          toast.error(t('sendFailed', { reason }));
          onUpdateMessage(tempId, { status: 'failed' });
          return;
        }

        onUpdateMessage(tempId, { status: 'sent' });
        if (!conversation.assigned_agent_id && user?.id) {
          onAssignChange(conversation.id, user.id);
        }
      } catch (err) {
        console.error('Failed to send interactive message:', err);
        const reason = err instanceof Error ? err.message : 'network error';
        toast.error(t('sendFailed', { reason }));
        onUpdateMessage(tempId, { status: 'failed' });
      }
    },
    [conversation, onAssignChange, onNewMessage, onUpdateMessage, t, user?.id]
  );

  const handleStatusChange = useCallback(
    async (status: ConversationStatus) => {
      if (!conversation) return;

      const supabase = createClient();
      await supabase
        .from('conversations')
        .update({ status })
        .eq('id', conversation.id);

      onStatusChange(conversation.id, status);
    },
    [conversation, onStatusChange]
  );

  const handleOpenTemplates = useCallback(() => {
    setTemplateModalOpen(true);
  }, []);

  const handleSendTemplate = useCallback(
    async (
      template: MessageTemplate,
      values: {
        body: string[];
        headerText?: string;
        buttonParams?: Record<number, string>;
      }
    ) => {
      if (!conversation) return;

      const renderedBody = renderTemplateBody(template.body_text, values.body);
      const tempId = `temp-${Date.now()}`;

      const optimisticMsg: Message = {
        id: tempId,
        conversation_id: conversation.id,
        sender_type: 'agent',
        content_type: 'template',
        content_text: renderedBody,
        template_name: template.name,
        status: 'sending',
        created_at: new Date().toISOString(),
      };
      onNewMessage(optimisticMsg);

      try {
        const res = await fetch('/api/whatsapp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversation_id: conversation.id,
            message_type: 'template',
            template_name: template.name,
            template_language: template.language,
            // Structured params drive the new send-builder path
            // (header media + URL button substitution). Body values
            // are mirrored under both shapes so the route can fall
            // back if the template row isn't found locally.
            template_message_params: {
              body: values.body,
              headerText: values.headerText,
              buttonParams: values.buttonParams,
            },
            template_params: values.body,
            content_text: renderedBody,
          }),
        });

        const payload = await res.json().catch(() => ({}));

        if (!res.ok) {
          const reason = payload?.error || `HTTP ${res.status}`;
          console.error('Failed to send template:', reason);
          toast.error(t('sendTemplateFailed', { reason }));
          onUpdateMessage(tempId, { status: 'failed' });
          return;
        }

        onUpdateMessage(tempId, { status: 'sent' });
        if (!conversation.assigned_agent_id && user?.id) {
          onAssignChange(conversation.id, user.id);
        }
      } catch (err) {
        console.error('Failed to send template:', err);
        const reason = err instanceof Error ? err.message : 'network error';
        toast.error(t('sendTemplateFailed', { reason }));
        onUpdateMessage(tempId, { status: 'failed' });
      }
    },
    [conversation, onAssignChange, onNewMessage, onUpdateMessage, t, user?.id]
  );

  const handleRetryMessage = useCallback(
    async (failedMsg: Message) => {
      if (
        !conversation ||
        failedMsg.content_type !== 'text' ||
        !failedMsg.content_text
      ) {
        return;
      }
      onUpdateMessage(failedMsg.id, { status: 'sending' });
      try {
        const res = await fetch('/api/whatsapp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversation_id: conversation.id,
            message_type: 'text',
            content_text: failedMsg.content_text,
            reply_to_message_id: failedMsg.reply_to_message_id,
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          const reason = payload?.error || `HTTP ${res.status}`;
          toast.error(t('sendFailed', { reason }));
          onUpdateMessage(failedMsg.id, { status: 'failed' });
          return;
        }
        onUpdateMessage(failedMsg.id, { status: 'sent' });
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'network error';
        toast.error(t('sendFailed', { reason }));
        onUpdateMessage(failedMsg.id, { status: 'failed' });
      }
    },
    [conversation, onUpdateMessage, t]
  );

  // Build a quick id → Message map so reply quotes can be rendered without
  // an extra fetch — the thread already holds the full conversation.
  const messagesById = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  // Images + videos in the thread, in order — the set the media viewer
  // pages through with ← / →.
  const mediaGallery = useMemo(() => collectMediaGallery(messages), [messages]);

  // Bucket reactions by their target message_id for O(1) per-bubble lookup.
  const reactionsByMessageId = useMemo(() => {
    const map = new Map<string, MessageReaction[]>();
    for (const r of reactions) {
      const bucket = map.get(r.message_id);
      if (bucket) bucket.push(r);
      else map.set(r.message_id, [r]);
    }
    return map;
  }, [reactions]);

  const contactDisplayName =
    contact?.name || (contact ? contactHandle(contact) : '') || t('customer');

  // Author label for a quoted message: "You" when we sent the parent,
  // contact name when the customer sent it.
  const authorLabelFor = useCallback(
    (m: Message): string => {
      const isAgentMsg = m.sender_type === 'agent' || m.sender_type === 'bot';
      return isAgentMsg ? 'You' : contactDisplayName;
    },
    [contactDisplayName]
  );

  const handleStartReply = useCallback(
    (msg: Message) => {
      setReplyTo({
        id: msg.id,
        authorLabel: authorLabelFor(msg),
        preview: buildReplyPreview(msg, tQuote),
      });
    },
    [authorLabelFor, tQuote]
  );

  // Single reaction-set primitive. emoji === "" removes; otherwise adds/swaps.
  // The "toggle" semantic (pill click) is computed at the call site where the
  // current reactions for the bubble are already in scope — keeps this
  // function dependency-free w.r.t. the reaction list.
  const postReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!user?.id || !conversation) {
        console.warn('[reactions] missing user or conversation');
        return;
      }
      if (messageId.startsWith('temp-')) {
        toast.error(t('waitForSending'));
        return;
      }

      const convId = conversation.id;
      const userId = user.id;
      const priorReactions = reactionsRef.current;
      const prevOwn = priorReactions.find(
        (r) =>
          r.message_id === messageId &&
          r.actor_type === 'agent' &&
          r.actor_id === userId
      );
      const optimisticId = `temp-${Date.now()}`;

      setReactions((prev) => {
        const own = prev.find(
          (r) =>
            r.message_id === messageId &&
            r.actor_type === 'agent' &&
            r.actor_id === userId
        );
        if (emoji === '') return own ? prev.filter((r) => r !== own) : prev;
        if (own) return prev.map((r) => (r === own ? { ...own, emoji } : r));
        return [
          ...prev,
          {
            id: optimisticId,
            message_id: messageId,
            conversation_id: convId,
            actor_type: 'agent',
            actor_id: userId,
            emoji,
            created_at: new Date().toISOString(),
          },
        ];
      });

      try {
        const res = await fetch('/api/whatsapp/react', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message_id: messageId, emoji }),
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          throw new Error(payload?.error || `HTTP ${res.status}`);
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'network error';
        toast.error(t('reactionFailed', { reason }));
        setReactions((curr) => {
          const withoutOptimistic = curr.filter(
            (r) =>
              !(
                r.message_id === messageId &&
                r.actor_type === 'agent' &&
                r.actor_id === userId
              )
          );
          return prevOwn ? [...withoutOptimistic, prevOwn] : withoutOptimistic;
        });
      }
    },
    [conversation, user?.id, t]
  );

  const handleAssignChange = useCallback(
    async (agentId: string | null) => {
      if (!conversation || !canSend) return;

      // Agents cannot reassign leads to arbitrary teammates
      if (!isManager && agentId !== null && agentId !== user?.id) {
        toast.error(t('onlyManagersCanReassign'));
        return;
      }

      const supabase = createClient();
      const prevAgentId = conversation.assigned_agent_id;

      let query = supabase
        .from('conversations')
        .update({ assigned_agent_id: agentId })
        .eq('id', conversation.id);

      // If claiming an unassigned lead, atomically ensure it wasn't already claimed by another agent
      if (!prevAgentId && agentId === user?.id) {
        query = query.is('assigned_agent_id', null);
      }

      const { data, error } = await query.select('id, assigned_agent_id');

      if (error) {
        console.error('Failed to update assignment:', error);
        toast.error(t('assignmentUpdateFailed'));
        return;
      }

      if (
        !prevAgentId &&
        agentId === user?.id &&
        (!data || data.length === 0)
      ) {
        toast.error(t('leadAlreadyClaimed'));
        onRefresh?.();
        return;
      }

      // Enrich assignment_history reason from generic DB trigger value to 'claim', 'release_pool', or 'manual_reassign'
      if (conversation.contact_id && agentId !== prevAgentId) {
        const reason =
          agentId && agentId === user?.id
            ? 'claim'
            : !agentId
              ? 'release_pool'
              : 'manual_reassign';

        let queryHistory = supabase
          .from('assignment_history')
          .select('id')
          .eq('contact_id', conversation.contact_id);

        if (agentId) {
          queryHistory = queryHistory.eq('to_agent_id', agentId);
        } else {
          queryHistory = queryHistory.is('to_agent_id', null);
        }

        const { data: recent } = await queryHistory
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (recent) {
          await supabase
            .from('assignment_history')
            .update({ reason })
            .eq('id', recent.id);
        }
      }

      onAssignChange(conversation.id, agentId);
      if (agentId && agentId !== prevAgentId) {
        void fetch(`/api/conversations/${conversation.id}/assigned`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            previous_agent_id: prevAgentId ?? null,
            next_agent_id: agentId,
          }),
        }).catch(() => {});
      }
      if (agentId && agentId === user?.id) {
        toast.success(t('leadClaimed'));
      } else if (!agentId) {
        toast.success(t('leadReleased'));
      }
    },
    [conversation, canSend, isManager, onAssignChange, onRefresh, user?.id, t]
  );

  const handleClaimLead = useCallback(() => {
    if (!canClaim || !user?.id) return;
    void handleAssignChange(user.id);
  }, [canClaim, handleAssignChange, user?.id]);

  // Empty state — same WhatsApp-style doodle background as the active
  // thread below, so swapping between empty/selected doesn't change the
  // pattern under the user's eye.
  if (!conversation || !contact) {
    return (
      <div
        className={cn(
          'flex flex-1 flex-col items-center justify-center',
          DOODLE_BG_CLASSES
        )}
      >
        <EmptyIllustration variant="inbox-empty" className="h-24 md:h-28" />
        <h3 className="text-muted-foreground mt-3 text-sm font-medium">
          {t('selectConversation')}
        </h3>
        <p className="text-muted-foreground mt-1 text-xs">
          {t('selectConversationHint')}
        </p>
      </div>
    );
  }

  const displayName = contact.name || contactHandle(contact);
  const currentStatus = STATUS_OPTIONS.find(
    (s) => s.value === conversation.status
  );
  const assignedAgentId = conversation.assigned_agent_id ?? null;
  const currentAssignee = profiles.find((p) => p.user_id === assignedAgentId);
  const assignLabel = assignedAgentId
    ? (currentAssignee?.full_name ?? t('assigned'))
    : t('assign');

  return (
    // `min-w-0` is load-bearing: the page already puts min-w-0 on the
    // thread's flex *wrapper* (issue #165), but this root keeps the
    // default `min-width: auto`, so a single wide message (long unbroken
    // URL/word) expands the whole thread past its flex share and the chat
    // paints on top of the contact sidebar at lg+ — outgoing bubbles get
    // clipped and the hover toolbar overlaps the Tags panel. Letting the
    // root shrink lets the bubbles' break-words / max-w caps apply.
    // Issue #257.
    <div
      className={cn('flex min-h-0 min-w-0 flex-1 flex-col', DOODLE_BG_CLASSES)}
    >
      {/* Header — solid card surface sits on top of the doodle so the
          name/avatar/dropdowns stay legible. */}
      <div className="border-border bg-card flex items-center justify-between gap-2 border-b px-2.5 py-2.5 sm:px-4 sm:py-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5">
          {/* Back-to-list button — mobile only. Hidden on lg+ where the
              conversation list is always visible next to the thread. */}
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t('backToConversations')}
              className="text-muted-foreground hover:bg-muted hover:text-foreground flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-md lg:hidden"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div
            onClick={onOpenContactSidebar}
            className={cn(
              'flex min-w-0 flex-1 items-center gap-2 overflow-hidden',
              onOpenContactSidebar &&
                'cursor-pointer transition-opacity hover:opacity-80'
            )}
            title={contact ? 'View contact details' : undefined}
          >
            <div className="bg-muted text-foreground flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-sm font-medium">
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1 overflow-hidden">
              <div className="flex min-w-0 items-center gap-1.5">
                <h2 className="text-foreground truncate text-sm font-semibold">
                  {displayName}
                </h2>
              </div>
              <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                <p className="text-muted-foreground min-w-0 truncate text-[11px] sm:text-xs">
                  {contactHandle(contact)}
                </p>
                {sessionInfo.remaining && (
                  <Badge
                    variant="outline"
                    className={cn(
                      'border-border h-4 shrink-0 gap-0.5 px-1 py-0 text-[9px] font-medium md:hidden',
                      sessionInfo.expired
                        ? 'border-red-500/30 bg-red-500/10 text-red-500 dark:text-red-400'
                        : 'border-primary/30 bg-primary/10 text-primary'
                    )}
                  >
                    <Clock className="h-2.5 w-2.5" />
                    <span>
                      {sessionInfo.expired
                        ? tTimer('expired')
                        : sessionInfo.remaining.replace(/\s*remaining/i, '')}
                    </span>
                  </Badge>
                )}
                {conversation.first_unanswered_at && (
                  <span className="shrink-0 md:hidden">
                    <SlaBadge
                      firstUnansweredAt={conversation.first_unanswered_at}
                      className="h-3.5 px-1 py-0 text-[9px]"
                    />
                  </span>
                )}
              </div>
            </div>
          </div>
          {/* Session timer badge — wide desktop only (2xl+ to keep 3-pane header uncrowded) */}
          <Badge
            variant="outline"
            className={cn(
              'border-border ml-1 hidden shrink-0 gap-1 text-[10px] 2xl:inline-flex',
              sessionInfo.expired ? 'text-red-400' : 'text-primary'
            )}
          >
            <Clock className="h-3 w-3" />
            {sessionInfo.remaining}
          </Badge>
          {conversation.first_unanswered_at && (
            <SlaBadge
              firstUnansweredAt={conversation.first_unanswered_at}
              className="ml-1 hidden shrink-0 px-2 py-0.5 text-[10px] 2xl:inline-flex"
            />
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {/* Contact-sidebar trigger — mobile & tablet only.
              Opens the slide-over Sheet with full contact details,
              notes, deals, and real-estate qualification. */}
          {onOpenContactSidebar && (
            <button
              type="button"
              onClick={onOpenContactSidebar}
              aria-label="View contact details"
              title="View contact details"
              className="hover:bg-muted text-muted-foreground hover:text-foreground flex h-11 w-11 items-center justify-center rounded-md transition-colors sm:h-9 sm:w-9 lg:hidden"
            >
              <User className="h-4 w-4" />
            </button>
          )}

          {/* Contact-panel toggle — desktop only. */}
          {onToggleContactPanel && (
            <button
              type="button"
              onClick={onToggleContactPanel}
              aria-label={
                contactPanelOpen ? t('hideContactPanel') : t('showContactPanel')
              }
              title={contactPanelOpen ? t('hideContact') : t('showContact')}
              aria-pressed={contactPanelOpen}
              className={cn(
                'hover:bg-muted hover:text-foreground hidden h-7 w-7 items-center justify-center rounded-md transition-colors lg:inline-flex',
                contactPanelOpen ? 'text-primary' : 'text-muted-foreground'
              )}
            >
              {contactPanelOpen ? (
                <PanelRightClose className="h-4 w-4" />
              ) : (
                <PanelRightOpen className="h-4 w-4" />
              )}
            </button>
          )}

          {/* Manual refresh — hidden on mobile to conserve header space */}
          {onRefresh && (
            <button
              type="button"
              onClick={handleRefreshClick}
              disabled={isRefreshing}
              aria-label={t('refreshConversation')}
              title={t('refresh')}
              className={cn(
                'text-muted-foreground hover:bg-muted hover:text-foreground hidden h-7 w-7 items-center justify-center rounded-md transition-colors disabled:opacity-60 sm:inline-flex'
              )}
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')}
              />
            </button>
          )}

          {/* Status dropdown */}
          {canManage ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  'hover:bg-muted inline-flex min-h-11 items-center justify-center gap-1 rounded-md px-2 text-xs sm:h-7 sm:min-h-0',
                  currentStatus?.color ?? 'text-muted-foreground'
                )}
              >
                <span>
                  {currentStatus
                    ? t(`status${currentStatus.label}`)
                    : t('status')}
                </span>
                <ChevronDown className="h-3 w-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="border-border bg-popover"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <DropdownMenuItem
                    key={opt.value}
                    onClick={() => handleStatusChange(opt.value)}
                    className={cn('text-sm', opt.color)}
                  >
                    {t(`status${opt.label}`)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <div
              className={cn(
                'border-border/40 inline-flex h-7 cursor-not-allowed items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-medium opacity-75',
                currentStatus?.color ?? 'text-muted-foreground'
              )}
              title={t('unassignedLockedStatusTooltip')}
            >
              <Lock className="h-3 w-3" />
              <span>
                {currentStatus
                  ? t(`status${currentStatus.label}`)
                  : t('status')}
              </span>
            </div>
          )}

          {/* Claim Lead Button (Lead Pond Speed-to-Lead) */}
          {isUnassigned && canClaim && user?.id && (
            <Button
              type="button"
              size="sm"
              variant="default"
              onClick={handleClaimLead}
              className="h-7 cursor-pointer gap-1 bg-amber-500 px-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-600 sm:px-2.5 dark:bg-amber-600 dark:hover:bg-amber-500"
              title={t('claimLeadTooltip')}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('claimLead')}</span>
            </Button>
          )}

          {/* Manager: Full Assign / Reassign dropdown for lead distribution */}
          {isManager && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  'hover:bg-muted inline-flex h-7 items-center justify-center gap-1 rounded-md px-1.5 text-xs sm:px-2',
                  assignedAgentId ? 'text-primary' : 'text-muted-foreground'
                )}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span className="hidden 2xl:inline">{assignLabel}</span>
                <ChevronDown className="h-3 w-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="border-border bg-popover"
              >
                {profiles.length === 0 ? (
                  <DropdownMenuItem
                    disabled
                    className="text-muted-foreground text-sm"
                  >
                    {t('noTeammates')}
                  </DropdownMenuItem>
                ) : (
                  profiles.map((p) => {
                    const isSelected = p.user_id === assignedAgentId;
                    const presence = getPresence(p.user_id);
                    return (
                      <DropdownMenuItem
                        key={p.id}
                        onClick={() => handleAssignChange(p.user_id)}
                        className={cn(
                          'text-sm',
                          isSelected
                            ? 'text-primary'
                            : 'text-popover-foreground'
                        )}
                      >
                        <PresenceDot
                          status={presence}
                          label={presenceLabel(
                            presence,
                            getRow(p.user_id)?.last_seen_at ?? null,
                            now
                          )}
                          className="mr-2"
                        />
                        <span className="flex-1">
                          {p.full_name}
                          {p.user_id === user?.id ? t('me') : ''}
                        </span>
                        {isSelected && <Check className="ml-2 h-3 w-3" />}
                      </DropdownMenuItem>
                    );
                  })
                )}
                {assignedAgentId && (
                  <>
                    <DropdownMenuSeparator className="bg-border" />
                    <DropdownMenuItem
                      onClick={() => handleAssignChange(null)}
                      className="text-muted-foreground text-sm"
                    >
                      {t('unassign')}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Agent: Assigned to You with single controlled action to Release to Pool */}
          {!isManager && canRelease && (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={t('assignedToYou')}
                className="hover:bg-primary/15 bg-primary/10 text-primary inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-md px-2 text-xs font-medium transition-colors sm:h-7 sm:min-h-0"
                title={t('assignedToYouTooltip')}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('assignedToYou')}</span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="border-border bg-popover"
              >
                <DropdownMenuItem
                  onClick={() => handleAssignChange(null)}
                  className="text-muted-foreground hover:text-destructive cursor-pointer gap-2 text-xs"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>{t('releaseToPool')}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Read-only assignee indicator when assigned to another agent */}
          {!isManager && isAssignedToOther && (
            <div
              className="text-muted-foreground bg-muted/40 border-border/40 inline-flex h-7 items-center justify-center gap-1 rounded-md border px-1.5 text-xs sm:px-2"
              title={t('assignedToOther', { agent: assignLabel })}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{assignLabel}</span>
            </div>
          )}
        </div>
      </div>

      {/* Messages Area */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="border-primary h-5 w-5 animate-spin rounded-full border-2 border-t-transparent" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12">
            <p className="text-muted-foreground text-sm">
              {t('noMessagesYet')}
            </p>
            <p className="text-muted-foreground text-xs">
              {t('sendTemplateHint')}
            </p>
          </div>
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const item = flatItems[virtualRow.index];
              if (!item) return null;

              if (item.type === 'date') {
                return (
                  <div
                    key={virtualRow.key}
                    data-index={virtualRow.index}
                    ref={rowVirtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className="py-2"
                  >
                    <div className="flex items-center justify-center">
                      <span className="bg-muted text-muted-foreground rounded-full px-3 py-1 text-[10px] font-medium">
                        {formatDateSeparator(item.date, t)}
                      </span>
                    </div>
                  </div>
                );
              }

              const msg = item.message;
              const parent = msg.reply_to_message_id
                ? messagesById.get(msg.reply_to_message_id)
                : null;
              const reply = parent
                ? {
                    authorLabel:
                      parent.sender_type === 'agent' ||
                      parent.sender_type === 'bot'
                        ? t('me')
                        : contact?.name || contact?.phone || t('unknown'),
                    preview: buildReplyPreview(parent, tQuote),
                  }
                : null;
              const msgReactions = reactionsByMessageId.get(msg.id);
              // Toggle is computed at the call site — `msgReactions`
              // and `user?.id` are already in scope, no extra hook.
              const handlePillToggle = (emoji: string) => {
                const own = msgReactions?.find(
                  (r) => r.actor_type === 'agent' && r.actor_id === user?.id
                );
                const next = own?.emoji === emoji ? '' : emoji;
                void postReaction(msg.id, next);
              };

              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className="py-1"
                >
                  <MessageActions
                    message={msg}
                    canInteract={canManage}
                    onReply={() => handleStartReply(msg)}
                    onReact={(emoji) => {
                      if (emoji) void postReaction(msg.id, emoji);
                    }}
                  >
                    <MessageBubble
                      message={msg}
                      reply={reply}
                      reactions={msgReactions}
                      currentUserId={user?.id}
                      onToggleReaction={
                        canManage ? handlePillToggle : undefined
                      }
                      onOpenMedia={handleMediaChange}
                      onRetryFailed={canManage ? handleRetryMessage : undefined}
                      onOpenTemplates={
                        canManage ? handleOpenTemplates : undefined
                      }
                    />
                  </MessageActions>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* AI auto-reply banner — take over an active bot, or resume it
          after a handoff. Renders nothing unless the account has
          auto-reply configured. */}
      <AiThreadBanner
        conversationId={conversation.id}
        disabled={conversation.ai_autoreply_disabled ?? false}
        handoffSummary={conversation.ai_handoff_summary}
        assignedAgentId={assignedAgentId}
        currentUserId={user?.id}
        onChange={(patch) => {
          if ('assigned_agent_id' in patch) {
            onAssignChange(conversation.id, patch.assigned_agent_id ?? null);
          }
        }}
      />

      {/* Composer */}
      <MessageComposer
        conversationId={conversation.id}
        sessionExpired={sessionInfo.expired}
        onSend={handleSend}
        onSendMedia={handleSendMedia}
        onSendInteractive={handleSendInteractive}
        onOpenTemplates={handleOpenTemplates}
        onOpenPropertyShare={() => {
          setComposerInsertText(null);
          setPropertyShareOpen(true);
        }}
        replyTo={replyTo}
        onClearReply={() => setReplyTo(null)}
        initialText={composerInsertText ?? initialDraftText}
        claimRequired={canSend && !canManage && isUnassigned}
        lockedReason={
          isViewOnly
            ? undefined
            : isAssignedToOther
              ? t('assignedToOther', { agent: assignLabel })
              : undefined
        }
        onClaimLead={canClaim ? handleClaimLead : undefined}
        quickReplyVars={{
          agentName: profile?.full_name || user?.email?.split('@')[0],
          contactName: contact?.name || undefined,
          agencyName: account?.name || undefined,
          reraPortalUrl:
            typeof account?.settings?.rera_portal_url === 'string'
              ? account.settings.rera_portal_url
              : undefined,
        }}
      />

      <InboxPropertyShareSheet
        open={propertyShareOpen}
        onOpenChange={setPropertyShareOpen}
        contact={contact}
        sessionExpired={sessionInfo.expired}
        onInsertText={(msg) => setComposerInsertText(msg)}
        onSendText={(msg) => void handleSend(msg)}
        onSendMedia={(payload) => void handleSendMedia(payload)}
      />

      <TemplatePicker
        open={templateModalOpen}
        onOpenChange={setTemplateModalOpen}
        onSelect={handleSendTemplate}
        prefillContext={{
          contactName: contact?.name,
          location: (
            contact as {
              lead_details?: {
                location_preference?: string | null;
                budget_max?: number | null;
              } | null;
            } | null
          )?.lead_details?.location_preference,
          price:
            (
              contact as {
                lead_details?: {
                  budget_max?: number | null;
                } | null;
              } | null
            )?.lead_details?.budget_max != null
              ? formatINR(
                  (
                    contact as {
                      lead_details?: { budget_max?: number | null } | null;
                    }
                  ).lead_details!.budget_max!
                )
              : null,
        }}
      />

      {/* Full-size viewer for the thread's images/videos. Renders nothing
          until a bubble opens it. */}
      <MediaLightbox
        items={mediaGallery}
        activeId={mediaMessageId}
        onActiveIdChange={handleMediaChange}
        contactLabel={contactDisplayName}
      />
    </div>
  );
}
