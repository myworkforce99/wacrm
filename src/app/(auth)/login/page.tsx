'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { useBrand } from '@/hooks/use-brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthSplitLayout } from '@/components/visuals';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Eye,
  EyeOff,
  MessageSquare,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';

// `useSearchParams` opts the component out of static prerendering
// unless it sits under a Suspense boundary. We split the form into
// a child component so the outer page can prerender the chrome
// (background, card frame) while the form hydrates with the query
// string on the client.
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

function LoginPageInner() {
  const searchParams = useSearchParams();
  // Forwarded from `/join/<token>` when the visitor already has an
  // account. After a successful sign-in we send them to the join
  // page to accept rather than to /dashboard.
  const inviteToken = searchParams.get('invite');
  const nextParam = searchParams.get('next');
  const errorParam = searchParams.get('error');
  const safeNext =
    nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')
      ? nextParam
      : null;
  const isSuperAdminLogin = Boolean(
    !inviteToken && safeNext?.startsWith('/super-admin')
  );
  const t = useTranslations('LoginPage');
  const brand = useBrand();

  const urlErrorMessage =
    errorParam === 'auth_callback_failed'
      ? t('errors.authCallbackFailed')
      : errorParam
        ? t('errors.genericAuthError')
        : null;

  const forgotPasswordHref = (() => {
    const targetNext = inviteToken
      ? `/join/${encodeURIComponent(inviteToken)}`
      : safeNext;
    return targetNext
      ? `/forgot-password?next=${encodeURIComponent(targetNext)}`
      : '/forgot-password';
  })();

  const signupHref = (() => {
    const params = new URLSearchParams();
    if (inviteToken) params.set('invite', inviteToken);
    if (safeNext) params.set('next', safeNext);
    const qs = params.toString();
    return qs ? `/signup?${qs}` : '/signup';
  })();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const supabase = createClient();
  const displayError = error ?? urlErrorMessage;

  const handleGoogleLogin = async () => {
    setError(null);
    setOauthLoading(true);
    const targetNext = inviteToken
      ? `/join/${encodeURIComponent(inviteToken)}`
      : (safeNext ?? '/dashboard');
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(targetNext)}`;
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (oauthErr) {
      setError(oauthErr.message);
      setOauthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // Full-page navigation (not router.push) so the browser issues a
    // fresh top-level request that carries the just-written Supabase
    // auth cookies to the middleware gating /dashboard. A soft
    // client-side navigation can reach the protected route before the
    // server observes the new session, so the middleware bounces it
    // back to /login — which looks like the page "just refreshing"
    // instead of signing in (issue #365). Mirrors the deliberate full
    // reload the invite-accept flow already uses in join/[token].
    const destination = inviteToken
      ? `/join/${encodeURIComponent(inviteToken)}`
      : (safeNext ?? '/dashboard');
    window.location.href = destination;
  };

  return (
    <AuthSplitLayout>
      <Card className="border-border bg-card w-full max-w-md">
        <CardHeader className="items-center text-center">
          <div className="bg-primary/10 mb-2 flex h-12 w-12 items-center justify-center rounded-xl">
            {inviteToken ? (
              <UsersRound className="text-primary h-6 w-6" />
            ) : isSuperAdminLogin ? (
              <ShieldCheck className="text-primary h-6 w-6" />
            ) : (
              <MessageSquare className="text-primary h-6 w-6" />
            )}
          </div>
          <CardTitle className="text-foreground text-xl">
            <h1>
              {inviteToken
                ? t('titleAccept')
                : isSuperAdminLogin
                  ? t('titleSuperAdmin')
                  : t('titleWelcome')}
            </h1>
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {inviteToken
              ? t('descAccept')
              : isSuperAdminLogin
                ? t('descSuperAdmin')
                : t('descWelcome')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 space-y-4">
            <Button
              type="button"
              variant="outline"
              disabled={loading || oauthLoading}
              onClick={handleGoogleLogin}
              className="border-border bg-card hover:bg-muted h-10 w-full gap-2 font-medium"
            >
              <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden>
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              {t('continueWithGoogle')}
            </Button>

            <div className="flex items-center gap-3">
              <div className="border-border h-px flex-1 border-t" />
              <span className="text-muted-foreground shrink-0 text-xs whitespace-nowrap">
                {t('orContinueWithEmail')}
              </span>
              <div className="border-border h-px flex-1 border-t" />
            </div>
          </div>

          <form onSubmit={handleLogin} className="flex flex-col gap-4">
            {displayError && (
              <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-4 py-3 text-sm">
                {displayError}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="email" className="text-muted-foreground">
                {t('emailLabel')}
              </Label>
              <Input
                id="email"
                type="email"
                placeholder={t('emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary focus-visible:ring-2"
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-muted-foreground">
                  {t('passwordLabel')}
                </Label>
                <Link
                  href={forgotPasswordHref}
                  className="text-primary hover:text-primary/80 text-sm"
                >
                  {t('forgotPassword')}
                </Link>
              </div>
              <div className="relative flex items-center">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder={t('passwordPlaceholder')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary pr-10 focus-visible:ring-2"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-muted-foreground hover:text-foreground focus-visible:ring-primary absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none"
                  aria-label={
                    showPassword ? t('hidePassword') : t('showPassword')
                  }
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="bg-primary text-primary-foreground hover:bg-primary/90 mt-2 h-10 w-full disabled:opacity-50"
            >
              {loading ? t('signingIn') : t('signIn')}
            </Button>
          </form>

          <p className="text-muted-foreground mt-6 text-center text-sm">
            {t('noAccount')}{' '}
            <Link
              href={signupHref}
              className="text-primary hover:text-primary/80"
            >
              {t('createAccount')}
            </Link>
          </p>

          <div className="border-border text-muted-foreground mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t pt-4 text-xs">
            <a
              href={brand.parentSiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground transition-colors"
            >
              {brand.parentBrandName}
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={brand.privacyPolicyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground transition-colors"
            >
              {t('privacyPolicy')}
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={brand.termsOfServiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground transition-colors"
            >
              {t('termsOfService')}
            </a>
          </div>
        </CardContent>
      </Card>
    </AuthSplitLayout>
  );
}
