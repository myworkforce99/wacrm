import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET, POST } from './route';

const mocks = vi.hoisted(() => ({
  findActiveKeyByHash: vi.fn(),
  getCurrentAccount: vi.fn(),
  ingestPortalLead: vi.fn(),
  accountRow: null as {
    subscription_status: string | null;
    current_period_end: string | null;
  } | null,
}));

vi.mock('@/lib/api-keys/store', () => ({
  findActiveKeyByHash: mocks.findActiveKeyByHash,
}));

vi.mock('@/lib/api-keys/keys', () => ({
  hashApiKey: (k: string) => `hash_${k}`,
  looksLikeApiKey: (k: string) => k.startsWith('wacrm_'),
}));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: mocks.getCurrentAccount,
}));

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({ data: mocks.accountRow, error: null }),
        }),
      }),
    }),
  }),
}));

vi.mock('@/lib/integrations/ingest-lead', () => ({
  ingestPortalLead: mocks.ingestPortalLead,
}));

describe('POST & GET /api/portal/webhook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.accountRow = {
      subscription_status: 'active',
      current_period_end: null,
    };
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.getCurrentAccount.mockRejectedValue(new Error('No session'));

    const req = new Request('http://localhost:3000/api/portal/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '+919876543210' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('rejects invalid payload without phone with 400', async () => {
    mocks.findActiveKeyByHash.mockResolvedValue({
      account_id: 'acc_123',
      scopes: ['contacts:write'],
    });

    const req = new Request(
      'http://localhost:3000/api/portal/webhook?token=wacrm_live_abc',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'No Phone Lead' }),
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid portal lead payload');
  });

  it('accepts valid 99acres JSON payload and delegates to ingestPortalLead', async () => {
    mocks.findActiveKeyByHash.mockResolvedValue({
      account_id: 'acc_123',
      scopes: ['contacts:write'],
    });
    mocks.ingestPortalLead.mockResolvedValue({
      contactId: 'contact_456',
      conversationId: 'conv_789',
      created: true,
      source: '99acres',
    });

    const req = new Request(
      'http://localhost:3000/api/portal/webhook?token=wacrm_live_abc&source=99acres',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Rajesh Verma',
          phone: '+919876543210',
          email: 'rajesh@example.com',
          projName: 'Grand Residency',
          location: 'Whitefield',
          budget: '1.5 Cr',
          query: 'Looking for 3BHK ready to move',
        }),
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.contact_id).toBe('contact_456');
    expect(body.conversation_id).toBe('conv_789');
    expect(body.source).toBe('99acres');

    expect(mocks.ingestPortalLead).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc_123',
        lead: expect.objectContaining({
          name: 'Rajesh Verma',
          phone: '+919876543210',
          source: '99acres',
          budget_max: 15000000,
          location_preference: 'Whitefield',
        }),
      })
    );
  });

  it('supports GET query-parameter callbacks (e.g. MagicBricks)', async () => {
    mocks.findActiveKeyByHash.mockResolvedValue({
      account_id: 'acc_123',
      scopes: ['contacts:write'],
    });
    mocks.ingestPortalLead.mockResolvedValue({
      contactId: 'contact_mb',
      conversationId: 'conv_mb',
      created: true,
      source: 'MagicBricks',
    });

    const req = new Request(
      'http://localhost:3000/api/portal/webhook?token=wacrm_live_abc&source=MagicBricks&name=Anita&mobile=%2B919811223344&city=Noida',
      { method: 'GET' }
    );

    const res = await GET(req);
    expect(res.status).toBe(201);
    expect(mocks.ingestPortalLead).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc_123',
        lead: expect.objectContaining({
          name: 'Anita',
          phone: '+919811223344',
          source: 'MagicBricks',
          location_preference: 'Noida',
        }),
      })
    );
  });

  it('supports application/x-www-form-urlencoded POST payloads (e.g. JustDial)', async () => {
    mocks.findActiveKeyByHash.mockResolvedValue({
      account_id: 'acc_123',
      scopes: ['contacts:write'],
    });
    mocks.ingestPortalLead.mockResolvedValue({
      contactId: 'contact_jd',
      conversationId: 'conv_jd',
      created: true,
      source: 'JustDial',
    });

    const form = new URLSearchParams({
      name: 'Suresh',
      mobile: '+919922334455',
      area: 'Andheri West',
    });

    const req = new Request(
      'http://localhost:3000/api/portal/webhook?token=wacrm_live_abc&source=JustDial',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(mocks.ingestPortalLead).toHaveBeenCalledWith(
      expect.objectContaining({
        lead: expect.objectContaining({
          source: 'JustDial',
          phone: '+919922334455',
          location_preference: 'Andheri West',
        }),
      })
    );
  });

  it('rejects blocked (paused / canceled / expired trial) account with 402', async () => {
    mocks.findActiveKeyByHash.mockResolvedValue({
      account_id: 'acc_paused',
      scopes: ['contacts:write'],
    });
    mocks.accountRow = {
      subscription_status: 'trialing',
      current_period_end: '2020-01-01T00:00:00Z',
    };

    const req = new Request(
      'http://localhost:3000/api/portal/webhook?token=wacrm_live_abc',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Test', phone: '+919876543210' }),
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(402);
    await expect(res.json()).resolves.toMatchObject({
      code: 'trial_expired',
    });
    expect(mocks.ingestPortalLead).not.toHaveBeenCalled();
  });
});
