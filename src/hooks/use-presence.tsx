'use client';

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import {
  derivePresence,
  HEARTBEAT_MS,
  IDLE_AFTER_MS,
  type PresenceRow,
  type PresenceStatus,
  type StoredPresence,
} from '@/lib/presence';

const DB_SYNC_INTERVAL_MS = 5 * 60_000;
const RE_DERIVE_MS = 15_000;

export type PresenceMap = Map<string, PresenceRow>;

export interface UsePresenceResult {
  /** Derived status for one member (defaults to offline if unseen). */
  getPresence: (userId: string) => PresenceStatus;
  /** Raw row for tooltips ("last seen …"). */
  getRow: (userId: string) => PresenceRow | undefined;
  /**
   * The clock value the hook is currently deriving against. Pass this
   * to `presenceLabel` / `formatLastSeen` so labels stay in lockstep
   * with the dots (both advance on the same ~15s re-derive tick).
   */
  now: number;
}

const defaultPresenceResult: UsePresenceResult = {
  getPresence: () => 'offline',
  getRow: () => undefined,
  now: Date.now(),
};

const PresenceContext = createContext<UsePresenceResult>(defaultPresenceResult);

/**
 * PresenceProvider — mounts ONCE in the dashboard shell.
 *
 * Subscribes to the in-memory Realtime presence channel (`presence:${accountId}`)
 * to both broadcast this user's activity and listen to teammates' presences without
 * channel collisions ("cannot add presence callbacks after subscribe()").
 */
export function PresenceProvider({ children }: { children: ReactNode }) {
  const { accountId, user } = useAuth();
  const [rows, setRows] = useState<PresenceMap>(() => new Map());
  const [now, setNow] = useState(() => Date.now());

  const lastActivityRef = useRef<number>(0);
  const lastStatusRef = useRef<StoredPresence>('online');

  useEffect(() => {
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

    const applyRow = (row: {
      user_id: string;
      status: StoredPresence;
      last_seen_at: string;
    }) => {
      setRows((prev) => {
        const next = new Map(prev);
        const existing = next.get(row.user_id);
        if (
          !existing ||
          new Date(row.last_seen_at) >= new Date(existing.last_seen_at)
        ) {
          next.set(row.user_id, {
            status: row.status,
            last_seen_at: row.last_seen_at,
          });
        }
        return next;
      });
    };

    // Attach listeners BEFORE calling subscribe()
    const channel: RealtimeChannel = supabase
      .channel(`presence:${accountId}`, {
        config: { presence: { key: user.id } },
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{
          user_id?: string;
          status?: StoredPresence;
          last_seen_at?: string;
        }>();

        setRows((prev) => {
          const next = new Map(prev);
          for (const key of Object.keys(state)) {
            const presences = state[key];
            if (presences && presences.length > 0) {
              const latest = presences[presences.length - 1];
              const userId = latest.user_id || key;
              if (latest.status && latest.last_seen_at) {
                const existing = next.get(userId);
                if (
                  !existing ||
                  new Date(latest.last_seen_at) >=
                    new Date(existing.last_seen_at)
                ) {
                  next.set(userId, {
                    status: latest.status,
                    last_seen_at: latest.last_seen_at,
                  });
                }
              }
            }
          }
          return next;
        });
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }) => {
        for (const p of newPresences as Array<{
          user_id?: string;
          status?: StoredPresence;
          last_seen_at?: string;
        }>) {
          if (p?.status && p?.last_seen_at) {
            applyRow({
              user_id: p.user_id || key,
              status: p.status,
              last_seen_at: p.last_seen_at,
            });
          }
        }
      });

    const syncToDatabase = async (status: StoredPresence) => {
      if (cancelled) return;
      lastDbSyncAt = Date.now();
      const { error } = await supabase.rpc('sync_profile_data', {
        p_status: status,
      });
      if (error && !cancelled) {
        console.warn(
          '[PresenceProvider] sync_profile_data failed:',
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
      const t = Date.now();
      if (t - lastBeatAt < 1_000) return;
      lastBeatAt = t;

      const status = currentStatus();
      const statusChanged = status !== lastStatusRef.current;
      lastStatusRef.current = status;

      void trackPresence(status);

      if (statusChanged || t - lastDbSyncAt >= DB_SYNC_INTERVAL_MS) {
        void syncToDatabase(status);
      }
    };

    channel.subscribe(async (subStatus) => {
      if (subStatus === 'SUBSCRIBED' && !cancelled) {
        const initialStatus = currentStatus();
        lastStatusRef.current = initialStatus;
        await trackPresence(initialStatus);
        void syncToDatabase(initialStatus);
      }
    });

    // Snapshot from database for cold starts and offline members
    supabase
      .from('member_presence')
      .select('user_id, status, last_seen_at')
      .eq('account_id', accountId)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error('[usePresence] initial fetch error:', error.message);
          return;
        }
        setRows((prev) => {
          const next = new Map(prev);
          for (const r of data ?? []) {
            const userId = r.user_id as string;
            const incoming: PresenceRow = {
              status: r.status as StoredPresence,
              last_seen_at: r.last_seen_at as string,
            };
            const existing = next.get(userId);
            if (
              !existing ||
              new Date(incoming.last_seen_at) >= new Date(existing.last_seen_at)
            ) {
              next.set(userId, incoming);
            }
          }
          return next;
        });
      });

    const activityEvents: (keyof DocumentEventMap)[] = [
      'mousemove',
      'keydown',
      'pointerdown',
      'scroll',
    ];
    activityEvents.forEach((e) =>
      document.addEventListener(e, markActive, { passive: true })
    );

    const onReturn = () => {
      if (!document.hidden) markActive();
      void beat();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);

    const heartbeatInterval = setInterval(() => void beat(), HEARTBEAT_MS);
    const tick = setInterval(() => setNow(Date.now()), RE_DERIVE_MS);

    return () => {
      cancelled = true;
      clearInterval(heartbeatInterval);
      clearInterval(tick);
      activityEvents.forEach((e) =>
        document.removeEventListener(e, markActive)
      );
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
      void channel.untrack();
      supabase.removeChannel(channel);
    };
  }, [accountId, user?.id]);

  const getRow = useCallback(
    (userId: string): PresenceRow | undefined => rows.get(userId),
    [rows]
  );

  const getPresence = useCallback(
    (userId: string): PresenceStatus => {
      const row = rows.get(userId);
      return derivePresence(row?.status, row?.last_seen_at, now);
    },
    [rows, now]
  );

  return (
    <PresenceContext.Provider value={{ getPresence, getRow, now }}>
      {children}
    </PresenceContext.Provider>
  );
}

/**
 * Hook to read live presence of team members.
 */
export function usePresence(enabled = true): UsePresenceResult {
  const ctx = useContext(PresenceContext);
  if (!enabled) return defaultPresenceResult;
  return ctx;
}
