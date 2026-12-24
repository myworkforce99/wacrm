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

const { default: SocialMediaPage } = await import('./page');

describe('/social-media page SSR guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects unauthenticated callers to /login?next=%2Fsocial-media', async () => {
    mocks.getCurrentAccount.mockRejectedValue(new UnauthorizedError());

    await expect(SocialMediaPage()).rejects.toThrow(
      'NEXT_REDIRECT:/login?next=%2Fsocial-media'
    );
  });

  it('renders UnlinkedWorkspaceState instead of 500 when signed-in user has no workspace', async () => {
    mocks.getCurrentAccount.mockRejectedValue(
      new ForbiddenError('Profile is not linked to an account')
    );
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'u-1', email: 'user@example.com' } },
    });
    mocks.isSuperAdminUser.mockResolvedValue(false);

    const element = await SocialMediaPage();
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {element}
      </NextIntlClientProvider>
    );

    expect(html).toContain(enMessages.UnlinkedWorkspace.title);
    expect(html).not.toContain('/super-admin');
  });
});
