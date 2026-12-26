// ============================================================
// GET /api/health
//
// Unauthenticated lightweight liveness & DB readiness probe for
// Docker, Kubernetes, Vercel, and uptime monitors. Never leaks
// secrets or internal error stacks.
// ============================================================

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';

export const dynamic = 'force-dynamic';

export async function GET() {
  const timestamp = new Date().toISOString();

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return NextResponse.json(
      {
        status: 'degraded',
        db: 'unconfigured',
        timestamp,
      },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  }

  try {
    const admin = supabaseAdmin();
    const { error } = await admin
      .from('accounts')
      .select('id', { count: 'exact', head: true })
      .limit(1);

    if (error) {
      console.error('[GET /api/health] db probe failed:', error.message);
      return NextResponse.json(
        {
          status: 'degraded',
          db: 'error',
          timestamp,
        },
        {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
    }

    return NextResponse.json(
      {
        status: 'ok',
        db: 'connected',
        timestamp,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (err) {
    console.error('[GET /api/health] unexpected error:', err);
    return NextResponse.json(
      {
        status: 'degraded',
        db: 'error',
        timestamp,
      },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  }
}
