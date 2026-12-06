// ============================================================
// Platform Kill-Switches & Incident Banner status reader.
//
// Reads `public.platform_settings` (`id = 'default'`) with a short
// in-memory TTL cache (15s) so tenant-facing routes (`auto-reply`,
// `broadcast`, `social/publish`, `DashboardShell`) enforce global
// outage kill-switches and display maintenance banners without hitting
// the database on every request.
//
// Fails open (defaults all services enabled, banner inactive) if
// service-role env vars are absent (unit tests) or migration 140 has
// not yet been applied.
// ============================================================

import { getSuperAdminClient } from '@/lib/auth/super-admin';

export type MaintenanceBannerTone = 'info' | 'warning' | 'critical';

export interface PlatformControlStatus {
  ai_auto_reply_enabled: boolean;
  broadcasts_enabled: boolean;
  social_publishing_enabled: boolean;
  maintenance_banner_active: boolean;
  maintenance_banner_message: string | null;
  maintenance_banner_tone: MaintenanceBannerTone | null;
}

export const DEFAULT_PLATFORM_CONTROL_STATUS: PlatformControlStatus = {
  ai_auto_reply_enabled: true,
  broadcasts_enabled: true,
  social_publishing_enabled: true,
  maintenance_banner_active: false,
  maintenance_banner_message: null,
  maintenance_banner_tone: null,
};

const CACHE_TTL_MS = 5_000;

let cachedStatus: PlatformControlStatus | null = null;
let cacheExpiresAt = 0;

function normalizeTone(raw: unknown): MaintenanceBannerTone | null {
  if (raw === 'info' || raw === 'warning' || raw === 'critical') return raw;
  return null;
}

/** Invalidate the in-process status cache after Super Admin updates. */
export function invalidatePlatformControlStatusCache(): void {
  cachedStatus = null;
  cacheExpiresAt = 0;
}

/**
 * Load platform-wide kill-switches and maintenance banner state.
 * Uses a 15s in-process cache unless `forceRefresh` is true.
 */
export async function loadPlatformControlStatus(opts?: {
  forceRefresh?: boolean;
}): Promise<PlatformControlStatus> {
  const now = Date.now();
  if (!opts?.forceRefresh && cachedStatus && now < cacheExpiresAt) {
    return cachedStatus;
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return DEFAULT_PLATFORM_CONTROL_STATUS;
  }

  try {
    const admin = getSuperAdminClient();
    const { data, error } = await admin
      .from('platform_settings')
      .select(
        'ai_auto_reply_enabled, broadcasts_enabled, social_publishing_enabled, maintenance_banner_active, maintenance_banner_message, maintenance_banner_tone'
      )
      .eq('id', 'default')
      .maybeSingle();

    if (error || !data) {
      return DEFAULT_PLATFORM_CONTROL_STATUS;
    }

    const status: PlatformControlStatus = {
      ai_auto_reply_enabled: data.ai_auto_reply_enabled !== false,
      broadcasts_enabled: data.broadcasts_enabled !== false,
      social_publishing_enabled: data.social_publishing_enabled !== false,
      maintenance_banner_active: data.maintenance_banner_active === true,
      maintenance_banner_message:
        typeof data.maintenance_banner_message === 'string' &&
        data.maintenance_banner_message.trim()
          ? data.maintenance_banner_message.trim()
          : null,
      maintenance_banner_tone: normalizeTone(data.maintenance_banner_tone),
    };

    cachedStatus = status;
    cacheExpiresAt = now + CACHE_TTL_MS;
    return status;
  } catch {
    return DEFAULT_PLATFORM_CONTROL_STATUS;
  }
}

export type PlatformServiceFlag =
  'ai_auto_reply_enabled' | 'broadcasts_enabled' | 'social_publishing_enabled';

/**
 * Convenience predicate checking whether a specific platform service
 * kill-switch is currently enabled.
 */
export async function isPlatformServiceEnabled(
  service: PlatformServiceFlag
): Promise<boolean> {
  const status = await loadPlatformControlStatus();
  return status[service];
}
