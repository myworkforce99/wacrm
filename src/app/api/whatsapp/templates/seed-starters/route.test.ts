import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { MetaTemplateSyncError } from '@/lib/whatsapp/templates-provision';

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  checkRateLimit: vi.fn(),
  decrypt: vi.fn(),
  getPlatformMetaConfig: vi.fn(),
  syncMetaTemplatesToAccount: vi.fn(),
  seedStarterTemplatesForAccount: vi.fn(),
  single: vi.fn(),
}));

vi.mock('@/lib/auth/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/account')>();
  return {
    ...actual,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  rateLimitResponse: () => new Response('Rate limited', { status: 429 }),
  RATE_LIMITS: { adminAction: { limit: 30, windowMs: 60000 } },
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: mocks.decrypt,
}));

vi.mock('@/lib/platform/config', () => ({
  getPlatformMetaConfig: mocks.getPlatformMetaConfig,
}));

vi.mock('@/lib/whatsapp/templates-provision', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/whatsapp/templates-provision')>();
  return {
    ...actual,
    syncMetaTemplatesToAccount: mocks.syncMetaTemplatesToAccount,
    seedStarterTemplatesForAccount: mocks.seedStarterTemplatesForAccount,
  };
});

describe('POST /api/whatsapp/templates/seed-starters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockReturnValue({ success: true });
    mocks.getPlatformMetaConfig.mockResolvedValue({
      whatsappTemplatesDryRun: false,
    });
    mocks.decrypt.mockReturnValue('plain-token');
    mocks.single.mockResolvedValue({
      data: { waba_id: '2200385204168928', access_token: 'enc-token' },
      error: null,
    });
    mocks.requireRole.mockResolvedValue({
      accountId: 'acc-1',
      userId: 'user-1',
      supabase: {
        from: () => ({
          select: () => ({
            eq: () => ({
              single: mocks.single,
            }),
          }),
        }),
      },
    });
  });

  it('surfaces MetaTemplateSyncError instead of claiming starters are installed', async () => {
    mocks.syncMetaTemplatesToAccount.mockRejectedValue(
      new MetaTemplateSyncError(
        'Meta cannot find WhatsApp Business Account ID 2200385204168928.',
        400,
        {
          code: 100,
          subcode: 33,
          fbtrace_id: 'TRACE-1',
          step: 'sync_templates',
          field: 'waba_id',
          message: 'Unsupported get request',
        }
      )
    );

    const res = await POST();
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('2200385204168928');
    expect(json.meta).toMatchObject({ code: 100, subcode: 33 });
    expect(mocks.seedStarterTemplatesForAccount).not.toHaveBeenCalled();
  });

  it('syncs Meta templates first and submits missing starters', async () => {
    mocks.syncMetaTemplatesToAccount.mockResolvedValue({
      success: true,
      total: 0,
      inserted: 0,
      updated: 0,
      deleted: 4,
      errors: [],
      truncated: false,
      syncedTemplates: [],
    });
    mocks.seedStarterTemplatesForAccount.mockResolvedValue({
      submitted: 4,
      skipped: 0,
      failed: [],
    });

    const res = await POST();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      success: true,
      submitted: 4,
      skipped: 0,
      failed: [],
      dry_run: false,
    });
    expect(mocks.syncMetaTemplatesToAccount).toHaveBeenCalledTimes(1);
    expect(mocks.seedStarterTemplatesForAccount).toHaveBeenCalledTimes(1);
  });
});
