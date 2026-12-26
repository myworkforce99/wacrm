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

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { signOut: vi.fn() },
  }),
}));

const { default: BillingPage } = await import('./page');
const { default: BillingActions } = await import('./billing-actions');

describe('/billing page & actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects unauthenticated callers to /login?next=%2Fbilling', async () => {
    mocks.getCurrentAccount.mockRejectedValue(new UnauthorizedError());

    await expect(BillingPage()).rejects.toThrow(
      'NEXT_REDIRECT:/login?next=%2Fbilling'
    );
  });

  it('renders unlinked workspace state with Super Admin link instead of redirecting in a loop', async () => {
    mocks.getCurrentAccount.mockRejectedValue(
      new ForbiddenError('Profile is not linked to an account')
    );
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'sa-1', email: 'ops@example.com' } },
    });
    mocks.isSuperAdminUser.mockResolvedValue(true);

    const element = await BillingPage();
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {element}
      </NextIntlClientProvider>
    );

    expect(html).toContain(enMessages.UnlinkedWorkspace.title);
    expect(html).toContain('/super-admin');
    expect(html).toContain(enMessages.UnlinkedWorkspace.signOut);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('hides checkout/portal CTAs for non-owners and keeps Sign Out accessible', () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <BillingActions
          status="canceled"
          planTier="starter"
          isOwner={false}
          hasStripeCustomer={true}
        />
      </NextIntlClientProvider>
    );

    expect(html).toContain(enMessages.BillingPage.ownerOnlyTitle);
    expect(html).toContain(enMessages.BillingPage.signOut);
    expect(html).not.toContain(enMessages.BillingPage.reactivateCta);
    expect(html).not.toContain(enMessages.BillingPage.manageExisting);
  });

  it('renders checkout/portal CTAs and Sign Out for workspace owners', () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <BillingActions
          status="canceled"
          planTier="growth"
          isOwner={true}
          hasStripeCustomer={true}
        />
      </NextIntlClientProvider>
    );

    expect(html).toContain(enMessages.BillingPage.reactivateCta);
    expect(html).toContain(enMessages.BillingPage.manageExisting);
    expect(html).toContain(enMessages.BillingPage.signOut);
  });
});
