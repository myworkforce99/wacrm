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
}

/**
 * Publishes a single-image post to an Instagram Business account.
 * Instagram requires a two-step flow:
 *   1. Create a media container (returns a container ID).
 *   2. Publish the container (returns the final media ID).
 */
export async function publishInstagramPost(params: {
  igUserId: string;
  accessToken: string;
  imageUrl: string; // Must be a publicly reachable URL
  caption?: string;
}): Promise<PublishImageResult> {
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
      error?: { message?: string };
    };
    if (!containerRes.ok || !containerData.id) {
      return {
        success: false,
        error: containerData.error?.message ?? 'Container creation failed',
      };
    }

    // Step 2: Publish container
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
      error?: { message?: string };
    };
    if (!publishRes.ok || !publishData.id) {
      return {
        success: false,
        error: publishData.error?.message ?? 'Publish failed',
      };
    }
    return { success: true, platform_post_id: publishData.id };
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
      error?: { message?: string };
    };
    const postId = data.post_id ?? data.id;
    if (!res.ok || !postId) {
      return {
        success: false,
        error: data.error?.message ?? 'Publish failed',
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
