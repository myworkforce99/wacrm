import type { Metadata } from 'next';
import { APP_NAME } from '@/lib/brand';
import { loadComplianceMarkdown } from '@/lib/legal/compliance-docs';
import {
  LegalPageShell,
  MarkdownDocument,
} from '@/components/legal/legal-page-shell';

export const metadata: Metadata = {
  title: `Terms of Service — ${APP_NAME}`,
  description: `Terms of Service and acceptable use terms for ${APP_NAME}.`,
  robots: {
    index: true,
    follow: true,
  },
};

export default function TermsOfServicePage() {
  const markdown = loadComplianceMarkdown('terms');

  return (
    <LegalPageShell active="terms">
      <MarkdownDocument markdown={markdown} />
    </LegalPageShell>
  );
}
