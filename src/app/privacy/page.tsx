import type { Metadata } from 'next';
import { getPlatformBranding } from '@/lib/platform/config';
import { loadComplianceMarkdown } from '@/lib/legal/compliance-docs';
import {
  LegalPageShell,
  MarkdownDocument,
} from '@/components/legal/legal-page-shell';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getPlatformBranding();
  return {
    title: 'Privacy Policy',
    description: `Privacy Policy and Meta platform data handling standards for ${brand.appName}.`,
    robots: {
      index: true,
      follow: true,
    },
  };
}

export default async function PrivacyPolicyPage() {
  const brand = await getPlatformBranding();
  const markdown = loadComplianceMarkdown('privacy', brand);

  return (
    <LegalPageShell active="privacy" brand={brand}>
      <MarkdownDocument markdown={markdown} />
    </LegalPageShell>
  );
}
