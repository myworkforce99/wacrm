import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveRoundRobinAgent } from './round-robin';

function makeMockDb(opts: {
  contact?: Record<string, unknown> | null;
  rules?: Array<Record<string, unknown>>;
  profiles?: Array<{ user_id: string }>;
  counts?: Record<string, number>;
}) {
  return {
    from: vi.fn().mockImplementation((table: string) => {
      const filters: Record<string, unknown> = {};
      const builder: Record<string, unknown> = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn((col: string, val: unknown) => {
          filters[col] = val;
          return builder;
        }),
        order: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => {
          if (table === 'contacts') {
            return { data: opts.contact ?? null, error: null };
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
            return resolve({ data: opts.rules ?? [], error: null });
          }
          if (table === 'profiles') {
            return resolve({ data: opts.profiles ?? [], error: null });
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
}

describe('resolveRoundRobinAgent', () => {
  it('picks the available agent with fewest open conversations when no routing rule matches', async () => {
    const db = makeMockDb({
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
  });

  it('honors matching lead routing rules before falling back to round-robin', async () => {
    const db = makeMockDb({
      contact: {
        id: 'c1',
        lead_details: { source: '99acres', budget_max: 25000000 },
      },
      rules: [
        {
          condition_type: 'source',
          condition_value: '99acres',
          action_type: 'assign_to_agent',
          action_value: 'vip-agent',
        },
      ],
      profiles: [{ user_id: 'a1' }],
      counts: { a1: 0 },
    });

    const selected = await resolveRoundRobinAgent(db, {
      accountId: 'acc-1',
      contactId: 'c1',
    });

    expect(selected).toBe('vip-agent');
  });

  it('falls back to available agents even when contactId is omitted', async () => {
    const db = makeMockDb({
      profiles: [{ user_id: 'agent-x' }],
      counts: { 'agent-x': 0 },
    });

    const selected = await resolveRoundRobinAgent(db, { accountId: 'acc-1' });
    expect(selected).toBe('agent-x');
  });
});
