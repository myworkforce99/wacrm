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

const CronRunSchema = z.object({
  job: z.enum(['site-visits', 'social-posts', 'stale-leads', 'weekly-report']),
});

const CRON_HANDLERS: Record<
  z.infer<typeof CronRunSchema>['job'],
  (request: Request) => Promise<Response>
> = {
  'site-visits': runSiteVisitsCron,
  'social-posts': runSocialPostsCron,
  'stale-leads': runStaleLeadsCron,
  'weekly-report': runWeeklyReportCron,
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

    const cronSecret = process.env.CRON_SECRET?.trim();
    if (!cronSecret) {
      return NextResponse.json(
        { error: 'CRON_SECRET is not configured on the server' },
        { status: 503 }
      );
    }

    const { job } = parsed.data;
    const handler = CRON_HANDLERS[job];
    const startedAt = Date.now();

    const cronReq = new Request(`http://internal/api/cron/${job}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cronSecret}`,
      },
    });

    const cronRes = await handler(cronReq);
    const durationMs = Date.now() - startedAt;
    const rawText = await cronRes.text();

    let parsedResult: unknown = rawText;
    try {
      parsedResult = JSON.parse(rawText);
    } catch {
      // keep raw text fallback
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'cron.triggered',
      targetEntity: 'cron_job',
      targetId: job,
      metadata: {
        status: cronRes.status,
        ok: cronRes.ok,
        duration_ms: durationMs,
      },
      request,
    });

    return NextResponse.json(
      scrubSecrets({
        job,
        ok: cronRes.ok,
        status: cronRes.status,
        duration_ms: durationMs,
        result: parsedResult,
      })
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
