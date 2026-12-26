/**
 * Central Meta Graph API version configuration.
 *
 * Both WhatsApp Cloud API and Meta Social APIs (Pages, Instagram)
 * standardize on Graph API versioning. Keeping them as explicit exported
 * constants ensures version updates are done intentionally and consistently
 * across all client helpers, OAuth dialogs, and webhooks.
 *
 * Current version: v21.0
 * (v21.0 is officially supported by Meta until January 2027)
 */

export const META_WHATSAPP_GRAPH_VERSION = 'v21.0';
export const META_SOCIAL_GRAPH_VERSION = 'v21.0';

/** Base URLs for Meta Graph API calls */
export const META_WHATSAPP_GRAPH_BASE = `https://graph.facebook.com/${META_WHATSAPP_GRAPH_VERSION}`;
export const META_SOCIAL_GRAPH_BASE = `https://graph.facebook.com/${META_SOCIAL_GRAPH_VERSION}`;
export const META_OAUTH_DIALOG_BASE = `https://www.facebook.com/${META_SOCIAL_GRAPH_VERSION}/dialog/oauth`;
