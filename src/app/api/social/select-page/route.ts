import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { canConnectSocialAccount } from '@/lib/auth/roles';
import { createClient } from '@/lib/supabase/server';
import {
  clearPendingPagesCookie,
  decodePendingPagesCookie,
  persistConnectedSocialAccount,
  SOCIAL_OAUTH_PENDING_PAGES_COOKIE,
} from '@/lib/social/oauth-page-selection';

export async function GET(request: NextRequest) {
  try {
    const { userId, accountId, role } = await getCurrentAccount();
    if (!canConnectSocialAccount(role)) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    const rawCookie = request.cookies.get(
      SOCIAL_OAUTH_PENDING_PAGES_COOKIE
    )?.value;
    const payload = decodePendingPagesCookie(rawCookie, { userId, accountId });

    if (!payload) {
      return NextResponse.json(
        { error: 'NO_PENDING_SELECTION' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      platform: payload.platform,
      pages: payload.candidates.map((c) => ({
        id: c.id,
        name: c.name,
        avatarUrl: c.avatarUrl,
      })),
    });
  } catch {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { userId, accountId, role } = await getCurrentAccount();
    if (!canConnectSocialAccount(role)) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      page_id?: string;
    };
    const pageId = body.page_id?.trim();
    if (!pageId) {
      return NextResponse.json({ error: 'MISSING_PAGE_ID' }, { status: 400 });
    }

    const rawCookie = request.cookies.get(
      SOCIAL_OAUTH_PENDING_PAGES_COOKIE
    )?.value;
    const payload = decodePendingPagesCookie(rawCookie, { userId, accountId });

    if (!payload) {
      return NextResponse.json({ error: 'SELECTION_EXPIRED' }, { status: 410 });
    }

    const candidate = payload.candidates.find((c) => c.id === pageId);
    if (!candidate) {
      return NextResponse.json({ error: 'INVALID_PAGE_ID' }, { status: 400 });
    }

    const db = await createClient();
    const saveResult = await persistConnectedSocialAccount({
      db,
      accountId,
      dbPlatform: payload.dbPlatform,
      isLeadAds: payload.isLeadAds,
      candidate,
      tokenExpiresAt: payload.tokenExpiresAt,
    });

    if (!saveResult.ok) {
      const response = NextResponse.json(
        { error: saveResult.error },
        { status: 502 }
      );
      return clearPendingPagesCookie(response);
    }

    const response = NextResponse.json({
      success: true,
      platform: payload.platform,
      pageName: candidate.name,
    });
    return clearPendingPagesCookie(response);
  } catch {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }
}

export async function DELETE() {
  try {
    const { role } = await getCurrentAccount();
    if (!canConnectSocialAccount(role)) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    const response = NextResponse.json({ success: true });
    return clearPendingPagesCookie(response);
  } catch {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }
}
