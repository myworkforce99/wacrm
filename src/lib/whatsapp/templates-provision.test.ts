import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MetaApiError } from '@/lib/whatsapp/meta-api';
import { validateTemplatePayload } from './template-validators';
import {
  MetaTemplateSyncError,
  STARTER_TEMPLATES,
  provisionTemplatesAfterConnect,
  seedStarterTemplatesForAccount,
  syncMetaTemplatesToAccount,
} from './templates-provision';

const mocks = vi.hoisted(() => ({
  submitMessageTemplate: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock('@/lib/whatsapp/meta-api', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/whatsapp/meta-api')>();
  return {
    ...actual,
    submitMessageTemplate: mocks.submitMessageTemplate,
  };
});

function createSupabaseMock(existingRows: Array<Record<string, unknown>> = []) {
  const insertedRows: Array<Record<string, unknown>> = [];
  const updatedRows: Array<{ id: string; row: Record<string, unknown> }> = [];
  const deletedIds: string[] = [];

  const client = {
    from: vi.fn(() => ({
      select: vi.fn((cols: string) => {
        if (
          cols === 'name, language' ||
          cols === 'id, name, language, meta_template_id'
        ) {
          return {
            eq: vi.fn().mockResolvedValue({ data: existingRows, error: null }),
          };
        }
        // syncMetaTemplatesToAccount lookup: .eq('account_id', ...).eq('name', ...).eq('language', ...).maybeSingle()
        return {
          eq: vi.fn(() => ({
            eq: vi.fn((_c2: string, nameVal: string) => ({
              eq: vi.fn((_c3: string, langVal: string) => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data:
                    existingRows.find(
                      (r) => r.name === nameVal && r.language === langVal
                    ) ?? null,
                  error: null,
                }),
              })),
            })),
          })),
        };
      }),
      insert: vi.fn((row: Record<string, unknown>) => {
        insertedRows.push(row);
        return Promise.resolve({ error: null });
      }),
      update: vi.fn((row: Record<string, unknown>) => ({
        eq: vi.fn((_col: string, id: string) => {
          updatedRows.push({ id, row });
          return Promise.resolve({ error: null });
        }),
      })),
      delete: vi.fn(() => ({
        eq: vi.fn(() => ({
          in: vi.fn((_col: string, ids: string[]) => {
            deletedIds.push(...ids);
            return Promise.resolve({ error: null });
          }),
        })),
      })),
    })),
  };

  return {
    supabase: client as unknown as SupabaseClient,
    insertedRows,
    updatedRows,
    deletedIds,
  };
}

describe('STARTER_TEMPLATES', () => {
  it('all starter templates pass validateTemplatePayload', () => {
    expect(STARTER_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    for (const tpl of STARTER_TEMPLATES) {
      expect(() => validateTemplatePayload(tpl)).not.toThrow();
    }
  });
});

describe('syncMetaTemplatesToAccount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mocks.fetchMock);
  });

  it('inserts new templates and updates existing ones from Meta', async () => {
    const { supabase, insertedRows, updatedRows } = createSupabaseMock([
      { id: 'tpl-existing', name: 'hello_world', language: 'en_US' },
    ]);

    mocks.fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: 'meta-1',
            name: 'hello_world',
            language: 'en_US',
            status: 'APPROVED',
            category: 'UTILITY',
            components: [{ type: 'BODY', text: 'Welcome!' }],
            quality_score: { score: 'GREEN' },
          },
          {
            id: 'meta-2',
            name: 'promo_offer',
            language: 'en_US',
            status: 'APPROVED',
            category: 'MARKETING',
            components: [{ type: 'BODY', text: 'Check {{1}}!' }],
          },
        ],
      }),
    });

    const result = await syncMetaTemplatesToAccount({
      supabase,
      accountId: 'acc-1',
      userId: 'user-1',
      wabaId: 'waba-1',
      accessToken: 'tok-1',
    });

    expect(result.success).toBe(true);
    expect(result.total).toBe(2);
    expect(result.inserted).toBe(1);
    expect(result.updated).toBe(1);
    expect(result.deleted).toBe(0);
    expect(updatedRows).toHaveLength(1);
    expect(insertedRows).toHaveLength(1);
    expect(insertedRows[0].account_id).toBe('acc-1');
    expect(insertedRows[0].status).toBe('APPROVED');
  });

  it('prunes Meta-backed rows deleted on Meta while keeping local drafts', async () => {
    const { supabase, deletedIds } = createSupabaseMock([
      {
        id: 'tpl-kept',
        name: 'hello_world',
        language: 'en_US',
        meta_template_id: 'meta-1',
      },
      {
        id: 'tpl-deleted-on-meta',
        name: 'lead_welcome_followup',
        language: 'en_US',
        meta_template_id: 'meta-old',
      },
      {
        id: 'tpl-local-draft',
        name: 'unsent_draft',
        language: 'en_US',
        meta_template_id: null,
      },
    ]);

    mocks.fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: 'meta-1',
            name: 'hello_world',
            language: 'en_US',
            status: 'APPROVED',
            category: 'UTILITY',
            components: [{ type: 'BODY', text: 'Welcome!' }],
          },
        ],
      }),
    });

    const result = await syncMetaTemplatesToAccount({
      supabase,
      accountId: 'acc-1',
      userId: 'user-1',
      wabaId: 'waba-1',
      accessToken: 'tok-1',
    });

    expect(result.deleted).toBe(1);
    expect(deletedIds).toEqual(['tpl-deleted-on-meta']);
  });

  it('maps Meta Unsupported get request errors into an actionable MetaTemplateSyncError', async () => {
    const { supabase } = createSupabaseMock([]);

    mocks.fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        error: {
          message:
            "Unsupported get request. Object with ID '2200385204168928' does not exist, cannot be loaded due to missing permissions, or does not support this operation.",
          type: 'GraphMethodException',
          code: 100,
          error_subcode: 33,
          fbtrace_id: 'TRACE-99',
        },
      }),
    });

    await expect(
      syncMetaTemplatesToAccount({
        supabase,
        accountId: 'acc-1',
        userId: 'user-1',
        wabaId: '2200385204168928',
        accessToken: 'tok-1',
      })
    ).rejects.toMatchObject({
      name: 'MetaTemplateSyncError',
      status: 400,
      message: expect.stringContaining('2200385204168928'),
      meta: expect.objectContaining({
        code: 100,
        subcode: 33,
        step: 'sync_templates',
        field: 'waba_id',
        fbtrace_id: 'TRACE-99',
      }),
    });
    expect(MetaTemplateSyncError).toBeDefined();
  });
});

