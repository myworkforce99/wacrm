import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { CheckCircle2, Clock } from 'lucide-react';
import { getPlatformBranding } from '@/lib/platform/config';
import { loadComplianceMarkdown } from '@/lib/legal/compliance-docs';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import {
  LegalPageShell,
  MarkdownDocument,
} from '@/components/legal/legal-page-shell';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getPlatformBranding();
  return {
    title: 'User Data Deletion',
    description: `Status verification for deleting personal and Meta platform data from ${brand.appName}.`,
    robots: {
      index: false,
      follow: false,
    },
  };
}

interface DeletionStatusRow {
  confirmation_code: string;
  status: string;
  requested_at: string;
  completed_at: string | null;
}

async function lookupDeletionStatus(
  code: string
): Promise<DeletionStatusRow | null> {
  if (!code || !/^DEL-[A-Z0-9-]+$/i.test(code)) return null;
  try {
    const { data, error } = await supabaseAdmin()
      .from('data_deletion_requests')
      .select('confirmation_code, status, requested_at, completed_at')
      .eq('confirmation_code', code.trim())
      .maybeSingle();
    if (error || !data) return null;
    return data as DeletionStatusRow;
  } catch {
    return null;
  }
}

export default async function DataDeletionPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; id?: string }>;
}) {
  const params = await searchParams;
  const rawCode = (params.code || params.id || '').trim();
  const brand = await getPlatformBranding();

  // Bare `/data-deletion` (no callback confirmation code) redirects to the
  // canonical compliance instructions hosted on the parent brand website.
  if (!rawCode) {
    permanentRedirect(brand.dataDeletionUrl);
  }

  const statusRow = await lookupDeletionStatus(rawCode);
  const markdown = loadComplianceMarkdown('data-deletion', brand);

  const banner = rawCode ? (
    statusRow ? (
      <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-500" />
        <div className="space-y-1">
          <p className="text-foreground font-semibold">
            Data Deletion Request{' '}
            <code className="font-mono">{statusRow.confirmation_code}</code> —{' '}
            <span className="capitalize">{statusRow.status}</span>
          </p>
          <p className="text-muted-foreground text-xs">
            Requested on{' '}
            {new Date(statusRow.requested_at).toLocaleString('en-IN', {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: 'Asia/Kolkata',
            })}{' '}
            IST
            {statusRow.completed_at
              ? ` · Completed on ${new Date(
                  statusRow.completed_at
                ).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'Asia/Kolkata',
                })} IST`
              : ''}
            . All associated Meta credentials and tokens have been purged.
          </p>
        </div>
      </div>
    ) : (
      <div className="border-border bg-muted/60 flex items-start gap-3 rounded-xl border p-4 text-sm">
        <Clock className="text-muted-foreground mt-0.5 size-5 shrink-0" />
        <div>
          <p className="text-foreground font-semibold">
            Confirmation code <code className="font-mono">{rawCode}</code>
          </p>
          <p className="text-muted-foreground mt-0.5 text-xs">
            No active pending deletion record matched this code, or the request
            has already been fully purged. Contact privacy support below if you
            need further verification.
          </p>
        </div>
      </div>
    )
  ) : undefined;

  return (
    <LegalPageShell active="data-deletion" banner={banner} brand={brand}>
      <MarkdownDocument markdown={markdown} />
    </LegalPageShell>
  );
}
