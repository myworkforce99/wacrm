import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST, processLeadgenEntries } from './route';

const mocks = vi.hoisted(() => ({
  verifyMetaWebhookSignature: vi.fn(),
  decrypt: vi.fn(),
  decryptToken: vi.fn(),
  fetchMetaLeadDetails: vi.fn(),
  ingestPortalLead: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return {
    ...actual,
    after: (fn: () => void) => {
      void fn();
    },
  };
});

vi.mock('@/lib/whatsapp/webhook-signature', () => ({
  verifyMetaWebhookSignature: mocks.verifyMetaWebhookSignature,
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: mocks.decrypt,
}));

vi.mock('@/lib/social/encryption', () => ({
  decryptToken: mocks.decryptToken,
}));

vi.mock('@/lib/social/meta-api', () => ({
  fetchMetaLeadDetails: mocks.fetchMetaLeadDetails,
}));

vi.mock('@/lib/integrations/ingest-lead', () => ({
  ingestPortalLead: mocks.ingestPortalLead,
}));

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from: mocks.fromMock,
  }),
}));

describe('/api/webhooks/meta-leads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.META_LEADS_VERIFY_TOKEN = 'verify_123';
    process.env.META_APP_SECRET = 'app_sec_123';
  });

  it('verifies GET hub.challenge when token matches', async () => {
    const req = new Request(
      'http://localhost/api/webhooks/meta-leads?hub.mode=subscribe&hub.challenge=chal_999&hub.verify_token=verify_123'
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('chal_999');
  });

  it('verifies GET hub.challenge by decrypting whatsapp_config.verify_token', async () => {
    delete process.env.META_LEADS_VERIFY_TOKEN;
    mocks.fromMock.mockReturnValue({
      select: () =>
        Promise.resolve({
          data: [{ verify_token: 'iv:cipher:tag' }],
          error: null,
        }),
    });
    mocks.decrypt.mockReturnValue('wa_verify_secret');

    const req = new Request(
      'http://localhost/api/webhooks/meta-leads?hub.mode=subscribe&hub.challenge=chal_dec&hub.verify_token=wa_verify_secret'
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('chal_dec');
    expect(mocks.decrypt).toHaveBeenCalledWith('iv:cipher:tag');
  });

  it('rejects GET with 403 when verify_token does not match', async () => {
    delete process.env.META_LEADS_VERIFY_TOKEN;
    mocks.fromMock.mockReturnValue({
      select: () =>
        Promise.resolve({
          data: [{ verify_token: 'iv:cipher:tag' }],
          error: null,
        }),
    });
    mocks.decrypt.mockReturnValue('different_secret');

    const req = new Request(
      'http://localhost/api/webhooks/meta-leads?hub.mode=subscribe&hub.challenge=chal_dec&hub.verify_token=wrong_secret'
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('rejects POST with invalid HMAC signature with 401', async () => {
    mocks.verifyMetaWebhookSignature.mockReturnValue(false);
    const req = new Request('http://localhost/api/webhooks/meta-leads', {
      method: 'POST',
      body: JSON.stringify({ object: 'page', entry: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('fetches leadgen details from Graph API and ingests into CRM', async () => {
    mocks.fromMock.mockImplementation((table: string) => {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    subscription_status: 'active',
                    current_period_end: null,
                  },
                  error: null,
                }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () =>
                Promise.resolve({
                  data: [
                    {
                      account_id: 'acc-1',
                      access_token_enc: 'enc_page_tok',
                    },
                  ],
                  error: null,
                }),
            }),
          }),
        }),
      };
    });
    mocks.decryptToken.mockReturnValue('plain_page_tok');
    mocks.fetchMetaLeadDetails.mockResolvedValue({
      leadgen_id: 'lead_111',
      form_id: 'form_222',
      full_name: 'Meera Joshi',
      phone_number: '+919822334455',
      email: 'meera@example.com',
      bhk: '3BHK',
      budget: '1.2 Cr',
    });
    mocks.ingestPortalLead.mockResolvedValue({
      contactId: 'c-1',
      conversationId: 'conv-1',
      created: true,
      source: 'MetaLeadAds',
    });

    await processLeadgenEntries([
      {
        id: 'page_999',
        changes: [
          {
            field: 'leadgen',
            value: { leadgen_id: 'lead_111', page_id: 'page_999' },
          },
        ],
      },
    ]);

    expect(mocks.fetchMetaLeadDetails).toHaveBeenCalledWith({
      leadgenId: 'lead_111',
      accessToken: 'plain_page_tok',
    });
    expect(mocks.ingestPortalLead).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-1',
        portalConnectionKey: 'MetaLeadAds',
        lead: expect.objectContaining({
          name: 'Meera Joshi',
          phone: '+919822334455',
          source: 'MetaLeadAds',
          configuration: '3BHK',
          budget_max: 12000000,
        }),
      })
    );
  });

  it('skips leadgen entry safely when multiple accounts bind the same Facebook page', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.fromMock.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () =>
              Promise.resolve({
                data: [
                  { account_id: 'acc-1', access_token_enc: 'enc_1' },
                  { account_id: 'acc-2', access_token_enc: 'enc_2' },
                ],
                error: null,
              }),
          }),
        }),
      }),
    });

    await processLeadgenEntries([
      {
        id: 'page_999',
        changes: [
          {
            field: 'leadgen',
            value: { leadgen_id: 'lead_222', page_id: 'page_999' },
          },
        ],
      },
    ]);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Ambiguous multi-account Facebook page binding'),
      expect.objectContaining({ pageId: 'page_999', accountCount: 2 })
    );
    expect(mocks.fetchMetaLeadDetails).not.toHaveBeenCalled();
    expect(mocks.ingestPortalLead).not.toHaveBeenCalled();
  });

  it('skips leadgen ingestion when the linked account is paused or trial expired', async () => {
    mocks.fromMock.mockImplementation((table: string) => {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    subscription_status: 'paused',
                    current_period_end: null,
                  },
                  error: null,
                }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () =>
                Promise.resolve({
                  data: [
                    {
                      account_id: 'acc-paused',
                      access_token_enc: 'enc_page_tok',
                    },
                  ],
                  error: null,
                }),
            }),
          }),
        }),
      };
    });

    await processLeadgenEntries([
      {
        id: 'page_999',
        changes: [
          {
            field: 'leadgen',
            value: { leadgen_id: 'lead_333', page_id: 'page_999' },
          },
        ],
      },
    ]);

    expect(mocks.decryptToken).not.toHaveBeenCalled();
    expect(mocks.fetchMetaLeadDetails).not.toHaveBeenCalled();
    expect(mocks.ingestPortalLead).not.toHaveBeenCalled();
  });
});
