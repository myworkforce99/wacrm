import { NextResponse } from 'next/server';
import { loadPlatformControlStatus } from '@/lib/platform/status';
import { getPublicPlatformConfig } from '@/lib/platform/config';

/**
 * GET /api/platform/status
 *
 * Lightweight, short-cached status endpoint used by `DashboardShell`,
 * `MaintenanceBanner`, `BrandProvider`, `EmbeddedWhatsAppConnect`, and
 * `BrowserNotificationsCard` to fetch maintenance banners and non-secret
 * runtime branding/integration IDs. Exposes no tenant data or secrets.
 */
export async function GET() {
  const [status, publicCfg] = await Promise.all([
    loadPlatformControlStatus(),
    getPublicPlatformConfig(),
  ]);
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
      branding: publicCfg.branding,
      public_config: {
        meta_app_id: publicCfg.meta_app_id,
        meta_es_config_id: publicCfg.meta_es_config_id,
        meta_social_config_id: publicCfg.meta_social_config_id,
        vapid_public_key: publicCfg.vapid_public_key,
        inbound_email_domain: publicCfg.inbound_email_domain,
      },
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=5, must-revalidate',
      },
    }
  );
}
