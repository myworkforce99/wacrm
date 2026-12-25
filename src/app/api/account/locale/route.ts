// ============================================================
// POST /api/account/locale
//
// Sets the user's runtime UI locale (`NEXT_LOCALE` cookie) and,
// when authenticated, persists `profiles.preferred_locale`.
// Works for every role (including agents and viewers) and even on
// unauthenticated public routes so runtime language switching
// takes effect immediately across SSR + Client components.
// ============================================================

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupportedLocale, LOCALE_COOKIE_NAME } from '@/i18n/locales';
import { isHttpsRequest } from '@/lib/http/origin';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    locale?: unknown;
  } | null;

  const locale = body?.locale;
  if (!isSupportedLocale(locale)) {
    return NextResponse.json(
      { error: 'Unsupported locale. Expected one of: en, es, ko, pt, hi' },
      { status: 400 }
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await supabase
        .from('profiles')
        .update({ preferred_locale: locale })
        .eq('user_id', user.id);
    }
  } catch (err) {
    console.warn('[POST /api/account/locale] profile persist skipped:', err);
  }

  const response = NextResponse.json({ ok: true, locale });
  response.cookies.set(LOCALE_COOKIE_NAME, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    secure: isHttpsRequest(request),
  });
  return response;
}
