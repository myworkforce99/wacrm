import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const requireSuperAdminMock = vi.fn();

const socialSelectMock = vi.fn();
const autoSelectMock = vi.fn();

vi.mock('@/lib/auth/super-admin', () => ({
  requireSuperAdmin: (...args: unknown[]) => requireSuperAdminMock(...args),
}));

vi.mock('@/lib/ai/platform', () => ({
  getPlatformAiStatusWithSettings: () =>
    Promise.resolve({
      hasGeminiKey: true,
      hasOpenAiKey: false,
      hasAnthropicKey: false,
      hasEmbeddingsKey: false,
      envProvider: 'gemini',
      envModel: 'gemini-2.5-flash',
    }),
}));

vi.mock('@/lib/platform/config', () => ({
  getPlatformInboundEmailConfig: () =>
    Promise.resolve({ domain: 'capture.example.com', webhookSecret: 'sec' }),
  getPlatformMetaConfig: () =>
    Promise.resolve({
      appId: 'app-1',
      appSecretRaw: 'sec',
      esConfigId: 'es-1',
      socialConfigId: null,
      leadsVerifyToken: null,
      whatsappTemplatesDryRun: false,
    }),
  getPlatformStripeConfig: () =>
    Promise.resolve({
      secretKey: 'sk_test',
      webhookSecret: 'whsec_test',
      paymentMethodTypes: null,
    }),
}));

import { GET } from './route';

describe('GET /api/super-admin/health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSuperAdminMock.mockResolvedValue({
      userId: 'sa-1',
      email: 'ops@example.com',
      admin: {
        from: (table: string) => {
          if (table === 'social_posts') {
            return {
              select: (...args: unknown[]) => {
                socialSelectMock(...args);
                return {
                  eq: () => ({
                    order: () => ({
                      limit: () =>
                        Promise.resolve({
                          data: [
                            {
                              id: 'sp-1',
                              account_id: 'acc-1',
                              social_account_id: 'sa-1',
                              status: 'failed',
                              failure_reason: 'Token expired',
                              retry_count: 2,
                              last_attempt_at: '2026-12-05T10:00:00Z',
                              scheduled_at: '2026-12-05T09:55:00Z',
                              social_account: {
                                platform: 'instagram',
                                display_name: '@skyline',
                              },
                            },
                          ],
                        }),
                    }),
                  }),
                };
              },
            };
          }
          if (table === 'automation_logs') {
            return {
              select: (...args: unknown[]) => {
                autoSelectMock(...args);
                return {
                  eq: () => ({
                    order: () => ({
                      limit: () =>
                        Promise.resolve({
                          data: [
                            {
                              id: 'al-1',
                              account_id: 'acc-1',
                              automation_id: 'auto-1',
                              status: 'failed',
                              error_message: 'Webhook 502',
                              created_at: '2026-12-05T10:00:00Z',
                            },
                          ],
                        }),
                    }),
                  }),
                };
              },
            };
          }
          if (table === 'whatsapp_config') {
            return {
              select: () => ({
                order: () => ({
                  limit: () => Promise.resolve({ data: [] }),
                }),
              }),
            };
          }
          if (table === 'flow_runs') {
            return {
              select: () => ({
                eq: (_col: string, val: string) =>
                  val === 'active'
                    ? {
                        lt: () => Promise.resolve({ count: 3, error: null }),
                      }
                    : Promise.resolve({ count: 1, error: null }),
              }),
            };
          }
          if (table === 'webhook_endpoints') {
            return {
              select: () => ({
                eq: (_col: string, val: boolean) =>
                  val === false
                    ? Promise.resolve({ count: 2, error: null })
                    : {
                        gte: () => Promise.resolve({ count: 1, error: null }),
                      },
              }),
            };
          }
          if (table === 'broadcasts') {
            return {
              select: () => ({
                eq: (_col: string, val: string) =>
                  val === 'sending'
                    ? {
                        lt: () => Promise.resolve({ count: 1, error: null }),
                      }
                    : Promise.resolve({ count: 4, error: null }),
              }),
            };
          }
          if (table === 'automation_pending_executions') {
            return {
              select: () => ({
                in: () => ({
                  lt: () => Promise.resolve({ count: 5, error: null }),
                }),
              }),
            };
          }
          return {
            select: () =>
              Promise.resolve({
                data: [{ id: 'acc-1', name: 'Skyline Realty' }],
              }),
          };
        },
      },
    });
  });

  it('rejects non-super-admins with 403', async () => {
    requireSuperAdminMock.mockRejectedValueOnce(new ForbiddenError());
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it('queries valid social_posts and automation_logs columns and hydrates account_name', async () => {
    const res = await GET();
    expect(res.status).toBe(200);

    const socialCols = socialSelectMock.mock.calls[0]?.[0] as string;
    expect(socialCols).toContain('social_account:social_accounts');
    expect(socialCols.replace(/social_accounts\([^)]*\)/g, '')).not.toMatch(
      /\bplatform\b/
    );

    const autoCols = autoSelectMock.mock.calls[0]?.[0] as string;
    expect(autoCols).toContain('error_message');
    expect(autoCols).not.toMatch(/\berror,/);

    const json = (await res.json()) as {
      failed_social_posts: Array<{ platform: string; account_name: string }>;
      failed_automation_logs: Array<{
        error_message: string;
        account_name: string;
      }>;
      queue_summary: {
        stalled_flow_runs: number;
        failed_flow_runs: number;
        disabled_webhooks: number;
        degraded_webhooks: number;
        stuck_broadcasts: number;
        failed_broadcasts: number;
        overdue_automations: number;
        failed_social_posts: number;
      };
    };
    expect(json.failed_social_posts[0]).toMatchObject({
      platform: 'instagram',
      account_name: 'Skyline Realty',
    });
    expect(json.failed_automation_logs[0]).toMatchObject({
      error_message: 'Webhook 502',
      account_name: 'Skyline Realty',
    });
    expect(json.queue_summary).toEqual({
      stalled_flow_runs: 3,
      failed_flow_runs: 1,
      disabled_webhooks: 2,
      degraded_webhooks: 1,
      stuck_broadcasts: 1,
      failed_broadcasts: 4,
      overdue_automations: 5,
      failed_social_posts: 1,
    });
  });
});
