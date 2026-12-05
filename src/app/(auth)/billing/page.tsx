import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import BillingActions from './billing-actions';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { CreditCard } from 'lucide-react';

export default async function BillingPage() {
  let ctx;
  try {
    ctx = await getCurrentAccount();
  } catch {
    redirect('/login');
  }

  const { account, supabase } = ctx;

  if (
    !isSubscriptionBlocked(
      account.subscription_status,
      account.current_period_end
    )
  ) {
    // Active or non-expired trialing account — send back to dashboard.
    redirect('/dashboard');
  }

  const [{ data: stripeMeta }, t] = await Promise.all([
    supabase
      .from('accounts')
      .select('stripe_customer_id')
      .eq('id', account.id)
      .maybeSingle(),
    getTranslations('BillingPage'),
  ]);

  const title =
    account.subscription_status === 'past_due'
      ? t('titlePastDue')
      : account.subscription_status === 'paused'
        ? t('titlePaused')
        : account.subscription_status === 'trialing'
          ? t('titleTrialExpired')
          : t('titleCanceled');

  const description =
    account.subscription_status === 'past_due'
      ? t('descPastDue', { name: account.name })
      : account.subscription_status === 'paused'
        ? t('descPaused', { name: account.name })
        : account.subscription_status === 'trialing'
          ? t('descTrialExpired', { name: account.name })
          : t('descCanceled', { name: account.name });

  return (
    <div className="bg-background flex min-h-screen items-center justify-center px-4 py-8">
      <Card className="border-border bg-card w-full max-w-lg">
        <CardHeader className="items-center text-center">
          <div className="bg-primary/10 mb-2 flex h-12 w-12 items-center justify-center rounded-xl">
            <CreditCard className="text-primary h-6 w-6" />
          </div>
          <CardTitle className="text-foreground text-xl">{title}</CardTitle>
          <CardDescription className="text-muted-foreground">
            {description}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <BillingActions
            status={account.subscription_status}
            planTier={account.plan_tier}
            hasStripeCustomer={Boolean(stripeMeta?.stripe_customer_id)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
