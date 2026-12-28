/**
 * Meta Graph API helpers for Instagram Content Publishing and
 * Facebook Page Posts.
 *
 * Wraps the Graph API v21.0 endpoints used for social posting.
 * All calls are server-side only (API routes) — never import
 * this module from client components.
 *
 * Endpoint reference:
 *   Instagram: POST /{ig-user-id}/media  → /{ig-user-id}/media_publish
 *   Facebook:  POST /{page-id}/photos or /{page-id}/feed
 */

import {
  META_SOCIAL_GRAPH_VERSION,
  META_SOCIAL_GRAPH_BASE,
} from '@/lib/meta/constants';

export const GRAPH_VERSION = META_SOCIAL_GRAPH_VERSION;
export const GRAPH_BASE = META_SOCIAL_GRAPH_BASE;

export interface PublishImageResult {
  success: boolean;
  platform_post_id?: string;
  error?: string;
  errorCode?: number;
  isAuthError?: boolean;
}

function isMetaAuthErrorCode(code: number | undefined): boolean {
  return (
    code === 190 ||
    code === 10 ||
    (code !== undefined && code >= 200 && code <= 299)
  );
}

const IG_POLL_INTERVAL_MS = 1500;
const IG_MAX_POLL_ATTEMPTS = 15;
const IG_PUBLISH_MAX_ATTEMPTS = 4;

function sleep(ms: number): Promise<void> {
  return ms > 0
    ? new Promise((resolve) => setTimeout(resolve, ms))
    : Promise.resolve();
}

function formatMetaError(
  error: { message?: string; error_user_msg?: string } | undefined,
  fallback: string
): string {
  return error?.error_user_msg || error?.message || fallback;
}

function isTransientIgPublishError(error?: {
  code?: number;
  message?: string;
}): boolean {
  if (!error) return false;
  if (error.code === 9007) return true;
  const msg = (error.message ?? '').toLowerCase();
  return (
    msg.includes('media id is not available') ||
    msg.includes('requested resource does not exist') ||
    msg.includes('not ready')
  );
}

/**
 * Polls an Instagram media container until Meta finishes fetching and
 * processing `image_url`, preventing premature `/media_publish` 9007 errors.
 */
async function waitForInstagramContainer(params: {
  containerId: string;
  accessToken: string;
  pollIntervalMs: number;
}): Promise<{ ready: boolean; error?: string }> {
  for (let attempt = 0; attempt < IG_MAX_POLL_ATTEMPTS; attempt++) {
    const statusRes = await fetch(
      `${GRAPH_BASE}/${encodeURIComponent(params.containerId)}?fields=status_code,status&access_token=${encodeURIComponent(
        params.accessToken
      )}`
    );
    const statusData = (await statusRes.json().catch(() => ({}))) as {
      status_code?: string;
      status?: string;
      error?: { message?: string };
    };

    if (
      statusData.status_code === 'FINISHED' ||
      statusData.status_code === 'PUBLISHED'
    ) {
      return { ready: true };
    }
    if (
      statusData.status_code === 'ERROR' ||
      statusData.status_code === 'EXPIRED'
    ) {
      return {
        ready: false,
        error:
          statusData.status ??
          statusData.error?.message ??
          `Instagram media container ${statusData.status_code.toLowerCase()}`,
      };
    }

    if (attempt < IG_MAX_POLL_ATTEMPTS - 1) {
      await sleep(params.pollIntervalMs);
    }
  }

  // If Meta never reported FINISHED within the poll window (or omitted
  // status_code), still allow publish attempts to proceed and report any error.
  return { ready: true };
}

/**
 * Publishes a single-image post to an Instagram Business account.
 * Instagram requires a two-step flow:
 *   1. Create a media container (returns a container ID).
 *   2. Wait for container processing (`FINISHED`), then publish the container.
 */
