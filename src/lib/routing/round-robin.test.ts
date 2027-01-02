import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveRoundRobinAgent } from './round-robin';

function makeMockDb(opts: {
  contact?: Record<string, unknown> | null;
  rules?: Array<Record<string, unknown>>;
  profiles?: Array<{
    user_id: string;
    is_available?: boolean;
    account_role?: string;
  }>;
  counts?: Record<string, number>;
}) {
  const orderCalls: Array<{ col: string; ascending?: boolean }> = [];
  const convAccountFilters: Array<unknown> = [];

  const db = {
    from: vi.fn().mockImplementation((table: string) => {
      const filters: Record<string, unknown> = {};
      const builder: Record<string, unknown> = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn((col: string, val: unknown) => {
          filters[col] = val;
          if (table === 'conversations' && col === 'account_id') {
            convAccountFilters.push(val);
          }
          return builder;
        }),
        order: vi.fn((col: string, dir?: { ascending?: boolean }) => {
          orderCalls.push({ col, ascending: dir?.ascending });
          return builder;
        }),
        maybeSingle: vi.fn(async () => {
          if (table === 'contacts') {
            return { data: opts.contact ?? null, error: null };
          }
          if (table === 'profiles') {
            const uid = filters.user_id as string;
            const found = (opts.profiles ?? []).find((p) => p.user_id === uid);
            return { data: found ?? null, error: null };
          }
          return { data: null, error: null };
        }),
        then: (
          resolve: (v: {
            data: unknown;
            count?: number;
            error: null;
          }) => unknown
        ) => {
          if (table === 'lead_routing_rules') {
            const sorted = [...(opts.rules ?? [])].sort((a, b) => {
              const asc = orderCalls.at(-1)?.ascending ?? true;
              const pa = Number(a.priority ?? 0);
              const pb = Number(b.priority ?? 0);
              return asc ? pa - pb : pb - pa;
            });
            return resolve({ data: sorted, error: null });
          }
          if (table === 'profiles') {
            const role = filters.account_role;
            const availableOnly = filters.is_available === true;
            const matched = (opts.profiles ?? []).filter((p) => {
              if (role && p.account_role && p.account_role !== role) {
                return false;
              }
              if (availableOnly && p.is_available === false) return false;
              return true;
            });
            return resolve({ data: matched, error: null });
          }
          if (table === 'conversations') {
            const agentId = filters.assigned_agent_id as string;
            return resolve({
              data: null,
              count: opts.counts?.[agentId] ?? 0,
              error: null,
            });
          }
          return resolve({ data: [], error: null });
        },
      };
      return builder;
    }),
  } as unknown as SupabaseClient;

  return { db, orderCalls, convAccountFilters };
}

describe('resolveRoundRobinAgent', () => {
  it('picks the available agent with fewest open conversations and scopes query to account_id', async () => {
    const { db, convAccountFilters } = makeMockDb({
      contact: { id: 'c1', lead_details: { source: 'website' } },
      rules: [],
      profiles: [{ user_id: 'a1' }, { user_id: 'a2' }, { user_id: 'a3' }],
      counts: { a1: 4, a2: 1, a3: 7 },
    });

    const selected = await resolveRoundRobinAgent(db, {
      accountId: 'acc-1',
      contactId: 'c1',
    });

    expect(selected).toBe('a2');
    expect(convAccountFilters).toEqual(['acc-1', 'acc-1', 'acc-1']);
  });

  it('orders routing rules by priority descending (higher runs first) and skips unavailable assignees', async () => {
    const { db, orderCalls } = makeMockDb({
      contact: {
        id: 'c1',
        lead_details: {
          source: 'Meta CTWA',
          configuration_preference: ['3BHK'],
        },
      },
      rules: [
        {
          priority: 5,
          condition_type: 'source',
          condition_value: 'meta',
          action_type: 'assign_to_agent',
          action_value: 'active-vip',
        },
        {
          priority: 20,
          condition_type: 'configuration',
          condition_value: '3bhk',
          action_type: 'assign_to_agent',
          action_value: 'on-leave-agent',
        },
      ],
      profiles: [
        {
          user_id: 'on-leave-agent',
          is_available: false,
          account_role: 'agent',
        },
        { user_id: 'active-vip', is_available: true, account_role: 'agent' },
      ],
      counts: { 'active-vip': 0 },
    });

    const selected = await resolveRoundRobinAgent(db, {
      accountId: 'acc-1',
      contactId: 'c1',
    });

    expect(orderCalls[0]).toEqual({ col: 'priority', ascending: false });
    expect(selected).toBe('active-vip');
  });

  it('falls back to available agents even when contactId is omitted', async () => {
    const { db } = makeMockDb({
      profiles: [{ user_id: 'agent-x' }],
      counts: { 'agent-x': 0 },
    });

    const selected = await resolveRoundRobinAgent(db, { accountId: 'acc-1' });
    expect(selected).toBe('agent-x');
  });
});
