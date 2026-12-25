import webpush from 'web-push';
import { createClient } from '@supabase/supabase-js';
import { APP_SUPPORT_EMAIL } from '@/lib/brand';
import { getPlatformPushConfig } from '@/lib/platform/config';

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
}

export interface SerializedWebPushPayload {
  title: string;
  body: string;
  data: {
    url: string;
  };
}

export function getVapidSubject(): string {
  return `mailto:${APP_SUPPORT_EMAIL}`;
}

export function buildPushNotificationPayload(
  payload: PushNotificationPayload
): SerializedWebPushPayload {
  return {
    title: payload.title,
    body: payload.body,
    data: {
      url: payload.url || '/',
    },
  };
}

if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    getVapidSubject(),
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

async function dispatchPushToSubscriptions(
  supabase: ReturnType<typeof getAdminSupabase>,
  subs: Array<{ endpoint: string; p256dh: string; auth: string }>,
  payload: PushNotificationPayload
) {
  const serialized = JSON.stringify(buildPushNotificationPayload(payload));
  const notifications = subs.map(async (sub) => {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        serialized
      );
    } catch (err) {
      if (err && typeof err === 'object' && 'statusCode' in err) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          await supabase
            .from('push_subscriptions')
            .delete()
            .eq('endpoint', sub.endpoint);
        } else {
          console.error('Push error:', err);
        }
      } else {
        console.error('Push error:', err);
      }
    }
  });

  await Promise.allSettled(notifications);
}

async function ensureVapidConfigured(): Promise<boolean> {
  const cfg = await getPlatformPushConfig();
  if (!cfg.vapidPublicKey || !cfg.vapidPrivateKey) {
    return false;
  }
  webpush.setVapidDetails(cfg.subject, cfg.vapidPublicKey, cfg.vapidPrivateKey);
  return true;
}

export async function sendPushToUser(
  userId: string,
  payload: PushNotificationPayload
) {
  if (!(await ensureVapidConfigured())) return;

  const supabase = getAdminSupabase();
  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('*')
    .eq('user_id', userId);

  if (error || !subs || subs.length === 0) return;

  await dispatchPushToSubscriptions(supabase, subs, payload);
}

export async function sendPushToAccount(
  accountId: string,
  payload: PushNotificationPayload
) {
  if (!(await ensureVapidConfigured())) return;

  const supabase = getAdminSupabase();
  const { data: members } = await supabase
    .from('profiles')
    .select('user_id')
    .eq('account_id', accountId);

  if (!members || members.length === 0) return;

  const userIds = members.map((m) => m.user_id);
  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('*')
    .in('user_id', userIds);

  if (error || !subs || subs.length === 0) return;

  await dispatchPushToSubscriptions(supabase, subs, payload);
}
