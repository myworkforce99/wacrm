import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  ForbiddenError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { canManageChannelPartners } from '@/lib/auth/roles';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { isUniqueViolation } from '@/lib/contacts/dedupe';
import {
  normalizePhone,
  parseInternationalPhone,
} from '@/lib/whatsapp/phone-utils';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

const PortalSettingsSchema = z.object({
  action: z.literal('update_settings'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v === '' || SLUG_RE.test(v), {
      message:
        'Slug must be 1-50 lowercase letters, numbers, or hyphens (no leading/trailing hyphen)',
    })
    .nullable()
    .optional(),
  cp_protection_days: z.coerce.number().int().min(1).max(365),
});

const CreatePartnerSchema = z.object({
  action: z.literal('create_partner'),
  name: z.string().trim().min(1, 'Partner name is required').max(150),
  phone: z.string().trim().min(7, 'Valid phone number is required').max(30),
  company_name: z.string().trim().max(150).nullable().optional(),
  rera_id: z.string().trim().max(80).nullable().optional(),
});

const PostBodySchema = z.discriminatedUnion('action', [
  PortalSettingsSchema,
  CreatePartnerSchema,
]);

const PatchBodySchema = z.object({
  partnerId: z.string().uuid().optional(),
  is_active: z.boolean().optional(),
  registrationId: z.string().uuid().optional(),
  status: z.enum(['active', 'expired', 'converted']).optional(),
});

function formatPhoneForPartner(raw: string): string | null {
  const cleaned = raw.trim();
  const digits = normalizePhone(cleaned);
  if (!digits) return null;
  if (!cleaned.startsWith('+') && /^[6-9]\d{9}$/.test(digits)) {
    return parseInternationalPhone(`+91${digits}`);
  }
  if (!cleaned.startsWith('+')) {
    return parseInternationalPhone(`+${digits}`);
  }
  return parseInternationalPhone(cleaned);
}

/**
 * GET /api/account/channel-partners (admin+)
 * Lists portal configuration, registered sub-brokers, and protected lead log.
 */
export async function GET() {
  try {
    const ctx = await requireRole('admin');
    if (!canManageChannelPartners(ctx.role)) {
      throw new ForbiddenError('Admin permission required');
    }

    const admin = supabaseAdmin();
    const [accRes, partnersRes, regsRes] = await Promise.all([
      admin
        .from('accounts')
        .select('id, name, slug, cp_protection_days')
        .eq('id', ctx.accountId)
        .single(),
      admin
        .from('channel_partners')
        .select('*')
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: false }),
      admin
        .from('cp_registrations')
        .select(
          `
          *,
          partner:channel_partners(id, name, phone, company_name),
          contact:contacts(id, name, phone),
          property:properties(id, title)
        `
        )
        .eq('account_id', ctx.accountId)
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (accRes.error) {
      return NextResponse.json(
        { error: 'Failed to load portal configuration' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      slug: accRes.data?.slug ?? null,
      cp_protection_days: accRes.data?.cp_protection_days ?? 45,
      partners: partnersRes.data ?? [],
      registrations: regsRes.data ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * POST /api/account/channel-partners (admin+)
 * Updates portal slug & protection window OR adds a verified channel partner.
 */
export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');
    if (!canManageChannelPartners(ctx.role)) {
      throw new ForbiddenError('Admin permission required');
    }

    const body = await request.json().catch(() => null);
    const parsed = PostBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid request payload' },
        { status: 400 }
      );
    }

    const admin = supabaseAdmin();

    if (parsed.data.action === 'update_settings') {
      const normalizedSlug = parsed.data.slug?.trim() || null;
      const { data: updated, error } = await admin
        .from('accounts')
        .update({
          slug: normalizedSlug,
          cp_protection_days: parsed.data.cp_protection_days,
        })
        .eq('id', ctx.accountId)
        .select('slug, cp_protection_days')
        .single();

      if (error) {
        if (isUniqueViolation(error)) {
          return NextResponse.json(
            { error: 'This portal slug is already claimed by another team.' },
            { status: 409 }
          );
        }
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json(updated);
    }

    const formattedPhone = formatPhoneForPartner(parsed.data.phone);
    if (!formattedPhone) {
      return NextResponse.json(
        { error: 'Enter a valid mobile number with country code' },
        { status: 400 }
      );
    }

    const { data: created, error: createErr } = await admin
      .from('channel_partners')
      .insert({
        account_id: ctx.accountId,
        name: parsed.data.name,
        phone: formattedPhone,
        company_name: parsed.data.company_name || null,
        rera_id: parsed.data.rera_id || null,
        is_active: true,
      })
      .select('*')
      .single();

    if (createErr) {
      if (isUniqueViolation(createErr)) {
        return NextResponse.json(
          { error: 'A channel partner with this phone number already exists.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: createErr.message }, { status: 500 });
    }

    return NextResponse.json({ partner: created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * PATCH /api/account/channel-partners (admin+)
 * Toggles partner active state or updates a lead protection registration status.
 */
export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin');
    if (!canManageChannelPartners(ctx.role)) {
      throw new ForbiddenError('Admin permission required');
    }

    const body = await request.json().catch(() => null);
    const parsed = PatchBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid update payload' },
        { status: 400 }
      );
    }

    const admin = supabaseAdmin();

    if (parsed.data.partnerId && parsed.data.is_active !== undefined) {
      const { data, error } = await admin
        .from('channel_partners')
        .update({ is_active: parsed.data.is_active })
        .eq('id', parsed.data.partnerId)
        .eq('account_id', ctx.accountId)
        .select('*')
        .single();

      if (error || !data) {
        return NextResponse.json(
          { error: 'Channel partner not found' },
          { status: 404 }
        );
      }
      return NextResponse.json({ partner: data });
    }

    if (parsed.data.registrationId && parsed.data.status) {
      const { data, error } = await admin
        .from('cp_registrations')
        .update({ status: parsed.data.status })
        .eq('id', parsed.data.registrationId)
        .eq('account_id', ctx.accountId)
        .select('*')
        .single();

      if (error || !data) {
        return NextResponse.json(
          { error: 'Registration record not found' },
          { status: 404 }
        );
      }
      return NextResponse.json({ registration: data });
    }

    return NextResponse.json(
      { error: 'Specify partnerId + is_active or registrationId + status' },
      { status: 400 }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
