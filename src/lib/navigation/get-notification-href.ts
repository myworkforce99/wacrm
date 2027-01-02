export interface NotificationLinkTarget {
  type?: string | null;
  title?: string | null;
  body?: string | null;
  action_url?: string | null;
  site_visit_id?: string | null;
  conversation_id?: string | null;
  contact_id?: string | null;
}

export type NotificationIconKind =
  'lead' | 'message' | 'visit' | 'deal' | 'property' | 'alert' | 'default';

/**
 * Resolve a safe internal dashboard path for any notification row.
 * Rejects protocol-relative (`//foo`) or external URLs in `action_url`.
 */
export function getNotificationHref(n: NotificationLinkTarget): string {
  const actionUrl = typeof n.action_url === 'string' ? n.action_url.trim() : '';
  if (actionUrl.startsWith('/') && !actionUrl.startsWith('//')) {
    return actionUrl;
  }

  const type = (n.type || '').trim();
  if (type === 'visit_outcome') {
    return n.site_visit_id
      ? `/site-visits?outcome=${encodeURIComponent(n.site_visit_id)}`
      : '/site-visits';
  }
  if (type === 'weekly_report') {
    return '/dashboard';
  }
  if (n.conversation_id) {
    return `/inbox?c=${encodeURIComponent(n.conversation_id)}`;
  }
  if (n.contact_id) {
    return `/contacts?contactId=${encodeURIComponent(n.contact_id)}`;
  }

  const text = `${n.title ?? ''} ${n.body ?? ''}`.toLowerCase();
  if (text.includes('visit') || text.includes('schedule')) {
    return '/site-visits';
  }
  if (text.includes('deal') || text.includes('pipeline')) {
    return '/pipelines';
  }
  if (
    text.includes('social') ||
    text.includes('instagram') ||
    text.includes('facebook')
  ) {
    return '/social-media';
  }
  if (text.includes('lead') || text.includes('assigned')) {
    return '/contacts';
  }
  if (text.includes('weekly executive summary')) {
    return '/dashboard';
  }
  return '/notifications';
}

export function getNotificationIconKind(
  n: NotificationLinkTarget
): NotificationIconKind {
  const type = (n.type || '').trim();
  const text = `${n.title ?? ''} ${n.body ?? ''}`.toLowerCase();

  if (
    type === 'conversation_assigned' ||
    type === 'cp_lead_registered' ||
    text.includes('assigned') ||
    text.includes('lead')
  ) {
    return 'lead';
  }
  if (
    type === 'new_message' ||
    text.includes('message') ||
    text.includes('chat')
  ) {
    return 'message';
  }
  if (
    type === 'site_visit_reminder' ||
    type === 'visit_outcome' ||
    text.includes('visit') ||
    text.includes('schedule')
  ) {
    return 'visit';
  }
  if (
    type === 'deal_won' ||
    type === 're_engage_due' ||
    text.includes('deal') ||
    text.includes('won') ||
    text.includes('crore') ||
    text.includes('lakh')
  ) {
    return 'deal';
  }
  if (
    type === 'property_viewed' ||
    text.includes('property') ||
    text.includes('unit')
  ) {
    return 'property';
  }
  if (
    type === 'sla_breach' ||
    type === 'stale_lead' ||
    text.includes('alert') ||
    text.includes('warning') ||
    text.includes('expired')
  ) {
    return 'alert';
  }
  return 'default';
}
