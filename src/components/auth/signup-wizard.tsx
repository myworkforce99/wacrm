'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { useBrand } from '@/hooks/use-brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  MessageSquare,
  CheckCircle,
  UsersRound,
  ArrowRight,
  Plus,
  Eye,
  EyeOff,
  Building2,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { EmbeddedWhatsAppConnect } from '@/components/settings/embedded-whatsapp-connect';
import { InviteMemberDialog } from '@/components/settings/invite-member-dialog';
import type { PlanTier } from '@/lib/billing/entitlements';
import { AuthSidePanel, SpotIllustration } from '@/components/visuals';

export function SignupWizard({
  inviteToken,
  selectedPlan = null,
  nextPath = null,
}: {
  inviteToken: string | null;
  selectedPlan?: PlanTier | null;
  nextPath?: string | null;
}) {
  const t = useTranslations('SignupPage');
  const tLogin = useTranslations('LoginPage');
  const brand = useBrand();
  const [step, setStep] = useState(1);

  const postAuthDestination = inviteToken
    ? `/join/${encodeURIComponent(inviteToken)}`
    : (nextPath ??
      (selectedPlan
        ? `/settings?tab=billing&plan=${encodeURIComponent(selectedPlan)}`
        : '/dashboard'));

  const loginHref = (() => {
    const params = new URLSearchParams();
    if (inviteToken) params.set('invite', inviteToken);
    if (nextPath) params.set('next', nextPath);
    else if (!inviteToken && selectedPlan) {
      params.set('next', `/settings?tab=billing&plan=${selectedPlan}`);
    }
    const qs = params.toString();
    return qs ? `/login?${qs}` : '/login';
  })();

  // Step 1 State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const supabase = createClient();

  // Step 2: Indian Brokerage Setup State
  const [agencyName, setAgencyName] = useState('');
  const [loadSampleData, setLoadSampleData] = useState(true);
  const [savingAgency, setSavingAgency] = useState(false);

  // Step 4 State
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [invitesSent, setInvitesSent] = useState(0);

  const handleGoogleSignup = async () => {
    setError(null);
    setOauthLoading(true);
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(postAuthDestination)}`;
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (oauthErr) {
      setError(oauthErr.message);
      setOauthLoading(false);
    }
  };

  const handleSaveAgencyStep = async () => {
    setSavingAgency(true);
    try {
      const trimmed = agencyName.trim();
      if (trimmed) {
        const renameRes = await fetch('/api/account', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: trimmed }),
        });
        if (!renameRes.ok) {
          const errBody = await renameRes.json().catch(() => ({}));
          toast.error(
            (errBody as { error?: string }).error ||
              t('errors.agencySaveFailed') ||
              'Could not update workspace settings'
          );
          return;
        }
      }
      if (loadSampleData) {
        const seedRes = await fetch('/api/account/demo-seed', {
          method: 'POST',
        });
        if (!seedRes.ok) {
          toast.error('Sample data could not be loaded; you can add it later.');
        }
      }
      setStep(3);
    } catch {
      toast.error(
        t('errors.agencySaveFailed') || 'Could not update workspace settings'
      );
    } finally {
      setSavingAgency(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError(t('passwordsMismatch'));
      return;
    }

    if (password.length < 6) {
      setError(t('passwordTooShort'));
      return;
    }

    setLoading(true);

    const callbackNext = inviteToken
      ? `/join/${encodeURIComponent(inviteToken)}`
      : (nextPath ??
        (selectedPlan ? `/settings?tab=billing&plan=${selectedPlan}` : null));
    const emailRedirectTo = callbackNext
      ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(callbackNext)}`
      : `${window.location.origin}/auth/callback`;

    const { error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
        emailRedirectTo,
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      setLoading(false);
      return;
    }

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session && inviteToken) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = `/join/${encodeURIComponent(inviteToken)}`;
      return;
    }

    if (!session) {
      // Email confirmation required
      setStep(99);
    } else {
      setStep(2);
    }
    setLoading(false);
  };

  const renderStepIndicators = () => (
    <div className="mb-8 flex items-center justify-center gap-2">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className={`h-2 rounded-full transition-all ${
            step === i
              ? 'bg-primary w-8'
              : step > i
                ? 'bg-primary/50 w-2'
                : 'bg-muted w-2'
          }`}
        />
      ))}
    </div>
  );

  if (step === 99) {
    return (
      <div className="bg-background flex min-h-screen items-center justify-center px-4">
        <Card className="border-border bg-card w-full max-w-md">
          <CardHeader className="items-center text-center">
            <div className="bg-primary/10 mb-2 flex h-12 w-12 items-center justify-center rounded-xl">
              <CheckCircle className="text-primary h-6 w-6" />
            </div>
            <CardTitle className="text-foreground text-xl">
              {t('checkEmailTitle')}
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              {t.rich('checkEmailDesc', {
                email,
                strong: (chunks) => (
                  <span className="text-foreground">{chunks}</span>
                ),
              })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href={loginHref}>
              <Button
                variant="outline"
                className="border-border text-muted-foreground hover:bg-muted hover:text-foreground w-full"
              >
                {t('backToSignIn')}
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="bg-background flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-5xl">
        {step > 1 && renderStepIndicators()}

        {step === 1 && (
          <div className="mx-auto grid max-w-md items-stretch gap-8 lg:max-w-5xl lg:grid-cols-2">
            <Card className="border-border bg-card w-full">
              <CardHeader className="items-center text-center">
                <div className="bg-primary/10 mb-2 flex h-12 w-12 items-center justify-center rounded-xl">
                  {inviteToken ? (
                    <UsersRound className="text-primary h-6 w-6" />
                  ) : (
                    <MessageSquare className="text-primary h-6 w-6" />
                  )}
                </div>
                <CardTitle className="text-foreground text-xl">
                  <h1>{inviteToken ? t('titleJoin') : t('title')}</h1>
                </CardTitle>
                <CardDescription className="text-muted-foreground">
                  {inviteToken ? t('descJoin') : t('desc')}
                </CardDescription>
                {!inviteToken && selectedPlan && (
                  <span className="border-primary/30 bg-primary/10 text-primary mt-2 inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-medium">
                    {t('selectedPlanBadge', {
                      plan: t(`planNames.${selectedPlan}`),
                    })}
                  </span>
                )}
              </CardHeader>
              <CardContent>
                {!inviteToken && (
                  <div className="mb-4 space-y-4">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={loading || oauthLoading}
                      onClick={handleGoogleSignup}
                      className="border-border bg-card hover:bg-muted h-10 w-full gap-2 font-medium"
                    >
                      <svg
                        className="size-4 shrink-0"
                        viewBox="0 0 24 24"
                        aria-hidden
                      >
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
                        {t('orSignUpWithEmail')}
                      </span>
                      <div className="border-border h-px flex-1 border-t" />
                    </div>
                  </div>
                )}

                <form onSubmit={handleSignup} className="flex flex-col gap-4">
                  {error && (
                    <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-4 py-3 text-sm">
                      {error}
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    <Label htmlFor="fullName" className="text-muted-foreground">
                      {t('fullNameLabel')}
                    </Label>
                    <Input
                      id="fullName"
                      type="text"
                      placeholder={t('fullNamePlaceholder')}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary focus-visible:ring-2"
                    />
                  </div>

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
                    <Label htmlFor="password" className="text-muted-foreground">
                      {t('passwordLabel')}
                    </Label>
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

                  <div className="flex flex-col gap-2">
                    <Label
                      htmlFor="confirmPassword"
                      className="text-muted-foreground"
                    >
                      {t('confirmPasswordLabel')}
                    </Label>
                    <div className="relative flex items-center">
                      <Input
                        id="confirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        placeholder={t('confirmPasswordPlaceholder')}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary pr-10 focus-visible:ring-2"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        className="text-muted-foreground hover:text-foreground focus-visible:ring-primary absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none"
                        aria-label={
                          showConfirmPassword
                            ? t('hidePassword')
                            : t('showPassword')
                        }
                      >
                        {showConfirmPassword ? (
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
                    {loading ? t('creating') : t('submit')}
                  </Button>
                </form>

                <p className="text-muted-foreground mt-6 text-center text-sm">
                  {t('haveAccount')}{' '}
                  <Link
                    href={loginHref}
                    className="text-primary hover:text-primary/80"
                  >
                    {t('signIn')}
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
                    {tLogin('privacyPolicy')}
                  </a>
                  <span aria-hidden="true">·</span>
                  <a
                    href={brand.termsOfServiceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-foreground transition-colors"
                  >
                    {tLogin('termsOfService')}
                  </a>
                </div>
              </CardContent>
            </Card>
            <AuthSidePanel className="min-h-[540px]" />
          </div>
        )}

        {step === 2 && (
          <Card className="border-border bg-card mx-auto w-full max-w-xl">
            <CardHeader>
              <div className="bg-primary/10 mb-2 flex size-10 items-center justify-center rounded-xl">
                <Building2 className="text-primary size-5" />
              </div>
              <CardTitle className="text-xl">{t('agencyStepTitle')}</CardTitle>
              <CardDescription>{t('agencyStepDesc')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="agencyName">{t('agencyNameLabel')}</Label>
                <Input
                  id="agencyName"
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  placeholder={t('agencyNamePlaceholder')}
                  className="bg-muted"
                />
                <p className="text-muted-foreground text-xs">
                  {t('agencyDefaultsNote')}
                </p>
              </div>

              <label className="border-border bg-muted/40 hover:border-primary/40 flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors">
                <input
                  type="checkbox"
                  checked={loadSampleData}
                  onChange={(e) => setLoadSampleData(e.target.checked)}
                  className="accent-primary mt-0.5 size-4 rounded"
                />
                <div className="space-y-1">
                  <p className="text-foreground text-sm font-medium">
                    {t('sampleDataToggleTitle')}
                  </p>
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {t('sampleDataToggleDesc')}
                  </p>
                </div>
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <Button
                  variant="outline"
                  disabled={savingAgency}
                  onClick={() => setStep(3)}
                >
                  {t('skipForNow')}
                </Button>
                <Button
                  disabled={savingAgency}
                  onClick={handleSaveAgencyStep}
                  className="gap-1.5"
                >
                  {savingAgency ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      {t('savingAgency')}
                    </>
                  ) : (
                    <>
                      {t('continue')}
                      <ArrowRight className="size-4" />
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-6">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">
                {t('step2Title')}
              </h2>
              <p className="text-muted-foreground">{t('step2Desc')}</p>
            </div>

            <div className="border-border bg-muted/40 rounded-xl border p-4">
              <p className="text-foreground text-xs font-semibold tracking-wide uppercase">
                {t('whatsappPreflightTitle')}
              </p>
              <ul className="text-muted-foreground mt-2 space-y-1.5 text-xs">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="text-primary mt-0.5 size-3.5 shrink-0" />
                  <span>{t('whatsappPreflight1')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="text-primary mt-0.5 size-3.5 shrink-0" />
                  <span>{t('whatsappPreflight2')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="text-primary mt-0.5 size-3.5 shrink-0" />
                  <span>{t('whatsappPreflight3')}</span>
                </li>
              </ul>
            </div>

            <EmbeddedWhatsAppConnect compact />

            <div className="flex justify-end gap-3 pt-4">
              <Button variant="outline" onClick={() => setStep(4)}>
                {t('skipForNow')}
              </Button>
              <Button onClick={() => setStep(4)}>
                {t('continue')} <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="mx-auto flex max-w-2xl flex-col gap-6 pt-8 text-center">
            <div className="mx-auto mb-2 flex justify-center">
              <SpotIllustration
                variant="onboarding-complete"
                className="h-16 w-16 md:h-20 md:w-20"
              />
            </div>
            <div>
              <h2 className="text-3xl font-semibold tracking-tight">
                {t('step4Title')}
              </h2>
              <p className="text-muted-foreground mx-auto mt-2 max-w-md">
                {t('step4Desc')}
              </p>
            </div>

            <div className="mt-8 flex flex-col justify-center gap-4 sm:flex-row">
              <Button
                variant="outline"
                size="lg"
                onClick={() => setInviteModalOpen(true)}
                className="gap-2"
              >
                <Plus className="h-5 w-5" />
                {t('inviteTeamMembers')}
              </Button>
              <Button
                size="lg"
                className="w-full gap-2 sm:w-auto"
                onClick={() => {
                  // Full reload to guarantee session cookies reach server components
                  window.location.href = postAuthDestination;
                }}
              >
                {t('goToDashboard')} <ArrowRight className="h-5 w-5" />
              </Button>
            </div>

            {invitesSent > 0 && (
              <p className="mt-4 text-sm font-medium text-emerald-500">
                {t('invitationsCreated', { count: invitesSent })}
              </p>
            )}

            <InviteMemberDialog
              open={inviteModalOpen}
              onOpenChange={setInviteModalOpen}
              onCreated={() => setInvitesSent((prev) => prev + 1)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
