import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from './route';
import { requireRole } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/automations/admin-client';

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: vi.fn(),
  };
});

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: vi.fn(),
}));

const PROP_ID = '11111111-1111-4111-a111-111111111111';
const CONTACT_ID = '22222222-2222-4222-a222-222222222222';
const ACCOUNT_ID = 'acc-1';

describe('/api/properties/share-links', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a new trackable share link for an owned property', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      userId: 'agent-1',
      accountId: ACCOUNT_ID,
      role: 'agent',
      supabase: {} as never,
      account: {} as never,
    });

    const insertedRow = {
      id: 'link-1',
      account_id: ACCOUNT_ID,
      property_id: PROP_ID,
      contact_id: CONTACT_ID,
      created_by: 'agent-1',
      token: 'abcdef1234567890abcdef1234567890',
      view_count: 0,
      total_seconds: 0,
    };

    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'properties') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: PROP_ID, title: 'Skyline Residency' },
              error: null,
            }),
          };
        }
        if (table === 'contacts') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: CONTACT_ID },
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
              data: { assigned_agent_id: 'agent-1' },
              error: null,
            }),
          };
        }
        if (table === 'property_share_links') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            insert: vi.fn(() => ({
              select: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({
                data: insertedRow,
                error: null,
              }),
            })),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    };
    vi.mocked(supabaseAdmin).mockReturnValue(mockAdmin as never);

    const req = new Request(
      'https://app.example.com/api/properties/share-links',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ property_id: PROP_ID, contact_id: CONTACT_ID }),
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.link.id).toBe('link-1');
    expect(json.url).toMatch(/\/p\/[a-f0-9]+$/);
  });

  it('blocks an agent from creating a contact-linked share for another agent lead', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      userId: 'agent-1',
      accountId: ACCOUNT_ID,
      role: 'agent',
      supabase: {} as never,
      account: {} as never,
    });

    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'properties') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: PROP_ID, title: 'Skyline' },
              error: null,
            }),
          };
        }
        if (table === 'contacts') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: CONTACT_ID },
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
              data: { assigned_agent_id: 'other-agent' },
              error: null,
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    };
    vi.mocked(supabaseAdmin).mockReturnValue(mockAdmin as never);

    const req = new Request(
      'https://app.example.com/api/properties/share-links',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ property_id: PROP_ID, contact_id: CONTACT_ID }),
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('lists account-scoped share links on GET', async () => {
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'link-1',
            token: 'abcdef1234567890abcdef1234567890',
            view_count: 2,
            total_seconds: 95,
          },
        ],
        error: null,
      }),
    };

    vi.mocked(requireRole).mockResolvedValue({
      userId: 'admin-1',
      accountId: ACCOUNT_ID,
      role: 'admin',
      supabase: { from: vi.fn(() => chain) } as never,
      account: {} as never,
    });

    const req = new Request(
      `https://app.example.com/api/properties/share-links?property_id=${PROP_ID}`
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.links).toHaveLength(1);
    expect(json.links[0].url).toContain('/p/abcdef1234567890abcdef1234567890');
  });

  it('includes links for leads currently assigned to an agent even when created by another teammate', async () => {
    const orMock = vi.fn().mockReturnThis();
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      or: orMock,
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'link-reassigned',
            token: 'fedcba0987654321fedcba0987654321',
            created_by: 'other-agent',
            contact_id: CONTACT_ID,
            view_count: 1,
            total_seconds: 40,
          },
        ],
        error: null,
      }),
    };

    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === 'conversations') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({
              data: [{ contact_id: CONTACT_ID }],
              error: null,
            }),
          };
        }
        if (table === 'contacts') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          };
        }
        throw new Error(`Unexpected admin table ${table}`);
      }),
    };
    vi.mocked(supabaseAdmin).mockReturnValue(mockAdmin as never);

    vi.mocked(requireRole).mockResolvedValue({
      userId: 'agent-1',
      accountId: ACCOUNT_ID,
      role: 'agent',
      supabase: { from: vi.fn(() => chain) } as never,
      account: {} as never,
    });

    const req = new Request(
      `https://app.example.com/api/properties/share-links?contact_id=${CONTACT_ID}`
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(orMock).toHaveBeenCalledWith(
      `created_by.eq.agent-1,contact_id.in.(${CONTACT_ID})`
    );
    const json = await res.json();
    expect(json.links).toHaveLength(1);
    expect(json.links[0].id).toBe('link-reassigned');
  });
});
