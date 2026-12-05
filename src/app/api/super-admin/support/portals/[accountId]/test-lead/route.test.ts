import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  ingestPortalLead: vi.fn(),
}));

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));

vi.mock('@/lib/integrations/ingest-lead', () => ({
  ingestPortalLead: mocks.ingestPortalLead,
}));

import { POST } from './route';

describe('POST /api/super-admin/support/portals/[accountId]/test-lead', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-super-admins with 403', async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new ForbiddenError());
    const res = await POST(
      new Request(
        'http://localhost/api/super-admin/support/portals/acc-1/test-lead',
        { method: 'POST' }
      ),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );
    expect(res.status).toBe(403);
  });

  it('injects synthetic test lead via ingestPortalLead and logs audit', async () => {
    mocks.requireSuperAdmin.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@propflow.io',
      admin: {
        from: (table: string) => {
          if (table === 'accounts') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: { id: 'acc-1', name: 'Skyline Realty' },
                      error: null,
                    }),
                }),
              }),
            };
          }
          return { insert: () => Promise.resolve({ error: null }) };
        },
      },
    });
    mocks.ingestPortalLead.mockResolvedValue({
      contactId: 'ct-99',
      conversationId: 'cv-99',
      created: true,
      source: '99acres',
    });

    const res = await POST(
      new Request(
        'http://localhost/api/super-admin/support/portals/acc-1/test-lead',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: '99acres',
            name: 'Test Buyer',
            phone: '+919876543210',
            configuration: '3BHK',
            budget_max: 15000000,
          }),
        }
      ),
      { params: Promise.resolve({ accountId: 'acc-1' }) }
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      success: true,
      is_test: true,
      result: { contactId: 'ct-99', conversationId: 'cv-99', created: true },
    });
    expect(mocks.ingestPortalLead).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-1',
        lead: expect.objectContaining({
          source: '99acres',
          name: 'Test Buyer',
          configuration: '3BHK',
          budget_max: 15000000,
        }),
      })
    );
  });
});