describe('seedStarterTemplatesForAccount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips templates already present and submits missing ones', async () => {
    const { supabase, insertedRows } = createSupabaseMock([
      { name: 'lead_welcome_followup', language: 'en_US' },
    ]);

    let seq = 1;
    mocks.submitMessageTemplate.mockImplementation(async () => ({
      id: `meta-new-${seq++}`,
      status: 'PENDING',
    }));

    const result = await seedStarterTemplatesForAccount({
      supabase,
      accountId: 'acc-1',
      userId: 'user-1',
      wabaId: 'waba-1',
      accessToken: 'tok-1',
    });

    expect(result.skipped).toBe(1);
    expect(result.submitted).toBe(STARTER_TEMPLATES.length - 1);
    expect(result.failed).toHaveLength(0);
    expect(insertedRows).toHaveLength(STARTER_TEMPLATES.length - 1);
    expect(insertedRows[0].status).toBe('PENDING');
  });

  it('supports dryRun without calling Meta', async () => {
    const { supabase, insertedRows } = createSupabaseMock([]);

    const result = await seedStarterTemplatesForAccount({
      supabase,
      accountId: 'acc-1',
      userId: 'user-1',
      wabaId: 'waba-1',
      accessToken: 'tok-1',
      dryRun: true,
    });

    expect(mocks.submitMessageTemplate).not.toHaveBeenCalled();
    expect(result.submitted).toBe(STARTER_TEMPLATES.length);
    expect(String(insertedRows[0].meta_template_id)).toMatch(/^dry-run-/);
  });

  it('includes MetaApiError details when submission fails (e.g. deleted template cooldown)', async () => {
    const { supabase } = createSupabaseMock([]);

    mocks.submitMessageTemplate.mockRejectedValue(
      new MetaApiError('Invalid parameter', {
        code: 100,
        httpStatus: 400,
        details: 'Content cannot be created for 4 weeks after deletion.',
      })
    );

    const result = await seedStarterTemplatesForAccount({
      supabase,
      accountId: 'acc-1',
      userId: 'user-1',
      wabaId: 'waba-1',
      accessToken: 'tok-1',
    });

    expect(result.submitted).toBe(0);
    expect(result.failed).toHaveLength(STARTER_TEMPLATES.length);
    expect(result.failed[0].message).toContain(
      'Invalid parameter (Content cannot be created for 4 weeks after deletion.)'
    );
  });
});

describe('provisionTemplatesAfterConnect', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mocks.fetchMock);
  });

  it('syncs existing custom templates without auto-submitting starters', async () => {
    const { supabase } = createSupabaseMock([]);

    mocks.fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: 'meta-custom',
            name: 'my_custom_brochure',
            language: 'en_US',
            status: 'APPROVED',
            category: 'MARKETING',
            components: [{ type: 'BODY', text: 'Brochure' }],
          },
        ],
      }),
    });

    const res = await provisionTemplatesAfterConnect({
      supabase,
      accountId: 'acc-1',
      userId: 'user-1',
      wabaId: 'waba-1',
      accessToken: 'tok-1',
    });

    expect(res.sync.total).toBe(1);
    expect(res.starters).toBeNull();
    expect(mocks.submitMessageTemplate).not.toHaveBeenCalled();
  });

  it('auto-submits starter templates when WABA only has hello_world', async () => {
    const { supabase } = createSupabaseMock([]);

    mocks.fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: 'meta-hw',
            name: 'hello_world',
            language: 'en_US',
            status: 'APPROVED',
            category: 'UTILITY',
            components: [{ type: 'BODY', text: 'Hello World' }],
          },
        ],
      }),
    });
    mocks.submitMessageTemplate.mockResolvedValue({
      id: 'meta-starter-1',
      status: 'PENDING',
    });

    const res = await provisionTemplatesAfterConnect({
      supabase,
      accountId: 'acc-1',
      userId: 'user-1',
      wabaId: 'waba-1',
      accessToken: 'tok-1',
    });

    expect(res.sync.total).toBe(1);
    expect(res.starters).not.toBeNull();
    expect(res.starters!.submitted).toBe(STARTER_TEMPLATES.length);
  });
});
