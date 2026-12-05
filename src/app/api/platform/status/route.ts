import { NextResponse } from 'next/server';
import { loadPlatformControlStatus } from '@/lib/platform/status';

/**
 * GET /api/platform/status
 *
 * Lightweight, short-cached status endpoint used by `DashboardShell`
 * to render active operator maintenance/incident banners. Exposes no
 * tenant data or secrets.
 */
export async function GET() {
  const status = await loadPlatformControlStatus();
  return NextResponse.json(
    {
      maintenance_banner_active: status.maintenance_banner_active,
      maintenance_banner_message: status.maintenance_banner_message,
      maintenance_banner_tone: status.maintenance_banner_tone,
      services: {
        ai_auto_reply_enabled: status.ai_auto_reply_enabled,
        broadcasts_enabled: status.broadcasts_enabled,
        social_publishing_enabled: status.social_publishing_enabled,
      },
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=15, stale-while-revalidate=30',
      },
    }
  );
}
