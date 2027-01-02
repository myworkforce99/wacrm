import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, UnauthorizedError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  getUser: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    getCurrentAccount: mocks.getCurrentAccount,
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
  }),
}));

const { enforceGrowthToolsAccess } = await import('./growth-tools-guard');

describe('enforceGrowthToolsAccess', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects unauthenticated callers to /login with next param', async () => {
    mocks.getCurrentAccount.mockRejectedValue(new UnauthorizedError());

    await expect(enforceGrowthToolsAccess('/automations')).rejects.toThrow(
      'NEXT_REDIRECT:/login?next=%2Fautomations'
    );
  });

  it('redirects agent role to /dashboard?notice=growth_tools_restricted', async () => {
    mocks.getCurrentAccount.mockResolvedValue({
      account: {},
      accountId: 'acc-1',
      role: 'agent',
    });

    await expect(enforceGrowthToolsAccess('/broadcasts')).rejects.toThrow(
      'NEXT_REDIRECT:/dashboard?notice=growth_tools_restricted'
    );
  });

  it.each(['owner', 'admin', 'viewer'] as const)(
    'allows %s role to access growth tools',
    async (role) => {
      mocks.getCurrentAccount.mockResolvedValue({
        account: {},
        accountId: 'acc-1',
        role,
      });

      await expect(enforceGrowthToolsAccess('/flows')).resolves.toBeUndefined();
      expect(mocks.redirect).not.toHaveBeenCalled();
    }
  );

  it('does not redirect signed-in unlinked accounts (falls back safely)', async () => {
    mocks.getCurrentAccount.mockRejectedValue(new ForbiddenError('Unlinked'));
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'u-1' } } });

    await expect(enforceGrowthToolsAccess('/agents')).resolves.toBeUndefined();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
