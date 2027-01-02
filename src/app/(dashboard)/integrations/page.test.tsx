import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../../messages/en.json';
import { ForbiddenError, UnauthorizedError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getUser: vi.fn(),
  isSuperAdminUser: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    getCurrentAccount: mocks.getCurrentAccount,
  };
});

vi.mock('@/lib/auth/super-admin', () => ({
  isSuperAdminUser: mocks.isSuperAdminUser,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
  }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { signOut: vi.fn() },
  }),
}));

const { default: IntegrationsPage } = await import('./page');

describe('/integrations page SSR guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects unauthenticated callers to /login?next=%2Fintegrations', async () => {
    mocks.getCurrentAccount.mockRejectedValue(new UnauthorizedError());

    await expect(IntegrationsPage()).rejects.toThrow(
      'NEXT_REDIRECT:/login?next=%2Fintegrations'
    );
  });

  it('redirects agent and viewer roles to /dashboard?notice=integrations_admin_only', async () => {
    for (const role of ['agent', 'viewer'] as const) {
      mocks.getCurrentAccount.mockResolvedValue({
        account: {},
        accountId: 'acc-1',
        role,
      });

      await expect(IntegrationsPage()).rejects.toThrow(
        'NEXT_REDIRECT:/dashboard?notice=integrations_admin_only'
      );
    }
  });

  it('renders UnlinkedWorkspaceState instead of 500 when signed-in user has no workspace', async () => {
    mocks.getCurrentAccount.mockRejectedValue(
      new ForbiddenError('Profile is not linked to an account')
    );
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'sa-1', email: 'ops@example.com' } },
    });
    mocks.isSuperAdminUser.mockResolvedValue(true);

    const element = await IntegrationsPage();
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {element}
      </NextIntlClientProvider>
    );

    expect(html).toContain(enMessages.UnlinkedWorkspace.title);
    expect(html).toContain('/super-admin');
  });
});
