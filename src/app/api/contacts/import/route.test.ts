import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  resolveRoundRobinAgent: vi.fn(),
  dispatchConversationAssigned: vi.fn(),
  runAutomationsForTrigger: vi.fn(),
  ensureConversationForContact: vi.fn(),
  supabase: {
    from: vi.fn(),
  },
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    getCurrentAccount: mocks.getCurrentAccount,
    requireRole: async (minRole: Parameters<typeof actual.requireRole>[0]) => {
      const acc = await mocks.getCurrentAccount();
      const roleOrder = { viewer: 0, agent: 1, admin: 2, owner: 3 } as const;
      if (roleOrder[acc.role as keyof typeof roleOrder] < roleOrder[minRole]) {
        throw new actual.ForbiddenError();
      }
      return acc;
    },
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi
    .fn()
    .mockImplementation(() => Promise.resolve(mocks.supabase)),
}));

vi.mock('@/lib/routing/round-robin', () => ({
  resolveRoundRobinAgent: mocks.resolveRoundRobinAgent,
}));

vi.mock('@/lib/automations/assignment-events', () => ({
  dispatchConversationAssigned: mocks.dispatchConversationAssigned,
}));

vi.mock('@/lib/automations/engine', () => ({
  runAutomationsForTrigger: mocks.runAutomationsForTrigger,
}));

vi.mock('@/lib/integrations/ingest-lead', () => ({
  ensureConversationForContact: mocks.ensureConversationForContact,
}));

describe('POST /api/contacts/import', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects agent role with 403', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'agent',
      accountId: 'acc-1',
      userId: 'usr-1',
    });

    const req = new Request('http://localhost/api/contacts/import', {
      method: 'POST',
      body: JSON.stringify([]),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('imports contacts, writes configuration_preference without overwriting intent with stage, and rejects invalid phones', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      userId: 'admin-1',
      supabase: mocks.supabase,
    });

    let insertedLeadDetails: unknown[] = [];
    const dealUpdates: unknown[] = [];

    mocks.supabase.from.mockImplementation((table: string) => {
      if (table === 'contacts') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: [],
                error: null,
              }),
            }),
          }),
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockResolvedValue({
              data: [
                { id: 'contact-uuid-1', phone_normalized: '919876543210' },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'lead_details') {
        return {
          upsert: vi.fn().mockImplementation((payload) => {
            insertedLeadDetails = payload;
            return Promise.resolve({ error: null });
          }),
        };
      }
      if (table === 'pipeline_stages') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [{ id: 'stage-qual', name: 'Qualified' }],
              error: null,
            }),
          }),
        };
      }
      if (table === 'deals') {
        return {
          update: vi.fn().mockImplementation((payload) => {
            dealUpdates.push(payload);
            return {
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            };
          }),
        };
      }
      if (table === 'contact_notes') {
        return {
          insert: vi.fn().mockResolvedValue({ error: null }),
        };
      }
      return {};
    });

    const req = new Request('http://localhost/api/contacts/import', {
      method: 'POST',
      body: JSON.stringify([
        {
          name: 'Vikrant Roy',
          phone: '+91 98765 43210',
          source: '99acres',
          budget_min: 15000000,
          budget_max: 20000000,
          location: 'Powai',
          bhk_config: '3BHK',
          property_type: 'Apartment',
          stage: 'Qualified',
          notes: 'Looking for urgent visit',
        },
        {
          name: 'Bad Phone Row',
          phone: '12345',
        },
      ]),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.created).toBe(1);
    expect(json.errors).toBe(1);

    expect(insertedLeadDetails.length).toBe(1);
    expect(insertedLeadDetails[0]).toMatchObject({
      contact_id: 'contact-uuid-1',
      source: '99acres',
      property_type: 'Apartment',
      configuration_preference: ['3BHK'],
      location_preference: 'Powai',
      intent: null,
    });
    expect(dealUpdates).toEqual([{ stage_id: 'stage-qual' }]);
  });

  it('updates pre-created unassigned conversation when auto_route=true', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      role: 'admin',
      accountId: 'acc-1',
      userId: 'admin-1',
      supabase: mocks.supabase,
    });
    mocks.resolveRoundRobinAgent.mockResolvedValue('agent-rohan');
    mocks.ensureConversationForContact.mockResolvedValue({
      id: 'conv-precreated-1',
      assigned_agent_id: null,
    });
    mocks.dispatchConversationAssigned.mockResolvedValue(undefined);
    mocks.runAutomationsForTrigger.mockResolvedValue(undefined);

    const convUpdates: Array<Record<string, unknown>> = [];
    const historyUpdates: Array<Record<string, unknown>> = [];

    mocks.supabase.from.mockImplementation((table: string) => {
      if (table === 'contacts') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockResolvedValue({
              data: [
                { id: 'contact-uuid-2', phone_normalized: '919876543211' },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'conversations') {
        return {
          update: vi.fn().mockImplementation((payload) => {
            convUpdates.push(payload);
            return {
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  is: vi.fn().mockResolvedValue({ error: null }),
                }),
              }),
            };
          }),
        };
      }
      if (table === 'assignment_history') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: 'hist-1' },
                    }),
                  }),
                }),
              }),
            }),
          }),
          update: vi.fn().mockImplementation((payload) => {
            historyUpdates.push(payload);
            return {
              eq: vi.fn().mockResolvedValue({ error: null }),
            };
          }),
        };
      }
      return {};
    });

    const req = new Request(
      'http://localhost/api/contacts/import?auto_route=true',
      {
        method: 'POST',
        body: JSON.stringify([
          { name: 'Auto Routed CSV', phone: '+91 98765 43211' },
        ]),
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.ensureConversationForContact).toHaveBeenCalledWith(
      mocks.supabase,
      'acc-1',
      'contact-uuid-2',
      'admin-1'
    );
    expect(convUpdates).toEqual([{ assigned_agent_id: 'agent-rohan' }]);
    expect(historyUpdates).toEqual([{ reason: 'auto_round_robin' }]);
    expect(mocks.dispatchConversationAssigned).toHaveBeenCalledWith({
      accountId: 'acc-1',
      contactId: 'contact-uuid-2',
      conversationId: 'conv-precreated-1',
      previousAgentId: null,
      nextAgentId: 'agent-rohan',
    });
    expect(mocks.runAutomationsForTrigger).toHaveBeenCalledWith({
      accountId: 'acc-1',
      triggerType: 'new_contact_created',
      contactId: 'contact-uuid-2',
      context: { conversation_id: 'conv-precreated-1' },
    });
  });
});
