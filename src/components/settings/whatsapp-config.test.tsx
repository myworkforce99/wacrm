import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { WhatsAppConfig } from './whatsapp-config';
import enMessages from '../../../messages/en.json';

const authMock = vi.hoisted(() => ({
  user: { id: 'user-1' },
  accountId: 'acc-1',
  loading: false,
  profileLoading: false,
  canEditSettings: true,
}));

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => authMock,
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: 'cfg-1',
              account_id: 'acc-1',
              phone_number_id: '12345',
              waba_id: '67890',
              status: 'connected',
              onboarding_method: 'embedded_signup',
            },
            error: null,
          }),
        }),
      }),
    }),
  }),
}));

describe('WhatsAppConfig UI component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.canEditSettings = true;
  });

  it('renders loading state initially or panel head without manual developer forms', () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <WhatsAppConfig />
      </NextIntlClientProvider>
    );
    expect(html).toContain('WhatsApp connection');
    expect(html).not.toContain('Advanced: Connect manually');
    expect(html).not.toContain('Setup Instructions');
    expect(html).not.toContain('Webhook Callback URL');
    expect(html).not.toContain('Mirror inbound media');
  });

  it('hides the Connect WhatsApp button when user lacks edit permissions', () => {
    authMock.canEditSettings = false;
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <WhatsAppConfig />
      </NextIntlClientProvider>
    );
    // Connect WhatsApp card should not be present when canEditSettings is false
    expect(html).not.toContain('Connect WhatsApp in seconds');
  });
});
