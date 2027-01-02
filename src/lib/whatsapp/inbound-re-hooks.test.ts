import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  captureCtwaReferral,
  capturePropertyQrReferral,
  handleSiteVisitInboundReply,
  parseVisitReplyIntent,
} from './inbound-re-hooks';
import { sendPushToUser } from '@/lib/push';
import { addContactTagAndDispatch } from '@/lib/contacts/tag-events';

vi.mock('@/lib/push', () => ({
  sendPushToUser: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/contacts/tag-events', () => ({
  addContactTagAndDispatch: vi
    .fn()
    .mockResolvedValue({ added: true, dispatched: true }),
}));

describe('parseVisitReplyIntent', () => {
  it('detects exact CONFIRM and RESCHEDULE text and interactive payloads', () => {
    expect(parseVisitReplyIntent({ inboundText: 'confirm' })).toEqual({
      action: 'confirm',
    });
    expect(parseVisitReplyIntent({ inboundText: ' RESCHEDULE ' })).toEqual({
      action: 'reschedule',
    });
    expect(
      parseVisitReplyIntent({ interactiveReplyId: 'visit_confirm:v-123' })
    ).toEqual({ action: 'confirm', visitId: 'v-123' });
    expect(
      parseVisitReplyIntent({ inboundText: 'Yes I want details' })
    ).toBeNull();
  });
});

describe('captureCtwaReferral', () => {
  beforeEach(() => vi.clearAllMocks());

  it('writes ad_attribution and defaults source to Meta CTWA when unset', async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    const db = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        upsert: upsertMock,
      })),
    } as unknown as SupabaseClient;

    await captureCtwaReferral({
      db,
      accountId: 'acc-1',
      contactId: 'contact-1',
      referral: {
        ctwa_clid: 'clid-99',
        source_id: 'ad-123',
        headline: '3BHK Launch Baner',
      },
    });

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: 'acc-1',
        contact_id: 'contact-1',
        source: 'Meta CTWA',
        ad_attribution: expect.objectContaining({
          ctwa_clid: 'clid-99',
          source_id: 'ad-123',
          headline: '3BHK Launch Baner',
        }),
      }),
      { onConflict: 'contact_id' }
    );
  });
});

describe('handleSiteVisitInboundReply', () => {
  beforeEach(() => vi.clearAllMocks());

  it('updates upcoming pending visit to confirmed and notifies agent', async () => {
    const updateEq = vi.fn().mockResolvedValue({ error: null });
    const notifInsert = vi.fn().mockResolvedValue({ error: null });

    const db = {
      from: vi.fn((table: string) => {
        if (table === 'site_visits') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn().mockReturnThis(),
            gte: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'visit-1',
                  status: 'pending',
                  assigned_agent_id: 'agent-1',
                  property: { title: 'Skyline Residency' },
                },
              ],
              error: null,
            }),
            update: vi.fn(() => ({ eq: updateEq })),
          };
        }
        if (table === 'notifications') {
          return { insert: notifInsert };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    } as unknown as SupabaseClient;

    const res = await handleSiteVisitInboundReply({
      db,
      accountId: 'acc-1',
      contactId: 'contact-1',
      contactName: 'Rahul',
      conversationId: 'conv-1',
      inboundText: 'CONFIRM',
    });

    expect(res).toEqual({ updated: true, newStatus: 'confirmed' });
    expect(updateEq).toHaveBeenCalledWith('id', 'visit-1');
    expect(notifInsert).toHaveBeenCalledTimes(1);
    expect(sendPushToUser).toHaveBeenCalledWith(
      'agent-1',
      expect.objectContaining({ url: '/site-visits' })
    );
  });
});

describe('capturePropertyQrReferral', () => {
  beforeEach(() => vi.clearAllMocks());

  it('attributes REF:PROP-XXXXXXXX messages to matching property, tags contact, and logs note', async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    const noteInsert = vi.fn().mockResolvedValue({ error: null });
    const propId = 'abcd1234-1111-4222-8333-444455556666';

    const db = {
      from: vi.fn((table: string) => {
        if (table === 'properties') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({
              data: [
                {
                  id: propId,
                  title: 'Emerald Bay',
                  location: 'Baner',
                },
              ],
              error: null,
            }),
          };
        }
        if (table === 'lead_details') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            upsert: upsertMock,
          };
        }
        if (table === 'tags') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'tag-qr' },
              error: null,
            }),
          };
        }
        if (table === 'contact_notes') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            gte: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            insert: noteInsert,
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    } as unknown as SupabaseClient;

    const res = await capturePropertyQrReferral({
      db,
      accountId: 'acc-1',
      contactId: 'contact-1',
      conversationId: 'conv-1',
      inboundText:
        'Hi, I scanned the QR for Emerald Bay (Baner) [REF:PROP-ABCD1234].',
      fallbackUserId: 'agent-1',
    });

    expect(res).toEqual({
      attributed: true,
      propertyId: propId,
      propertyTitle: 'Emerald Bay',
    });
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'Hoarding / QR',
        ad_attribution: expect.objectContaining({
          qr_ref: 'PROP-ABCD1234',
          qr_property_id: propId,
        }),
      }),
      { onConflict: 'contact_id' }
    );
    expect(addContactTagAndDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-1',
        contactId: 'contact-1',
        tagId: 'tag-qr',
      })
    );
    expect(noteInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'agent-1',
        contact_id: 'contact-1',
      })
    );
  });

  it('no-ops cleanly when inbound text contains no REF token', async () => {
    const db = { from: vi.fn() } as unknown as SupabaseClient;
    const res = await capturePropertyQrReferral({
      db,
      accountId: 'acc-1',
      contactId: 'contact-1',
      inboundText: 'Hello, share floor plans please',
    });
    expect(res).toEqual({ attributed: false });
    expect(db.from).not.toHaveBeenCalled();
  });
});
