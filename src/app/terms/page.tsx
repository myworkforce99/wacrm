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
    title: 'Terms of Service',
    description: `Terms of Service and acceptable use terms for ${brand.appName}.`,
    robots: {
      index: true,
      follow: true,
    },
  };
}

export default async function TermsOfServicePage() {
  const brand = await getPlatformBranding();
  const markdown = loadComplianceMarkdown('terms', brand);

  return (
    <LegalPageShell active="terms" brand={brand}>
      <MarkdownDocument markdown={markdown} />
    </LegalPageShell>
  );
}
