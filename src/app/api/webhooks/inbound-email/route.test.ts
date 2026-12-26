import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST, extractAccountPrefixFromRecipient } from './route';

const mocks = vi.hoisted(() => ({
  findActiveKeyByHash: vi.fn(),
  parseInboundEmailEvent: vi.fn(),
  ingestPortalLead: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock('@/lib/api-keys/store', () => ({
  findActiveKeyByHash: mocks.findActiveKeyByHash,
}));

vi.mock('@/lib/api-keys/keys', () => ({
  hashApiKey: (k: string) => `hash_${k}`,
  looksLikeApiKey: (k: string) => k.startsWith('wacrm_'),
}));

vi.mock('@/lib/inbound-email/parser', () => ({
  parseInboundEmailEvent: mocks.parseInboundEmailEvent,
}));

vi.mock('@/lib/integrations/ingest-lead', () => ({
  ingestPortalLead: mocks.ingestPortalLead,
}));

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from: mocks.fromMock,
  }),
}));

describe('extractAccountPrefixFromRecipient', () => {
  it('extracts 8-char or full UUID prefix from leads+ address', () => {
    expect(
      extractAccountPrefixFromRecipient('leads+46a92878@leads.smartshift.com')
    ).toBe('46a92878');
    expect(extractAccountPrefixFromRecipient('other@example.com')).toBeNull();
  });
});

describe('POST /api/webhooks/inbound-email', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.INBOUND_EMAIL_WEBHOOK_SECRET;
  });

  it('rejects unauthenticated requests with 401', async () => {
    const req = new Request('http://localhost/api/webhooks/inbound-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: 'leads+46a92878@example.com', text: 'hi' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('accepts JSON payload via INBOUND_EMAIL_WEBHOOK_SECRET + recipient prefix and stores Gmail confirmation', async () => {
    process.env.INBOUND_EMAIL_WEBHOOK_SECRET = 'inbound_sec_123';
    const accUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const prefixEq = vi.fn().mockReturnValue({
      limit: () => ({
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: '46a92878-11b4-44ff-a137-77c59a7c6b8d' },
        }),
      }),
    });
    mocks.fromMock.mockImplementation((table: string) => {
      if (table === 'accounts') {
        return {
          select: (cols: string) => {
            if (cols === 'id') {
              return {
                eq: prefixEq,
              };
            }
            return {
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { portal_connections: {} },
                }),
              }),
            };
          },
          update: () => ({
            eq: accUpdateEq,
          }),
        };
      }
      return {};
    });

    mocks.parseInboundEmailEvent.mockResolvedValue({
      kind: 'gmail_confirmation',
      confirmationCode: '99112233',
      confirmationUrl: 'https://mail-settings.google.com/mail/vf-xyz',
    });

    const req = new Request('http://localhost/api/webhooks/inbound-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-secret': 'inbound_sec_123',
      },
      body: JSON.stringify({
        to: 'leads+46a92878@leads.smartshift.com',
        from: 'forwarding-noreply@google.com',
        subject: 'Gmail Forwarding Confirmation',
        text: 'Code: 99112233',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.kind).toBe('gmail_confirmation');
    expect(prefixEq).toHaveBeenCalledWith('inbound_email_prefix', '46a92878');
    expect(accUpdateEq).toHaveBeenCalledWith(
      'id',
      '46a92878-11b4-44ff-a137-77c59a7c6b8d'
    );
  });

  it('accepts multipart/form-data via API key token and ingests lead', async () => {
    mocks.findActiveKeyByHash.mockResolvedValue({
      account_id: 'acc-1',
      scopes: ['contacts:write'],
    });
    mocks.parseInboundEmailEvent.mockResolvedValue({
      kind: 'lead',
      lead: {
        name: 'Rohan',
        phone: '+919876543210',
        email: null,
        source: '99acres',
      },
    });
    mocks.ingestPortalLead.mockResolvedValue({
      contactId: 'c-1',
      conversationId: 'conv-1',
      created: true,
      source: '99acres',
    });

    const fd = new FormData();
    fd.set('subject', 'New 99acres lead');
    fd.set('text', 'Name: Rohan\nPhone: +919876543210');

    const req = new Request(
      'http://localhost/api/webhooks/inbound-email?token=wacrm_live_abc',
      {
        method: 'POST',
        body: fd,
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.ingestPortalLead).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-1',
        lead: expect.objectContaining({
          name: 'Rohan',
          phone: '+919876543210',
          source: '99acres',
        }),
      })
    );
  });

  it('rejects paused/canceled/expired-trialing account with 402 without parsing email', async () => {
    mocks.findActiveKeyByHash.mockResolvedValue({
      account_id: 'acc-canceled',
      scopes: ['contacts:write'],
    });
    mocks.fromMock.mockImplementation((table: string) => {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  subscription_status: 'canceled',
                  current_period_end: null,
                },
              }),
            }),
          }),
        };
      }
      return {};
    });

    const req = new Request(
      'http://localhost/api/webhooks/inbound-email?token=wacrm_live_abc',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: 'leads+acc@example.com',
          subject: 'New lead',
          text: 'Name: Rohan\nPhone: +919876543210',
        }),
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(402);
    await expect(res.json()).resolves.toMatchObject({
      code: 'subscription_inactive',
    });
    expect(mocks.parseInboundEmailEvent).not.toHaveBeenCalled();
    expect(mocks.ingestPortalLead).not.toHaveBeenCalled();
  });
});
