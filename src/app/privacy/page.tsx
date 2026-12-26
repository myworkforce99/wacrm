import { permanentRedirect } from 'next/navigation';
import { getPlatformBranding } from '@/lib/platform/config';

export const dynamic = 'force-dynamic';

/**
 * Canonical Privacy Policy lives on the parent brand website
 * (`https://smartshiftnow.com/privacy`) so legal disclosures are
 * maintained in one place across Meta App Review and product surfaces.
 */
export default async function PrivacyPolicyRedirectPage() {
  const brand = await getPlatformBranding();
  permanentRedirect(brand.privacyPolicyUrl);
}
