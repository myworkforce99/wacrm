import { permanentRedirect } from 'next/navigation';
import { getPlatformBranding } from '@/lib/platform/config';

export const dynamic = 'force-dynamic';

/**
 * Canonical Terms of Service live on the parent brand website
 * (`https://smartshiftnow.com/terms`) so legal disclosures are
 * maintained in one place across Meta App Review and product surfaces.
 */
export default async function TermsOfServiceRedirectPage() {
  const brand = await getPlatformBranding();
  permanentRedirect(brand.termsOfServiceUrl);
}