export async function publishInstagramPost(params: {
  igUserId: string;
  accessToken: string;
  imageUrl: string; // Must be a publicly reachable URL
  caption?: string;
  pollIntervalMs?: number;
}): Promise<PublishImageResult> {
  const pollIntervalMs = params.pollIntervalMs ?? IG_POLL_INTERVAL_MS;

  if (!/^https:\/\//i.test(params.imageUrl)) {
    return {
      success: false,
      error: 'Media URL must be a publicly reachable HTTPS URL',
    };
  }

  try {
    // Step 1: Create container
    const containerRes = await fetch(`${GRAPH_BASE}/${params.igUserId}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_url: params.imageUrl,
        caption: params.caption ?? '',
        access_token: params.accessToken,
      }),
    });
    const containerData = (await containerRes.json()) as {
      id?: string;
      error?: { code?: number; message?: string; error_user_msg?: string };
    };
    if (!containerRes.ok || !containerData.id) {
      const errorCode = containerData.error?.code;
      return {
        success: false,
        error: formatMetaError(
          containerData.error,
          'Container creation failed'
        ),
        errorCode,
        isAuthError: isMetaAuthErrorCode(errorCode),
      };
    }

    // Step 2: Wait for Meta to finish downloading/processing the media
    const readiness = await waitForInstagramContainer({
      containerId: containerData.id,
      accessToken: params.accessToken,
      pollIntervalMs,
    });
    if (!readiness.ready) {
      return {
        success: false,
        error: readiness.error ?? 'Media container processing failed',
      };
    }

    // Step 3: Publish container (retrying brief Meta CDN propagation races)
    let lastError: string | undefined;
    let lastErrorCode: number | undefined;
    for (let attempt = 0; attempt < IG_PUBLISH_MAX_ATTEMPTS; attempt++) {
      const publishRes = await fetch(
        `${GRAPH_BASE}/${params.igUserId}/media_publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creation_id: containerData.id,
            access_token: params.accessToken,
          }),
        }
      );
      const publishData = (await publishRes.json()) as {
        id?: string;
        error?: { code?: number; message?: string; error_user_msg?: string };
      };
      if (publishRes.ok && publishData.id) {
        return { success: true, platform_post_id: publishData.id };
      }

      lastError = formatMetaError(publishData.error, 'Publish failed');
      lastErrorCode = publishData.error?.code;
      if (
        attempt < IG_PUBLISH_MAX_ATTEMPTS - 1 &&
        isTransientIgPublishError(publishData.error)
      ) {
        await sleep(pollIntervalMs);
        continue;
      }
      break;
    }

    const isNonJpegUrl = /\.(png|webp|gif)(?:$|\?)/i.test(params.imageUrl);
    const errorMessage =
      lastError &&
      isNonJpegUrl &&
      (lastError.toLowerCase().includes('not ready') ||
        lastError.toLowerCase().includes('not available') ||
        lastError.toLowerCase().includes('does not exist'))
        ? `${lastError} (Instagram requires JPEG images — please re-upload the image so it is auto-converted to JPEG.)`
        : (lastError ?? 'Publish failed');

    return {
      success: false,
      error: errorMessage,
      errorCode: lastErrorCode,
      isAuthError: isMetaAuthErrorCode(lastErrorCode),
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error ? err.message : 'Network error during publish',
    };
  }
}

/**
 * Publishes a photo post to a Facebook Page.
 */
export async function publishFacebookPost(params: {
  pageId: string;
  accessToken: string;
  imageUrl: string;
  caption?: string;
}): Promise<PublishImageResult> {
  if (!/^https:\/\//i.test(params.imageUrl)) {
    return {
      success: false,
      error: 'Media URL must be a publicly reachable HTTPS URL',
    };
  }

  try {
    const res = await fetch(`${GRAPH_BASE}/${params.pageId}/photos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: params.imageUrl,
        message: params.caption ?? '',
        access_token: params.accessToken,
      }),
    });
    const data = (await res.json()) as {
      post_id?: string;
      id?: string;
      error?: { code?: number; message?: string; error_user_msg?: string };
    };
    const postId = data.post_id ?? data.id;
    if (!res.ok || !postId) {
      const errorCode = data.error?.code;
      return {
        success: false,
        error: formatMetaError(data.error, 'Publish failed'),
        errorCode,
        isAuthError: isMetaAuthErrorCode(errorCode),
      };
    }
    return { success: true, platform_post_id: postId };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error ? err.message : 'Network error during publish',
    };
  }
}

/**
 * Subscribe a Facebook Page to `leadgen` webhooks for this app.
 */
export async function subscribePageToLeadgen(params: {
  pageId: string;
  pageAccessToken: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(
      `${GRAPH_BASE}/${params.pageId}/subscribed_apps?subscribed_fields=leadgen&access_token=${encodeURIComponent(
        params.pageAccessToken
      )}`,
      { method: 'POST' }
    );
    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string };
    };
    if (!res.ok || data.success === false) {
      return {
        success: false,
        error: data.error?.message ?? `Meta subscribe failed (${res.status})`,
      };
    }
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export interface MetaLeadDetailsResult {
  leadgen_id: string;
  form_id?: string;
  full_name?: string;
  phone_number?: string;
  email?: string;
  budget?: string;
  bhk?: string;
}

/**
 * Fetch lead form field answers for a `leadgen_id` via Graph API.
 */
export async function fetchMetaLeadDetails(params: {
  leadgenId: string;
  accessToken: string;
}): Promise<MetaLeadDetailsResult | null> {
  const res = await fetch(
    `${GRAPH_BASE}/${encodeURIComponent(params.leadgenId)}?fields=id,created_time,form_id,field_data&access_token=${encodeURIComponent(
      params.accessToken
    )}`
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    console.error('[meta-leads] Graph API fetch failed:', res.status, errBody);
    return null;
  }

  const data = (await res.json()) as {
    id?: string;
    form_id?: string;
    field_data?: Array<{ name?: string; values?: string[] }>;
  };

  const out: MetaLeadDetailsResult = {
    leadgen_id: data.id || params.leadgenId,
    form_id: data.form_id,
  };

  for (const field of data.field_data ?? []) {
    const key = (field.name ?? '').toLowerCase();
    const val = field.values?.[0]?.trim();
    if (!val) continue;

    if (key === 'full_name' || key === 'name' || key === 'first_name') {
      out.full_name = out.full_name ? `${out.full_name} ${val}` : val;
    } else if (key === 'phone_number' || key === 'phone' || key === 'mobile') {
      out.phone_number = val;
    } else if (key === 'email') {
      out.email = val;
    } else if (key.includes('budget') || key.includes('price')) {
      out.budget = val;
    } else if (
      key.includes('bhk') ||
      key.includes('configuration') ||
      key.includes('property_type')
    ) {
      out.bhk = val;
    }
  }

  return out;
}
