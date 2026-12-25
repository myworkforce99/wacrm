import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import {
  ArrowRight,
  Bot,
  Building2,
  CalendarCheck2,
  Check,
  GitBranch,
  MessageSquare,
  PlugZap,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { getPlatformBranding } from '@/lib/platform/config';
import { formatPlanPrice, loadPlanCatalog } from '@/lib/billing/catalog';
import { PLAN_TIERS } from '@/lib/billing/plans';
import { PageBannerIllustration } from '@/components/visuals';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getPlatformBranding();
  return {
    title: `${brand.appName} — ${brand.appDescription}`,
    description: brand.appDescription,
    robots: {
      index: true,
      follow: true,
    },
  };
}

function formatTokenCount(count: number): string {
  if (count >= 1_000_000) {
    const millions = count / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (count >= 1_000) {
    return `${Math.round(count / 1_000)}K`;
  }
  return count.toLocaleString();
}

export default async function RootPage() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      redirect('/dashboard');
    }
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'digest' in err &&
      typeof (err as { digest?: unknown }).digest === 'string' &&
      (err as { digest: string }).digest.startsWith('NEXT_REDIRECT')
    ) {
      throw err;
    }
  }

  const [t, tv, brand] = await Promise.all([
    getTranslations('Landing'),
    getTranslations('Visuals.landing'),
    getPlatformBranding(),
  ]);

  const features = [
    {
      icon: MessageSquare,
      title: t('features.inboxTitle'),
      desc: t('features.inboxDesc'),
    },
    {
      icon: Building2,
      title: t('features.propertiesTitle'),
      desc: t('features.propertiesDesc'),
    },
    {
      icon: CalendarCheck2,
      title: t('features.visitsTitle'),
      desc: t('features.visitsDesc'),
    },
    {
      icon: GitBranch,
      title: t('features.pipelinesTitle'),
      desc: t('features.pipelinesDesc'),
    },
    {
      icon: PlugZap,
      title: t('features.portalsTitle'),
      desc: t('features.portalsDesc'),
    },
    {
      icon: Bot,
      title: t('features.aiTitle'),
      desc: t('features.aiDesc'),
    },
  ];

  return (
    <div className="bg-background text-foreground min-h-screen">
      {/* Navigation */}
      <header className="border-border bg-background/85 sticky top-0 z-40 border-b backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="bg-primary flex size-9 items-center justify-center rounded-lg text-sm font-bold text-white">
              {brand.appMonogram}
            </div>
            <span className="text-foreground text-base font-semibold tracking-tight">
              {brand.appName}
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
            <a
              href="#features"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              {t('nav.features')}
            </a>
            <a
              href="#pricing"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              {t('nav.pricing')}
            </a>
            <Link
              href="/privacy"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              {t('nav.privacy')}
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="border-border hover:bg-muted text-foreground inline-flex h-9 items-center justify-center rounded-lg border px-3.5 text-sm font-medium transition-colors"
            >
              {t('nav.signIn')}
            </Link>
            <Link
              href="/signup"
              className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-medium transition-colors"
            >
              <span>{t('nav.getStarted')}</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pt-16 pb-14 text-center sm:px-6 sm:pt-24 sm:pb-20">
          <div className="border-primary/30 bg-primary/10 text-primary mb-6 inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-medium">
            <ShieldCheck className="size-3.5" />
            <span>{t('hero.badge')}</span>
          </div>

          <h1 className="text-foreground mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
            {t('hero.title', { appName: brand.appName })}
          </h1>

          <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-base leading-relaxed sm:text-lg">
            {t('hero.subtitle')}
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold shadow-sm transition-colors sm:w-auto"
            >
              <span>{t('hero.primaryCta')}</span>
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/login"
              className="border-border bg-card hover:bg-muted text-foreground inline-flex h-11 w-full items-center justify-center rounded-xl border px-6 text-sm font-semibold transition-colors sm:w-auto"
            >
              {t('hero.secondaryCta')}
            </Link>
          </div>

          <div className="mx-auto mt-12 max-w-4xl">
            <PageBannerIllustration
              variant="landing-hero"
              decorative={false}
              title={tv('heroDiagramAlt')}
              className="h-auto w-full"
            />
          </div>
        </section>

        {/* Features */}
        <section
          id="features"
          className="border-border bg-muted/20 border-t py-16 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-foreground text-2xl font-bold tracking-tight sm:text-3xl">
                {t('features.heading')}
              </h2>
              <p className="text-muted-foreground mt-3 text-sm sm:text-base">
                {t('features.subheading')}
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {features.map((f) => {
                const Icon = f.icon;
                return (
                  <div
                    key={f.title}
                    className="border-border bg-card rounded-2xl border p-6 shadow-xs"
                  >
                    <div className="bg-primary/10 text-primary mb-4 flex size-10 items-center justify-center rounded-xl">
                      <Icon className="size-5" />
                    </div>
                    <h3 className="text-foreground text-base font-semibold">
                      {f.title}
                    </h3>
                    <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                      {f.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-border border-t py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-foreground text-2xl font-bold tracking-tight sm:text-3xl">
                {t('pricing.heading')}
              </h2>
              <p className="text-muted-foreground mt-3 text-sm sm:text-base">
                {t('pricing.subheading')}
              </p>
            </div>

            {await (async () => {
              const catalog = await loadPlanCatalog();
              const ordered = PLAN_TIERS.map((tier) => catalog.plans[tier])
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .filter((p) => p.isVisible);
              const displayPlans =
                ordered.length > 0
                  ? ordered
                  : PLAN_TIERS.map((tier) => catalog.plans[tier]);

              return (
                <div
                  className={`mt-12 grid grid-cols-1 gap-6 ${
                    displayPlans.length === 1
                      ? 'lg:mx-auto lg:max-w-md lg:grid-cols-1'
                      : displayPlans.length === 2
                        ? 'lg:mx-auto lg:max-w-4xl lg:grid-cols-2'
                        : 'lg:grid-cols-3'
                  }`}
                >
                  {displayPlans.map((plan) => {
                    const tier = plan.id;
                    const isPopular = plan.isPopular;

                    const rows = [
                      {
                        included: true,
                        label: t('pricing.seats', { count: plan.seatLimit }),
                      },
                      {
                        included: true,
                        label: t('pricing.aiTokens', {
                          tokens: formatTokenCount(plan.monthlyAiTokens),
                        }),
                      },
                      {
                        included: plan.features.broadcasts,
                        label: plan.features.broadcasts
                          ? t('pricing.broadcasts', {
                              count: plan.maxBroadcastRecipients,
                            })
                          : t('pricing.noBroadcasts'),
                      },
                      {
                        included: plan.features.social_media,
                        label: plan.features.social_media
                          ? t('pricing.social', {
                              count: plan.maxSocialAccounts,
                            })
                          : t('pricing.noSocial'),
                      },
                      {
                        included: plan.features.ai_auto_reply,
                        label: t('pricing.autoReply'),
                      },
                      {
                        included: plan.features.flows,
                        label: t('pricing.flows'),
                      },
                      {
                        included: plan.features.api_access,
                        label: t('pricing.apiAccess'),
                      },
                    ];

                    const planDisplayName =
                      plan.name || t(`pricing.tiers.${tier}.name`);

                    return (
                      <div
                        key={tier}
                        className={`bg-card flex flex-col justify-between rounded-2xl border p-6 ${
                          isPopular
                            ? 'border-primary ring-primary/20 shadow-md ring-2'
                            : 'border-border'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-foreground flex items-center gap-2 text-lg font-semibold">
                              {isPopular && (
                                <Sparkles className="text-primary size-4" />
                              )}
                              {planDisplayName}
                            </h3>
                            {isPopular && (
                              <span className="bg-primary/10 text-primary rounded-full px-2.5 py-0.5 text-xs font-medium">
                                {t('pricing.popular')}
                              </span>
                            )}
                          </div>

                          <p className="text-muted-foreground mt-2 text-xs leading-relaxed">
                            {plan.description ||
                              t(`pricing.tiers.${tier}.desc`)}
                          </p>

                          <div className="mt-5 flex items-baseline gap-1">
                            <span className="text-foreground text-3xl font-bold tracking-tight">
                              {formatPlanPrice(
                                plan.monthlyPriceUsd,
                                plan.currency
                              )}
                            </span>
                            <span className="text-muted-foreground text-xs">
                              {t('pricing.perMonth')}
                            </span>
                          </div>

                          <ul className="mt-6 space-y-2.5 text-sm">
                            {rows.map((row, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-2.5"
                              >
                                {row.included ? (
                                  <Check className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                                ) : (
                                  <X className="text-muted-foreground/40 mt-0.5 size-4 shrink-0" />
                                )}
                                <span
                                  className={
                                    row.included
                                      ? 'text-foreground text-xs'
                                      : 'text-muted-foreground/70 text-xs line-through'
                                  }
                                >
                                  {row.label}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <Link
                          href={`/signup?plan=${tier}`}
                          className={`mt-8 inline-flex h-10 w-full items-center justify-center rounded-xl text-sm font-semibold transition-colors ${
                            isPopular
                              ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                              : 'border-border bg-muted/60 hover:bg-muted text-foreground border'
                          }`}
                        >
                          {t('pricing.cta', {
                            plan: planDisplayName,
                          })}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-border bg-card/50 border-t py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 text-xs sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="bg-primary flex size-7 items-center justify-center rounded-md text-xs font-bold text-white">
              {brand.appMonogram}
            </div>
            <span className="text-foreground font-semibold">
              {brand.appName}
            </span>
            <span className="text-muted-foreground">·</span>
            <a
              href={`mailto:${brand.supportEmail}`}
              className="text-muted-foreground hover:text-foreground"
            >
              {brand.supportEmail}
            </a>
          </div>

          <div className="text-muted-foreground flex flex-wrap items-center gap-5">
            <Link href="/privacy" className="hover:text-foreground">
              {t('footer.privacy')}
            </Link>
            <Link href="/terms" className="hover:text-foreground">
              {t('footer.terms')}
            </Link>
            <Link href="/data-deletion" className="hover:text-foreground">
              {t('footer.dataDeletion')}
            </Link>
            <Link href="/login" className="hover:text-foreground">
              {t('nav.signIn')}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
