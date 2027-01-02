import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const url = new URL(request.url);
    const unassigned = url.searchParams.get('unassigned') === 'true';

    if (unassigned) {
      // Find contacts with an unassigned open conversation directly in SQL,
      // plus unthreaded contacts (no conversation row yet), without
      // truncating the contact list at an arbitrary limit beforehand.
      const [unassignedConvsRes, allConvsRes, contactsRes] = await Promise.all([
        ctx.supabase
          .from('conversations')
          .select('contact_id')
          .eq('account_id', ctx.accountId)
          .eq('status', 'open')
          .is('assigned_agent_id', null)
          .limit(200),
        ctx.supabase
          .from('conversations')
          .select('contact_id')
          .eq('account_id', ctx.accountId)
          .limit(2000),
        ctx.supabase
          .from('contacts')
          .select(
            '*, conversations(status, assigned_agent_id), lead_details(source)'
          )
          .eq('account_id', ctx.accountId)
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      if (contactsRes.error) {
        console.error('[GET /api/contacts] error:', contactsRes.error);
        return NextResponse.json(
          { error: 'Failed to fetch contacts' },
          { status: 500 }
        );
      }

      const openUnassignedContactIds = new Set(
        (unassignedConvsRes.data ?? [])
          .map((c) => c.contact_id as string | null)
          .filter(Boolean) as string[]
      );
      const anyConvContactIds = new Set(
        (allConvsRes.data ?? [])
          .map((c) => c.contact_id as string | null)
          .filter(Boolean) as string[]
      );

      const recentUnthreadedIds = (contactsRes.data ?? [])
        .map((c) => c.id as string)
        .filter((id) => !anyConvContactIds.has(id));

      const targetIds = Array.from(
        new Set([...openUnassignedContactIds, ...recentUnthreadedIds])
      ).slice(0, 200);

      if (targetIds.length === 0) {
        return NextResponse.json({ contacts: [] });
      }

      const { data: fullContacts, error: fullErr } = await ctx.supabase
        .from('contacts')
        .select(
          '*, conversations(status, assigned_agent_id), lead_details(source)'
        )
        .eq('account_id', ctx.accountId)
        .in('id', targetIds)
        .order('created_at', { ascending: false });

      if (fullErr) {
        console.error('[GET /api/contacts] unassigned fetch error:', fullErr);
        return NextResponse.json(
          { error: 'Failed to fetch contacts' },
          { status: 500 }
        );
      }

      return NextResponse.json({ contacts: fullContacts ?? [] });
    }

    const { data, error } = await ctx.supabase
      .from('contacts')
      .select('*, conversations(status, assigned_agent_id)')
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[GET /api/contacts] error:', error);
      return NextResponse.json(
        { error: 'Failed to fetch contacts' },
        { status: 500 }
      );
    }

    return NextResponse.json({ contacts: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
