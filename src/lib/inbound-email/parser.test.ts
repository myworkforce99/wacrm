import { beforeEach, describe, expect, it, vi } from 'vitest';
import { detectGmailConfirmation, parseInboundEmailEvent } from './parser';

const mocks = vi.hoisted(() => ({
  loadAiConfig: vi.fn(),
  generateGemini: vi.fn(),
}));

vi.mock('@/lib/ai/config', () => ({
  loadAiConfig: mocks.loadAiConfig,
}));

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({}),
}));

vi.mock('@/lib/ai/providers/gemini', () => ({
  generateGemini: mocks.generateGemini,
}));

describe('detectGmailConfirmation', () => {
  it('extracts confirmation link and code from Gmail forwarding confirmation emails', () => {
    const res = detectGmailConfirmation(
      'Gmail Forwarding Confirmation - Receive Mail from user@gmail.com',
      'Confirmation code: 48291034\nPlease click the link below to confirm:\nhttps://mail-settings.google.com/mail/vf-abc123',
      'forwarding-noreply@google.com'
    );

    expect(res).toEqual({
      confirmationCode: '48291034',
      confirmationUrl: 'https://mail-settings.google.com/mail/vf-abc123',
    });
  });

  it('returns null for normal lead emails', () => {
    const res = detectGmailConfirmation(
      'New 99acres Lead',
      'Name: Amit\nPhone: +919876543210'
    );
    expect(res).toBeNull();
  });
});

describe('parseInboundEmailEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadAiConfig.mockResolvedValue(null);
  });

  it('parses 99acres regex fields including budget, location, and BHK', async () => {
    const event = await parseInboundEmailEvent(
      'acc-1',
      'New Enquiry on 99acres for Skyline Residency',
      'Name: Priya Nair\nMobile: 9876543210\nEmail: priya@example.com\nLocation: Whitefield\nBudget: 1.5 Cr\nLooking for 3 BHK apartment'
    );

    expect(event).toEqual({
      kind: 'lead',
      lead: expect.objectContaining({
        source: '99acres',
        name: 'Priya Nair',
        phone: '9876543210',
        email: 'priya@example.com',
        location_preference: 'Whitefield',
        configuration: '3BHK',
        budget_max: 15000000,
      }),
    });
  });

  it('uses Gemini fallback when regex cannot find phone', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    mocks.generateGemini.mockResolvedValue({
      text: '```json\n{"name":"Karan","phone":"+919812345678","email":"karan@example.com","source":"MagicBricks","location_preference":"Gurgaon","configuration":"2BHK","budget":"90 L"}\n```',
      usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
    });

    const event = await parseInboundEmailEvent(
      'acc-1',
      'Property Query',
      'Please reach out to Karan regarding the Gurgaon 2BHK unit.'
    );

    expect(event).toEqual({
      kind: 'lead',
      lead: expect.objectContaining({
        name: 'Karan',
        phone: '+919812345678',
        source: 'MagicBricks',
        configuration: '2BHK',
        budget_max: 9000000,
      }),
    });
  });
});
