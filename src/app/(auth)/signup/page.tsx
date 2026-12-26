'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthProvider } from '@/hooks/use-auth';
import { SignupWizard } from '@/components/auth/signup-wizard';
import { isPlanTier } from '@/lib/billing/plans';

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupPageInner />
    </Suspense>
  );
}

function SignupPageInner() {
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get('invite');
  const rawPlan = searchParams.get('plan');
  const selectedPlan = isPlanTier(rawPlan) ? rawPlan : null;
  const rawNext = searchParams.get('next');
  const nextPath =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//')
      ? rawNext
      : null;

  return (
    <AuthProvider>
      <SignupWizard
        inviteToken={inviteToken}
        selectedPlan={selectedPlan}
        nextPath={nextPath}
      />
    </AuthProvider>
  );
}
