import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';

export async function GET() {
  try {
    const ctx = await requireRole('admin');

    const { data: deals, error } = await ctx.supabase
      .from('deals')
      .select(
        `
        id,
        title,
        value,
        currency,
        status,
        expected_close_date,
        pipeline_stages!deals_stage_id_fkey ( name ),
        contacts ( name, email, phone )
      `
      )
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const csvRows = [
      'ID,Title,Value,Currency,Status,Stage,Expected Close,Contact Name,Contact Email,Contact Phone',
    ];

    for (const deal of deals || []) {
      const stage = Array.isArray(deal.pipeline_stages)
        ? deal.pipeline_stages[0]?.name
        : (deal.pipeline_stages as Record<string, unknown> | null)?.name;
      const contact = Array.isArray(deal.contacts)
        ? deal.contacts[0]
        : (deal.contacts as Record<string, unknown> | null);

      csvRows.push(
        [
          deal.id,
          `"${deal.title?.replace(/"/g, '""') || ''}"`,
          deal.value || 0,
          deal.currency || '',
          deal.status || '',
          `"${String(stage || '').replace(/"/g, '""')}"`,
          deal.expected_close_date || '',
          `"${String(contact?.name || '').replace(/"/g, '""')}"`,
          `"${String(contact?.email || '').replace(/"/g, '""')}"`,
          `"${String(contact?.phone || '').replace(/"/g, '""')}"`,
        ].join(',')
      );
    }

    const csvString = csvRows.join('\n');

    return new NextResponse(csvString, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="deals_export.csv"',
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
