import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ingestPortalLead, resolvePortalConnectionKey } from './ingest-lead';

const mocks = vi.hoisted(() => ({
  findOrCreateContact: vi.fn(),
  resolveAuditUserId: vi.fn(),
  setContactTags: vi.fn(),
  runAutomationsForTrigger: vi.fn(),
  resolveRoundRobinAgent: vi.fn(),
}));

vi.mock('@/lib/api/v1/contacts', () => ({
  findOrCreateContact: mocks.findOrCreateContact,
  resolveAuditUserId: mocks.resolveAuditUserId,
  setContactTags: mocks.setContactTags,
}));

vi.mock('@/lib/automations/engine', () => ({
  runAutomationsForTrigger: mocks.runAutomationsForTrigger,
}));

vi.mock('@/lib/routing/round-robin', () => ({
  resolveRoundRobinAgent: mocks.resolveRoundRobinAgent,
}));

function buildDbMock(opts?: { activeRules?: boolean }) {
  const leadDetailsUpsert = vi.fn().mockResolvedValue({ error: null });
  const convInsertSingle = vi.fn().mockResolvedValue({
    data: { id: 'conv-1', assigned_agent_id: null },
    error: null,
  });
  const convUpdateIs = vi.fn().mockResolvedValue({ error: null });
  const accUpdateEq = vi.fn().mockResolvedValue({ error: null });
  const noteInsert = vi.fn().mockResolvedValue({ error: null });
  const histUpdateEq = vi.fn().mockResolvedValue({ error: null });
  let savedPortalConns: Record<string, unknown> | null = null;

  const db = {
    from: vi.fn((table: string) => {
      if (table === 'lead_details') {
        return { upsert: leadDetailsUpsert };
      }
      if (table === 'contact_notes') {
        return { insert: noteInsert };
      }
      if (table === 'contact_tags') {
        return {
          select: () => ({
            eq: vi.fn().mockResolvedValue({
              data: [{ tags: { name: 'VIP' } }],
            }),
          }),
        };
      }
      if (table === 'lead_routing_rules') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                limit: vi.fn().mockResolvedValue({
                  data: opts?.activeRules ? [{ id: 'rule-1' }] : [],
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'conversations') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: convInsertSingle,
            }),
          }),
          update: () => ({
            eq: () => ({
              eq: () => ({
                is: convUpdateIs,
              }),
            }),
          }),
        };
      }
      if (table === 'assignment_history') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: vi
                      .fn()
                      .mockResolvedValue({ data: { id: 'hist-1' } }),
                  }),
                }),
              }),
            }),
          }),
          update: () => ({
            eq: histUpdateEq,
          }),
        };
      }
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { portal_connections: {} },
                error: null,
              }),
            }),
          }),
          update: (payload: {
            portal_connections: Record<string, unknown>;
          }) => {
            savedPortalConns = payload.portal_connections;
            return {
              eq: accUpdateEq,
            };
          },
        };
      }
      return {};
    }),
  } as unknown as SupabaseClient;

  return {
    db,
    leadDetailsUpsert,
    accUpdateEq,
    noteInsert,
    convUpdateIs,
    getSavedPortalConns: () => savedPortalConns,
  };
}

describe('resolvePortalConnectionKey', () => {
  it('maps portal names to canonical portal_connections keys', () => {
    expect(resolvePortalConnectionKey('99acres')).toBe('99acres');
    expect(resolvePortalConnectionKey('Housing.com')).toBe('HousingCom');
    expect(resolvePortalConnectionKey('MetaLeadAds')).toBe('MetaLeadAds');
    expect(resolvePortalConnectionKey('JustDial')).toBe('JustDial');
    expect(resolvePortalConnectionKey('Generic')).toBe('CustomWebhooks');
  });
});

describe('ingestPortalLead', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveAuditUserId.mockResolvedValue('owner-1');
    mocks.setContactTags.mockResolvedValue(undefined);
    mocks.runAutomationsForTrigger.mockResolvedValue(undefined);
    mocks.resolveRoundRobinAgent.mockResolvedValue('agent-vip');
  });

  it('creates contact, lead_details, inquiry note, routes via active rule, and triggers automation for new lead', async () => {
    mocks.findOrCreateContact.mockResolvedValue({
      id: 'contact-1',
      created: true,
    });
    const { db, leadDetailsUpsert, accUpdateEq, noteInsert, convUpdateIs } =
      buildDbMock({ activeRules: true });

    const result = await ingestPortalLead({
      db,
      accountId: 'acc-1',
      lead: {
        name: 'Rajesh Sharma',
        phone: '+919876543210',
        email: 'rajesh@example.com',
        source: '99acres',
        budget_max: 15000000,
        location_preference: 'Noida Sector 62',
        configuration: '3BHK',
        project_name: 'Skyline Heights',
        notes: 'Interested in corner unit',
      },
    });

    expect(result).toEqual({
      contactId: 'contact-1',
      conversationId: 'conv-1',
      created: true,
      source: '99acres',
      assignedAgentId: 'agent-vip',
    });
    expect(leadDetailsUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        contact_id: 'contact-1',
        source: '99acres',
        budget_max: 15000000,
        configuration_preference: ['3BHK'],
      }),
      expect.objectContaining({ onConflict: 'contact_id' })
    );
    expect(noteInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        contact_id: 'contact-1',
        note_text:
          '[99acres] Project: Skyline Heights · Inquiry: Interested in corner unit',
      })
    );
    expect(mocks.setContactTags).toHaveBeenCalledWith(
      db,
      'acc-1',
      'owner-1',
      'contact-1',
      ['99acres']
    );
    expect(convUpdateIs).toHaveBeenCalledWith('assigned_agent_id', null);
    expect(accUpdateEq).toHaveBeenCalledWith('id', 'acc-1');
    expect(mocks.runAutomationsForTrigger).toHaveBeenCalledWith({
      accountId: 'acc-1',
      triggerType: 'new_contact_created',
      contactId: 'contact-1',
      context: {
        conversation_id: 'conv-1',
        vars: {
          name: 'Rajesh Sharma',
          source: '99acres',
          project_name: 'Skyline Heights',
          location: 'Noida Sector 62',
        },
      },
    });
  });

  it('leaves portal connected flag untouched when markConnected is false (test lead)', async () => {
    mocks.findOrCreateContact.mockResolvedValue({
      id: 'contact-1',
      created: false,
    });
    const { db, getSavedPortalConns } = buildDbMock();

    await ingestPortalLead({
      db,
      accountId: 'acc-1',
      lead: {
        name: 'Test Lead (99acres)',
        phone: '+919900112233',
        email: null,
        source: '99acres',
      },
      portalConnectionKey: '99acres',
      markConnected: false,
    });

    const saved = getSavedPortalConns()?.['99acres'] as Record<string, unknown>;
    expect(saved.test_lead_received).toBe(true);
    expect(saved.connected).toBeUndefined();
  });

  it('merges source tag without re-firing new_contact_created on duplicate contact', async () => {
    mocks.findOrCreateContact.mockResolvedValue({
      id: 'contact-1',
      created: false,
    });
    const { db } = buildDbMock();

    await ingestPortalLead({
      db,
      accountId: 'acc-1',
      lead: {
        name: 'Rajesh Sharma',
        phone: '+919876543210',
        email: null,
        source: 'MagicBricks',
      },
    });

    expect(mocks.setContactTags).toHaveBeenCalledWith(
      db,
      'acc-1',
      'owner-1',
      'contact-1',
      ['VIP', 'MagicBricks']
    );
    expect(mocks.runAutomationsForTrigger).not.toHaveBeenCalled();
  });
});
