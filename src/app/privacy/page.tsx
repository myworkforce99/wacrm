import type { Metadata } from 'next';
import { APP_NAME } from '@/lib/brand';
import { loadComplianceMarkdown } from '@/lib/legal/compliance-docs';
import {
  LegalPageShell,
  MarkdownDocument,
} from '@/components/legal/legal-page-shell';

export const metadata: Metadata = {
  title: `Privacy Policy — ${APP_NAME}`,
  description: `Privacy Policy and Meta platform data handling standards for ${APP_NAME}.`,
  robots: {
    index: true,
    follow: true,
  },
};

export default function PrivacyPolicyPage() {
  const markdown = loadComplianceMarkdown('privacy');

  return (
    <LegalPageShell active="privacy">
      <MarkdownDocument markdown={markdown} />
    </LegalPageShell>
  );
}
