import { NextResponse } from 'next/server';
import { loadPlanCatalog, toPublicPlanCatalog } from '@/lib/billing/catalog';

export const dynamic = 'force-dynamic';

/**
 * GET /api/platform/plans
 *
 * Publicly readable, cached snapshot of active plan definitions and
 * default new-user trial settings (excludes internal Stripe Price IDs).
 */
export async function GET() {
  const catalog = await loadPlanCatalog();
  return NextResponse.json(toPublicPlanCatalog(catalog), {
    headers: {
      'Cache-Control': 'public, max-age=15, stale-while-revalidate=30',
    },
  });
}
