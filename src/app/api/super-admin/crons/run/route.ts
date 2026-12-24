import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';
import { scrubSecrets } from '@/lib/super-admin/scrub';
import { GET as runSiteVisitsCron } from '@/app/api/cron/site-visits/route';
import { GET as runSocialPostsCron } from '@/app/api/cron/social-posts/route';
import { GET as runStaleLeadsCron } from '@/app/api/cron/stale-leads/route';
import { GET as runWeeklyReportCron } from '@/app/api/cron/weekly-report/route';
import { GET as runAutomationsCron } from '@/app/api/automations/cron/route';
import { GET as runFlowsCron } from '@/app/api/flows/cron/route';

const CronRunSchema = z.object({
  job: z.enum([
    'site-visits',
    'social-posts',
    'stale-leads',
    'weekly-report',
    'automations',
    'flows',
  ]),
});

type CronJob = z.infer<typeof CronRunSchema>['job'];

const CRON_HANDLERS: Record<CronJob, (request: Request) => Promise<Response>> =
  {
    'site-visits': runSiteVisitsCron,
    'social-posts': runSocialPostsCron,
    'stale-leads': runStaleLeadsCron,
    'weekly-report': runWeeklyReportCron,
    automations: runAutomationsCron,
    flows: runFlowsCron,
  };

const CRON_URLS: Record<CronJob, string> = {
  'site-visits': 'http://internal/api/cron/site-visits',
  'social-posts': 'http://internal/api/cron/social-posts',
  'stale-leads': 'http://internal/api/cron/stale-leads',
  'weekly-report': 'http://internal/api/cron/weekly-report',
  automations: 'http://internal/api/automations/cron',
  flows: 'http://internal/api/flows/cron',
};

/**
 * POST /api/super-admin/crons/run
 *
 * Server-side manual cron runner for Super Admin operators. Reads
 * `CRON_SECRET` strictly on the server (never exposed to the client) and
 * invokes the corresponding `/api/cron/<job>` handler internally.
 */
export async function POST(request: Request) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();

    const rawBody = await request.json().catch(() => null);
    const parsed = CronRunSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid cron job' },
        { status: 400 }
      );
    }

    const cronSecret =
      process.env.CRON_SECRET?.trim() ||
      process.env.AUTOMATION_CRON_SECRET?.trim();
    if (!cronSecret) {
      return NextResponse.json(
        {
          error:
            'CRON_SECRET or AUTOMATION_CRON_SECRET is not configured on the server',
        },
        { status: 503 }
      );
    }

    const { job } = parsed.data;
    const handler = CRON_HANDLERS[job];
    const startedAt = Date.now();

    const cronReq = new Request(CRON_URLS[job], {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cronSecret}`,
      },
    });

    let cronStatus = 500;
    let cronOk = false;
    let parsedResult: unknown;

    try {
      const cronRes = await handler(cronReq);
      cronStatus = cronRes.status;
      cronOk = cronRes.ok;
      const rawText = await cronRes.text();
      parsedResult = rawText;
      try {
        parsedResult = JSON.parse(rawText);
      } catch {
        // keep raw text fallback
      }
    } catch (handlerErr) {
      parsedResult = {
        error:
          handlerErr instanceof Error
            ? handlerErr.message
            : 'Cron handler threw an unexpected error',
      };
    }
    const durationMs = Date.now() - startedAt;

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'cron.triggered',
      targetEntity: 'cron_job',
      targetId: job,
      metadata: {
        status: cronStatus,
        ok: cronOk,
        duration_ms: durationMs,
      },
      request,
    });

    return NextResponse.json(
      scrubSecrets({
        job,
        ok: cronOk,
        status: cronStatus,
        duration_ms: durationMs,
        result: parsedResult,
      }),
      { status: cronOk ? 200 : 500 }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
