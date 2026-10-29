'use client';

import { useEffect, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import {
  HEARTBEAT_MS,
  IDLE_AFTER_MS,
  type StoredPresence,
} from '@/lib/presence';

// Slow database sync interval (5 minutes) so the member_presence row
// in Postgres is kept reasonably fresh for cold-start viewers without
// thrashing database writes.
const DB_SYNC_INTERVAL_MS = 5 * 60_000;

/**
 * PresenceHeartbeat — headless. Mount ONCE per signed-in dashboard tab
 * (in the dashboard shell, below the auth gate).
 *
 * Tracks this tab's live presence via Supabase Realtime in-memory presence
 * channels (zero DB I/O, zero CDC broadcasts) roughly every HEARTBEAT_MS.
 *
 * Writes to PostgreSQL `member_presence` via `sync_profile_data` only on
 * state transitions (online <-> away) and on a slow 5-minute fallback interval.
 */
export function PresenceHeartbeat() {
  const { accountId, user } = useAuth();

  // 0 = "never recorded"; set on mount so we don't read the clock during
  // render (impure). Until the effect runs the tab counts as active.
  const lastActivityRef = useRef<number>(0);
  const lastStatusRef = useRef<StoredPresence>('online');

  useEffect(() => {
    // Hold off until the account and user are known.
    if (!accountId || !user?.id) return;

    const supabase = createClient();
    let cancelled = false;
    let lastBeatAt = 0;
    let lastDbSyncAt = 0;
    lastActivityRef.current = Date.now();

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const currentStatus = (): StoredPresence => {
      if (typeof document !== 'undefined' && document.hidden) return 'away';
      if (Date.now() - lastActivityRef.current > IDLE_AFTER_MS) return 'away';
      return 'online';
    };

    // Supabase in-memory Realtime presence channel.
    // Tracking this tab via WebSocket broadcasts to connected teammates
    // without executing any Postgres writes or emitting CDC events.
    const channel: RealtimeChannel = supabase.channel(`presence:${accountId}`, {
      config: { presence: { key: user.id } },
    });

    const syncToDatabase = async (status: StoredPresence) => {
      if (cancelled) return;
      lastDbSyncAt = Date.now();
      const { error } = await supabase.rpc('sync_profile_data', {
        p_status: status,
      });
      if (error && !cancelled) {
        // Non-fatal: presence is best-effort.
        console.warn(
          '[PresenceHeartbeat] sync_profile_data failed:',
          error.message
        );
      }
    };

    const trackPresence = async (status: StoredPresence) => {
      try {
        await channel.track({
          user_id: user.id,
          status,
          last_seen_at: new Date().toISOString(),
        });
      } catch {
        // Ephemeral presence tracking is best-effort.
      }
    };

    const beat = async () => {
      if (cancelled) return;
      // Coalesce bursts
      const t = Date.now();
      if (t - lastBeatAt < 1_000) return;
      lastBeatAt = t;

      const status = currentStatus();
      const statusChanged = status !== lastStatusRef.current;
      lastStatusRef.current = status;

      // Broadcast in-memory to teammates
      void trackPresence(status);

      // Write to PostgreSQL only on status change (e.g. online <-> away)
      // or if the slow DB interval (5 mins) has elapsed.
      if (statusChanged || t - lastDbSyncAt >= DB_SYNC_INTERVAL_MS) {
        void syncToDatabase(status);
      }
    };

    channel.subscribe(async (subStatus) => {
      if (subStatus === 'SUBSCRIBED' && !cancelled) {
        const initialStatus = currentStatus();
        lastStatusRef.current = initialStatus;
        await trackPresence(initialStatus);
        // Initial DB write to ensure member_presence has a record
        void syncToDatabase(initialStatus);
      }
    });

    // Activity listeners. `passive` so we never block scroll/input.
    const activityEvents: (keyof DocumentEventMap)[] = [
      'mousemove',
      'keydown',
      'pointerdown',
      'scroll',
    ];
    activityEvents.forEach((e) =>
      document.addEventListener(e, markActive, { passive: true })
    );

    // Returning to the tab should beat immediately so a member flips
    // back to online without a 30s wait.
    const onReturn = () => {
      if (!document.hidden) markActive();
      void beat();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);

    const interval = setInterval(() => void beat(), HEARTBEAT_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
      activityEvents.forEach((e) =>
        document.removeEventListener(e, markActive)
      );
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
      void channel.untrack();
      supabase.removeChannel(channel);
    };
  }, [accountId, user?.id]);

  return null;
}
