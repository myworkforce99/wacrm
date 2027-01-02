import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { canManageLead } from '@/lib/auth/roles';
import { getRequestOrigin } from '@/lib/http/origin';
import { supabaseAdmin } from '@/lib/automations/admin-client';

const CreateShareLinkSchema = z.object({
  property_id: z.string().uuid('property_id must be a valid UUID'),
  contact_id: z
    .string()
    .uuid('contact_id must be a valid UUID')
    .nullable()
    .optional(),
});

/**
 * GET /api/properties/share-links?property_id=...&contact_id=...
 *
 * Returns trackable share-link engagement stats (`view_count`,
 * `total_seconds`, `last_viewed_at`) scoped strictly to `ctx.accountId`.
 */
export async function GET(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const { searchParams } = new URL(request.url);
    const propertyId = searchParams.get('property_id');
    const contactId = searchParams.get('contact_id');

    let query = ctx.supabase
      .from('property_share_links')
      .select('*')
      .eq('account_id', ctx.accountId);

    if (propertyId) query = query.eq('property_id', propertyId);
    if (contactId) query = query.eq('contact_id', contactId);
    if (ctx.role === 'agent') {
      const adminDb = supabaseAdmin();
      const [convRes, ownedRes] = await Promise.all([
        adminDb
          .from('conversations')
          .select('contact_id')
          .eq('account_id', ctx.accountId)
          .eq('assigned_agent_id', ctx.userId)
          .limit(500),
        adminDb
          .from('contacts')
          .select('id')
          .eq('account_id', ctx.accountId)
          .eq('user_id', ctx.userId)
          .limit(500),
      ]);
      const assignedIds = Array.from(
        new Set(
          [
            ...((convRes.data ?? []) as Array<{ contact_id?: string | null }>)
              .map((r) => r.contact_id)
              .filter((id): id is string => Boolean(id)),
            ...((ownedRes.data ?? []) as Array<{ id?: string | null }>)
              .map((r) => r.id)
              .filter((id): id is string => Boolean(id)),
          ].slice(0, 200)
        )
      );
      if (assignedIds.length > 0) {
        query = query.or(
          `created_by.eq.${ctx.userId},contact_id.in.(${assignedIds.join(',')})`
        );
      } else {
        query = query.eq('created_by', ctx.userId);
      }
    }

    const { data, error } = await query
      .order('last_viewed_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) {
      console.error('[GET /api/properties/share-links] query error:', error);
      return NextResponse.json(
        { error: 'Failed to load share links' },
        { status: 500 }
      );
    }

    const origin = getRequestOrigin(request);
    const links = (data ?? []).map((row) => ({
      ...row,
      url: `${origin}/p/${row.token as string}`,
    }));

    return NextResponse.json({ links });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * POST /api/properties/share-links
 *
 * Creates (or reuses an existing contact+property link for the same agent)
 * an opaque trackable `/p/[token]` showcase URL.
 */
export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const parsed = CreateShareLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const { property_id: propertyId, contact_id: contactId = null } =
      parsed.data;

    const admin = supabaseAdmin();

    // 1. Verify property belongs to caller's account
    const { data: property, error: propErr } = await admin
      .from('properties')
      .select('id, title')
      .eq('id', propertyId)
      .eq('account_id', ctx.accountId)
      .maybeSingle();

    if (propErr || !property) {
      return NextResponse.json(
        { error: 'Property not found' },
        { status: 404 }
      );
    }

    // 2. If contact-scoped, verify contact belongs to account & agent can manage lead
    if (contactId) {
      const { data: contact, error: contactErr } = await admin
        .from('contacts')
        .select('id')
        .eq('id', contactId)
        .eq('account_id', ctx.accountId)
        .maybeSingle();

      if (contactErr || !contact) {
        return NextResponse.json(
          { error: 'Contact not found' },
          { status: 404 }
        );
      }

      const { data: conv } = await admin
        .from('conversations')
        .select('assigned_agent_id')
        .eq('account_id', ctx.accountId)
        .eq('contact_id', contactId)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (
        !canManageLead(
          ctx.role,
          (conv?.assigned_agent_id as string | null) ?? null,
          ctx.userId
        )
      ) {
        return NextResponse.json(
          { error: 'Forbidden: contact is assigned to another agent' },
          { status: 403 }
        );
      }

      // Reuse an existing link for the same (account, property, contact) so view telemetry aggregates cleanly
      const { data: existing } = await admin
        .from('property_share_links')
        .select('*')
        .eq('account_id', ctx.accountId)
        .eq('property_id', propertyId)
        .eq('contact_id', contactId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existing) {
        const origin = getRequestOrigin(request);
        return NextResponse.json({
          link: existing,
          url: `${origin}/p/${existing.token as string}`,
        });
      }
    }

    const token = randomBytes(16).toString('hex');
    const { data: inserted, error: insertErr } = await admin
      .from('property_share_links')
      .insert({
        account_id: ctx.accountId,
        property_id: propertyId,
        contact_id: contactId,
        created_by: ctx.userId,
        token,
      })
      .select('*')
      .single();

    if (insertErr || !inserted) {
      console.error(
        '[POST /api/properties/share-links] insert failed:',
        insertErr
      );
      return NextResponse.json(
        { error: 'Failed to create share link' },
        { status: 500 }
      );
    }

    const origin = getRequestOrigin(request);
    return NextResponse.json(
      {
        link: inserted,
        url: `${origin}/p/${token}`,
      },
      { status: 201 }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
