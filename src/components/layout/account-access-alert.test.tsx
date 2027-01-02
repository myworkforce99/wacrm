import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import enMessages from '../../../messages/en.json';

const h = vi.hoisted(() => ({
  authState: {
    accountStatus: 'ready' as 'loading' | 'ready' | 'unlinked' | 'error',
    accountStatusDetail: null as string | null,
    refreshProfile: vi.fn(),
  },
  isOnline: true,
}));

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => h.authState,
}));

vi.mock('@/hooks/use-online-status', async () => {
  const actual = await vi.importActual<
    typeof import('@/hooks/use-online-status')
  >('@/hooks/use-online-status');
  return {
    ...actual,
    useOnlineStatus: () => h.isOnline,
  };
});

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => {
    const table = enMessages.AccountAccess as Record<string, string>;
    return table[key] ?? key;
  },
}));

import { AccountAccessAlert } from './account-access-alert';

describe('AccountAccessAlert', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.authState.accountStatus = 'ready';
    h.authState.accountStatusDetail = null;
    h.isOnline = true;
  });

  it('renders nothing when online and accountStatus is ready', () => {
    const html = renderToStaticMarkup(React.createElement(AccountAccessAlert));
    expect(html).toBe('');
  });

  it('renders calm offline banner without exposing raw Supabase hostname on network failure', () => {
    h.authState.accountStatus = 'error';
    h.authState.accountStatusDetail =
      'TypeError: Failed to fetch (eielslitcyiknuupzwcf.supabase.co)';

    const html = renderToStaticMarkup(React.createElement(AccountAccessAlert));
    expect(html).toContain('You are offline');
    expect(html).not.toContain('eielslitcyiknuupzwcf.supabase.co');
    expect(html).not.toContain('Could not load your permissions');
  });

  it('renders offline banner immediately when browser is offline', () => {
    h.isOnline = false;
    h.authState.accountStatus = 'loading';

    const html = renderToStaticMarkup(React.createElement(AccountAccessAlert));
    expect(html).toContain('You are offline');
  });

  it('preserves diagnostic details for non-network account errors while online', () => {
    h.isOnline = true;
    h.authState.accountStatus = 'error';
    h.authState.accountStatusDetail = 'PGRST200: schema cache miss';

    const html = renderToStaticMarkup(React.createElement(AccountAccessAlert));
    expect(html).toContain('Could not load your permissions');
    expect(html).toContain('PGRST200: schema cache miss');
  });
});
