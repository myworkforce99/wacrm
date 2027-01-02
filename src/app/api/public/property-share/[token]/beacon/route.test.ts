import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { sendPushToUser } from '@/lib/push';
import { __resetRateLimitForTests } from '@/lib/rate-limit';

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: vi.fn(),
}));

vi.mock('@/lib/push', () => ({
  sendPushToUser: vi.fn().mockResolvedValue(undefined),
}));

const VALID_TOKEN = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';

describe('POST /api/public/property-share/[token]/beacon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetRateLimitForTests();
  });

  it('rejects malformed tokens with 404', async () => {
    const req = new Request(
      'https://app.example.com/api/public/property-share/bad/beacon',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'view' }),
      }
    );
    const res = await POST(req, { params: Promise.resolve({ token: 'bad' }) });
    expect(res.status).toBe(404);
  });

  it('increments view_count, debounces notification, and returns PII-free ok response', async () => {
    const shareUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const notifInsert = vi.fn().mockResolvedValue({ error: null });

    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'property_share_links') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'link-1',
                account_id: 'acc-1',
                property_id: 'prop-1',
                contact_id: 'contact-1',
                created_by: 'agent-1',
                view_count: 0,
                total_seconds: 0,
                first_viewed_at: null,
                last_notified_at: null,
              },
              error: null,
            }),
            update: vi.fn(() => ({ eq: shareUpdateEq })),
          };
        }
        if (table === 'accounts') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                owner_user_id: 'owner-1',
                subscription_status: 'active',
                current_period_end: null,
              },
              error: null,
            }),
          };
        }
        if (table === 'properties') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { title: 'Skyline Residency' },
              error: null,
            }),
          };
        }
        if (table === 'contacts') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { name: 'Rahul Sharma', phone: '+919876543210' },
              error: null,
            }),
          };
        }
        if (table === 'conversations') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'conv-1', assigned_agent_id: 'agent-1' },
              error: null,
            }),
          };
        }
        if (table === 'notifications') {
          return { insert: notifInsert };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    };
    vi.mocked(supabaseAdmin).mockReturnValue(mockAdmin as never);

    const req = new Request(
      `https://app.example.com/api/public/property-share/${VALID_TOKEN}/beacon`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.10',
        },
        body: JSON.stringify({ event: 'view', delta_seconds: 0 }),
      }
    );

    const res = await POST(req, {
      params: Promise.resolve({ token: VALID_TOKEN }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true });
    expect(notifInsert).toHaveBeenCalledTimes(1);
    expect(sendPushToUser).toHaveBeenCalledWith(
      'agent-1',
      expect.objectContaining({
        title: 'Rahul Sharma opened Skyline Residency',
        url: '/inbox?c=conv-1',
      })
    );
  });

  it('suppresses duplicate push notifications within the 15-minute debounce window', async () => {
    const shareUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const notifInsert = vi.fn().mockResolvedValue({ error: null });

    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'property_share_links') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'link-1',
                account_id: 'acc-1',
                property_id: 'prop-1',
                contact_id: 'contact-1',
                created_by: 'agent-1',
                view_count: 1,
                total_seconds: 25,
                first_viewed_at: new Date().toISOString(),
                last_notified_at: new Date().toISOString(),
              },
              error: null,
            }),
            update: vi.fn(() => ({ eq: shareUpdateEq })),
          };
        }
        if (table === 'accounts') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                owner_user_id: 'owner-1',
                subscription_status: 'active',
                current_period_end: null,
              },
              error: null,
            }),
          };
        }
        if (table === 'notifications') {
          return { insert: notifInsert };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    };
    vi.mocked(supabaseAdmin).mockReturnValue(mockAdmin as never);

    const req = new Request(
      `https://app.example.com/api/public/property-share/${VALID_TOKEN}/beacon`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.11',
        },
        body: JSON.stringify({ event: 'view', delta_seconds: 0 }),
      }
    );

    const res = await POST(req, {
      params: Promise.resolve({ token: VALID_TOKEN }),
    });
    expect(res.status).toBe(200);
    expect(notifInsert).not.toHaveBeenCalled();
    expect(sendPushToUser).not.toHaveBeenCalled();
  });
});
