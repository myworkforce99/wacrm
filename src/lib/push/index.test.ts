import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  sendNotification: vi.fn(),
  setVapidDetails: vi.fn(),
  deletedEndpoints: [] as string[],
  subs: [
    {
      endpoint: 'https://push.example.com/sub-1',
      p256dh: 'p256dh-1',
      auth: 'auth-1',
    },
  ],
  members: [{ user_id: 'user-1' }],
}));

vi.mock('web-push', () => ({
  default: {
    setVapidDetails: h.setVapidDetails,
    sendNotification: h.sendNotification,
  },
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from(table: string) {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: h.members, error: null }),
          }),
        };
      }
      if (table === 'push_subscriptions') {
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: h.subs, error: null }),
            in: () => Promise.resolve({ data: h.subs, error: null }),
          }),
          delete: () => ({
            eq: (_col: string, endpoint: string) => {
              h.deletedEndpoints.push(endpoint);
              return Promise.resolve({ error: null });
            },
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  }),
}));

import {
  buildPushNotificationPayload,
  getVapidSubject,
  sendPushToAccount,
  sendPushToUser,
} from './index';
import { APP_SUPPORT_EMAIL } from '@/lib/brand';

describe('web push helper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.deletedEndpoints = [];
    process.env.VAPID_PRIVATE_KEY = 'test-private-key';
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public-key';
  });

  it('uses APP_SUPPORT_EMAIL as the VAPID subject', () => {
    expect(getVapidSubject()).toBe(`mailto:${APP_SUPPORT_EMAIL}`);
    expect(getVapidSubject()).not.toContain('wacrm.example.com');
  });

  it('wraps url inside data.url for sw.js notificationclick compatibility', () => {
    expect(
      buildPushNotificationPayload({
        title: 'New Lead',
        body: 'Aarav sent a message',
        url: '/inbox?c=conv-1',
      })
    ).toEqual({
      title: 'New Lead',
      body: 'Aarav sent a message',
      data: { url: '/inbox?c=conv-1' },
    });

    expect(
      buildPushNotificationPayload({
        title: 'Reminder',
        body: 'Visit tomorrow',
      })
    ).toEqual({
      title: 'Reminder',
      body: 'Visit tomorrow',
      data: { url: '/' },
    });
  });

  it('sends serialized payload with data.url to account and user subscriptions', async () => {
    h.sendNotification.mockResolvedValue(undefined);

    await sendPushToAccount('acc-1', {
      title: 'New Lead',
      body: 'Test body',
      url: '/inbox?c=conv-42',
    });

    expect(h.sendNotification).toHaveBeenCalledWith(
      {
        endpoint: 'https://push.example.com/sub-1',
        keys: { p256dh: 'p256dh-1', auth: 'auth-1' },
      },
      JSON.stringify({
        title: 'New Lead',
        body: 'Test body',
        data: { url: '/inbox?c=conv-42' },
      })
    );

    h.sendNotification.mockClear();
    await sendPushToUser('user-1', {
      title: 'Direct alert',
      body: 'Hello',
      url: '/site-visits',
    });

    expect(h.sendNotification).toHaveBeenCalledTimes(1);
    const serialized = JSON.parse(
      h.sendNotification.mock.calls[0][1] as string
    );
    expect(serialized).toEqual({
      title: 'Direct alert',
      body: 'Hello',
      data: { url: '/site-visits' },
    });
  });

  it('prunes expired (410/404) push subscriptions', async () => {
    h.sendNotification.mockRejectedValue({ statusCode: 410 });

    await sendPushToUser('user-1', {
      title: 'Test',
      body: 'Body',
    });

    expect(h.deletedEndpoints).toEqual(['https://push.example.com/sub-1']);
  });
});
