import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  captureCtwaReferral,
  handleSiteVisitInboundReply,
  parseVisitReplyIntent,
} from './inbound-re-hooks';
import { sendPushToUser } from '@/lib/push';

vi.mock('@/lib/push', () => ({
  sendPushToUser: vi.fn().mockResolvedValue(undefined),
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
