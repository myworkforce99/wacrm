import { describe, it, expect, vi } from 'vitest';
import {
  getFollowupsDueCount,
  loadSourceRoi,
  loadTeamPerformance,
} from './queries';
import { SupabaseClient } from '@supabase/supabase-js';

describe('getFollowupsDueCount', () => {
  it('sums tasks and conversations correctly', async () => {
    const chainMock = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      lte: vi
        .fn()
        .mockImplementation(() => Promise.resolve({ count: 5, error: null })),
      lt: vi.fn().mockImplementation((col) => {
        if (col === 'due_at') return Promise.resolve({ count: 3, error: null });
        if (col === 'first_unanswered_at')
          return Promise.resolve({ count: 7, error: null });
        return Promise.resolve({ count: 0, error: null });
      }),
      not: vi
        .fn()
        .mockImplementation(() => Promise.resolve({ count: 10, error: null })),
    };

    const db = {
      from: vi.fn().mockReturnValue(chainMock),
    } as unknown as SupabaseClient;

    const res = await getFollowupsDueCount(db as unknown as SupabaseClient);
    expect(res.count).toBe(15);
    expect(res.overdue).toBe(10);
  });
});

describe('loadTeamPerformance', () => {
  it('correctly calculates agent workload, visits, conversion, and targets', async () => {
    const dealsNotCalls: Array<[string, string, unknown]> = [];
    const mockDb = {
      from: vi.fn().mockImplementation((table: string) => {
        type ResolveFn = (value: { data: unknown; error: null }) => void;
        const queryBuilder: Record<string, unknown> = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          gte: vi.fn().mockReturnThis(),
          lt: vi.fn().mockReturnThis(),
          not: vi.fn((col: string, op: string, val: unknown) => {
            if (table === 'deals') dealsNotCalls.push([col, op, val]);
            return queryBuilder;
          }),
          order: vi.fn().mockReturnThis(),
        };

        if (table === 'profiles') {
          queryBuilder.then = (resolve: ResolveFn) =>
            resolve({
              data: [
                {
                  user_id: 'agent-1',
                  full_name: 'Rohit Sharma',
                  avatar_url: 'https://example.com/avatar.jpg',
                  account_role: 'agent',
                  is_available: true,
                },
                {
                  user_id: 'viewer-1',
                  full_name: 'Read Only Viewer',
                  avatar_url: null,
                  account_role: 'viewer',
                  is_available: true,
                },
              ],
              error: null,
            });
        } else if (table === 'conversations') {
          queryBuilder.then = (resolve: ResolveFn) =>
            resolve({
              data: [
                {
                  assigned_agent_id: 'agent-1',
                  contact_id: 'lead-1',
                  status: 'open',
                },
              ],
              error: null,
            });
        } else if (table === 'site_visits') {
          queryBuilder.then = (resolve: ResolveFn) =>
            resolve({
              data: [
                {
                  status: 'completed',
                  contact_id: 'lead-1',
                },
              ],
              error: null,
            });
        } else if (table === 'deals') {
          queryBuilder.then = (resolve: ResolveFn) =>
            resolve({
              data: [
                {
                  assigned_to: 'profile-1',
                  status: 'won',
                  assignee: { user_id: 'agent-1' },
                },
              ],
              error: null,
            });
        } else if (table === 'messages') {
          queryBuilder.then = (resolve: ResolveFn) =>
            resolve({
              data: [
                {
                  conversation_id: 'conv-1',
                  sender_type: 'customer',
                  sender_id: null,
                  created_at: '2026-10-01T10:00:00Z',
                },
                {
                  conversation_id: 'conv-1',
                  sender_type: 'agent',
                  sender_id: 'agent-1',
                  created_at: '2026-10-01T10:12:00Z',
                },
              ],
              error: null,
            });
        } else if (table === 'agent_targets') {
          queryBuilder.then = (resolve: ResolveFn) =>
            resolve({
              data: [
                {
                  agent_id: 'agent-1',
                  target_visits: 12,
                  target_bookings: 4,
                },
              ],
              error: null,
            });
        } else {
          queryBuilder.then = (resolve: ResolveFn) =>
            resolve({ data: [], error: null });
        }

        return queryBuilder;
      }),
    } as unknown as SupabaseClient;

    const result = await loadTeamPerformance(mockDb, 30);
    expect(result).toHaveLength(1);
    const agent = result[0];
    expect(agent.agentId).toBe('agent-1');
    expect(agent.name).toBe('Rohit Sharma');
    expect(agent.isAvailable).toBe(true);
    expect(agent.openLeadsCount).toBe(1);
    expect(agent.visitsCompleted).toBe(1);
    expect(agent.actualVisitsThisMonth).toBe(1);
    expect(agent.actualBookingsThisMonth).toBe(1);
    expect(agent.targetVisits).toBe(12);
    expect(agent.targetBookings).toBe(4);
    expect(agent.conversionRate).toBe(100);
    expect(agent.avgResponseTimeMin).toBe(12);
    expect(dealsNotCalls).toContainEqual(['stage_id', 'is', null]);
    expect(dealsNotCalls.some(([col]) => col === 'stage')).toBe(false);
  });
});

describe('loadSourceRoi', () => {
  it('aggregates leads, site visits, won deals, and INR pipeline value by portal source', async () => {
    const mockDb = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'lead_details') {
          return {
            select: vi.fn().mockResolvedValue({
              data: [
                { contact_id: 'c1', source: '99acres' },
                { contact_id: 'c2', source: '99acres' },
                { contact_id: 'c3', source: 'MagicBricks' },
              ],
              error: null,
            }),
          };
        }
        if (table === 'site_visits') {
          return {
            select: vi.fn().mockResolvedValue({
              data: [{ contact_id: 'c1' }, { contact_id: 'c3' }],
              error: null,
            }),
          };
        }
        if (table === 'deals') {
          return {
            select: vi.fn().mockResolvedValue({
              data: [
                {
                  contact_id: 'c1',
                  status: 'won',
                  value: 10000000,
                  won_value: 12000000,
                  assigned_to: 'p1',
                },
                {
                  contact_id: 'c2',
                  status: 'open',
                  value: 8000000,
                  won_value: null,
                  assigned_to: 'p1',
                },
                {
                  contact_id: 'c3',
                  status: 'open',
                  value: 5000000,
                  won_value: null,
                  assigned_to: 'p1',
                },
              ],
              error: null,
            }),
          };
        }
        return { select: vi.fn().mockResolvedValue({ data: [], error: null }) };
      }),
    } as unknown as SupabaseClient;

    const rows = await loadSourceRoi(mockDb);
    expect(rows).toEqual([
      {
        source: '99acres',
        leads: 2,
        visits: 1,
        wonDeals: 1,
        pipelineValue: 20000000,
      },
      {
        source: 'MagicBricks',
        leads: 1,
        visits: 1,
        wonDeals: 0,
        pipelineValue: 5000000,
      },
    ]);
  });
});
