'use client';

import { useCallback, useEffect, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import {
  derivePresence,
  type PresenceRow,
  type PresenceStatus,
  type StoredPresence,
} from '@/lib/presence';

// How often the viewer re-derives presence locally. The online→offline
// transition fires NO database event (it's just the clock passing the
// staleness threshold), so without this tick a member who closes their
// tab would appear online forever. ~15s keeps "offline" responsive
// without busy-spinning.
const RE_DERIVE_MS = 15_000;

type PresenceMap = Map<string, PresenceRow>;

interface UsePresenceResult {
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

/**
 * Live presence for every member of the caller's account.
 * Reads the `member_presence` table on mount for the initial snapshot,
 * subscribes to in-memory Realtime presence channel to track active teammates
 * with zero database write load/CDC storm, and re-derives "offline" on a local timer.
 *
 * Account comes from useAuth; pass `enabled: false` to opt a consumer
 * out (e.g. while a parent sheet is closed).
 */
export function usePresence(enabled = true): UsePresenceResult {
  const { accountId } = useAuth();

  // Presence rows keyed by user_id, held in immutable state — each
  // update replaces the Map so React renders and the derived getters
  // recompute. No ref/version dance needed.
  const [rows, setRows] = useState<PresenceMap>(() => new Map());

  // `now` ticks so derivePresence re-evaluates staleness over time.
  const [now, setNow] = useState(() => Date.now());

  const active = enabled && !!accountId;

  useEffect(() => {
    if (!active || !accountId) return;

    const supabase = createClient();
    let cancelled = false;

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

    // Subscribe to in-memory Realtime channel for live presence tracking.
    // This avoids Postgres CDC broadcasts while keeping presence immediate.
    const channel: RealtimeChannel = supabase
      .channel(`presence:${accountId}`, {
        config: { presence: { key: accountId } },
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
      })
      .subscribe();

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
            // In-memory or fresher event wins over staler snapshot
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

    const tick = setInterval(() => setNow(Date.now()), RE_DERIVE_MS);

    return () => {
      cancelled = true;
      clearInterval(tick);
      supabase.removeChannel(channel);
    };
  }, [active, accountId]);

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

  return { getPresence, getRow, now };
}
