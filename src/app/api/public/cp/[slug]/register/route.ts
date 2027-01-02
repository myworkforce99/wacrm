import { NextResponse } from 'next/server';
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { findOrCreateContact, resolveAuditUserId } from '@/lib/api/v1/contacts';
import { isSubscriptionBlocked } from '@/lib/billing/entitlements';
import { findExistingContact, isUniqueViolation } from '@/lib/contacts/dedupe';
import { parseBudget } from '@/lib/contacts/parse-budget';
import { sendPushToUser } from '@/lib/push';
import { runAutomationsForTrigger } from '@/lib/automations/engine';
import { dispatchConversationAssigned } from '@/lib/automations/assignment-events';
import { dispatchWebhookEvent } from '@/lib/webhooks/deliver';
import {
  autoRouteIfConfigured,
  ensureConversationForContact,
} from '@/lib/integrations/ingest-lead';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import {
  normalizePhone,
  parseInternationalPhone,
} from '@/lib/whatsapp/phone-utils';

const CpRegisterSchema = z.object({
  cp_name: z.string().trim().min(1, 'Partner name is required').max(150),
  cp_phone: z.string().trim().min(7, 'Partner phone is required').max(30),
  cp_company: z.string().trim().max(150).nullable().optional(),
  cp_rera_id: z.string().trim().max(80).nullable().optional(),
  lead_name: z.string().trim().min(1, 'Client name is required').max(150),
  lead_phone: z.string().trim().min(7, 'Client phone is required').max(30),
  property_id: z.string().uuid().nullable().optional(),
  budget_text: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function normalizeInputPhone(raw: string): string | null {
  const trimmed = raw.trim();
  const digits = normalizePhone(trimmed);
  if (!digits || digits.length < 7) return null;
  if (!trimmed.startsWith('+') && /^[6-9]\d{9}$/.test(digits)) {
    return parseInternationalPhone(`+91${digits}`);
  }
  if (!trimmed.startsWith('+')) {
    return parseInternationalPhone(`+${digits}`);
  }
  return parseInternationalPhone(trimmed);
}

/**
 * POST /api/public/cp/[slug]/register
 *
 * Unauthenticated sub-broker (Channel Partner) lead protection intake.
 * Checks CRM phone deduplication BEFORE creating a contact and NEVER exposes
 * existing contact PII, owner/agent details, or prior broker identity on collision.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const ip = clientIp(request);
  const limit = checkRateLimit(`cp-reg:${ip}`, RATE_LIMITS.cpRegister);
  if (!limit.success) return rateLimitResponse(limit);

  const { slug } = await params;
  const normalizedSlug = slug?.trim().toLowerCase();
  if (!normalizedSlug || !SLUG_RE.test(normalizedSlug)) {
    return NextResponse.json({ error: 'Portal not found' }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const parsed = CpRegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid submission' },
      { status: 400 }
    );
  }

  const cpE164 = normalizeInputPhone(parsed.data.cp_phone);
  const leadE164 = normalizeInputPhone(parsed.data.lead_phone);
  if (!cpE164 || !leadE164) {
    return NextResponse.json(
      { error: 'Please provide valid phone numbers with country code' },
      { status: 400 }
    );
  }

  const cpDigits = normalizePhone(cpE164);
  const leadDigits = normalizePhone(leadE164);
  if (cpDigits === leadDigits) {
    return NextResponse.json(
      { error: 'Partner phone and client phone cannot be identical' },
      { status: 400 }
    );
  }

  const admin = supabaseAdmin();
  const { data: account, error: accErr } = await admin
    .from('accounts')
    .select(
      'id, name, slug, cp_protection_days, subscription_status, current_period_end'
    )
    .eq('slug', normalizedSlug)
    .maybeSingle();

  if (accErr || !account) {
    return NextResponse.json({ error: 'Portal not found' }, { status: 404 });
  }

  if (
    isSubscriptionBlocked(
      account.subscription_status as string | null,
      account.current_period_end as string | null
    )
  ) {
    return NextResponse.json(
      { error: 'Workspace portal is currently paused' },
      { status: 403 }
    );
  }

  // Validate property belongs to the workspace if chosen
  if (parsed.data.property_id) {
    const { data: prop } = await admin
      .from('properties')
      .select('id')
      .eq('id', parsed.data.property_id)
      .eq('account_id', account.id)
      .maybeSingle();
    if (!prop) {
      return NextResponse.json(
        { error: 'Selected property was not found' },
        { status: 400 }
      );
    }
  }

  // 1. Resolve or register the Channel Partner
  let partner: { id: string; is_active: boolean } | null = null;
  const { data: existingPartner } = await admin
    .from('channel_partners')
    .select('id, is_active')
    .eq('account_id', account.id)
    .eq('phone_normalized', cpDigits)
    .maybeSingle();

  if (existingPartner) {
    partner = existingPartner as { id: string; is_active: boolean };
    if (!partner.is_active) {
      return NextResponse.json(
        {
          error:
            'Your partner profile is currently inactive. Please contact the sales desk.',
        },
        { status: 403 }
      );
    }
  } else {
    const { data: newPartner, error: partnerErr } = await admin
      .from('channel_partners')
      .insert({
        account_id: account.id,
        name: parsed.data.cp_name,
        phone: cpE164,
        company_name: parsed.data.cp_company || null,
        rera_id: parsed.data.cp_rera_id || null,
        is_active: true,
      })
      .select('id, is_active')
      .single();

    if (partnerErr || !newPartner) {
      if (isUniqueViolation(partnerErr)) {
        const { data: raced } = await admin
          .from('channel_partners')
          .select('id, is_active')
          .eq('account_id', account.id)
          .eq('phone_normalized', cpDigits)
          .maybeSingle();
        if (raced) partner = raced as { id: string; is_active: boolean };
      }
      if (!partner) {
        console.error('[public/cp/register] partner error:', partnerErr);
        return NextResponse.json(
          { error: 'Unable to register partner profile' },
          { status: 500 }
        );
      }
    } else {
      partner = newPartner as { id: string; is_active: boolean };
    }
  }

  // 2. Zero-PII duplicate / lead protection check
  const existingContact = await findExistingContact(
    admin,
    account.id,
    leadE164
  );
  const nowIso = new Date().toISOString();

  if (existingContact) {
    const { data: activeReg } = await admin
      .from('cp_registrations')
      .select('id, channel_partner_id, protection_expires_at')
      .eq('account_id', account.id)
      .eq('contact_id', existingContact.id)
      .eq('status', 'active')
      .gt('protection_expires_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (activeReg && activeReg.channel_partner_id === partner.id) {
      return NextResponse.json({
        status: 'already_protected',
        registrationId: activeReg.id,
        protectedUntil: activeReg.protection_expires_at,
      });
    }

    // Never leak existing lead name, owner, email, or prior partner identity!
    return NextResponse.json(
      {
        status: 'duplicate_rejected',
        error: 'This client is already registered in our system.',
      },
      { status: 409 }
    );
  }

  // 3. Create new CRM contact + lead_details + cp_registration + admin alert
  try {
    const auditUserId = await resolveAuditUserId(admin, account.id);
    const { id: contactId, created } = await findOrCreateContact(
      admin,
      account.id,
      auditUserId,
      {
        phone: leadE164,
        name: parsed.data.lead_name,
      }
    );

    if (!created) {
      return NextResponse.json(
        {
          status: 'duplicate_rejected',
          error: 'This client is already registered in our system.',
        },
        { status: 409 }
      );
    }

    const parsedBudgetMax = parsed.data.budget_text
      ? parseBudget(parsed.data.budget_text)
      : null;

    const { error: ldErr } = await admin.from('lead_details').upsert(
      {
        account_id: account.id,
        contact_id: contactId,
        source: 'Channel Partner',
        budget_max:
          parsedBudgetMax && !Number.isNaN(parsedBudgetMax)
            ? parsedBudgetMax
            : null,
      },
      { onConflict: 'contact_id' }
    );
    if (ldErr) {
      console.warn(
        '[public/cp/register] lead_details upsert warning:',
        ldErr.message
      );
    }

    if (parsed.data.notes) {
      await admin.from('contact_notes').insert({
        account_id: account.id,
        contact_id: contactId,
        user_id: auditUserId,
        note_text: `[Channel Partner: ${parsed.data.cp_name}${parsed.data.cp_company ? ` (${parsed.data.cp_company})` : ''}] ${parsed.data.notes}`,
      });
    }

    const protectionDays =
      typeof account.cp_protection_days === 'number' &&
      account.cp_protection_days >= 1
        ? account.cp_protection_days
        : 45;
    const protectedUntil = new Date(
      Date.now() + protectionDays * 86_400_000
    ).toISOString();

    const { data: reg, error: regErr } = await admin
      .from('cp_registrations')
      .insert({
        account_id: account.id,
        channel_partner_id: partner.id,
        contact_id: contactId,
        property_id: parsed.data.property_id || null,
        status: 'active',
        protection_expires_at: protectedUntil,
      })
      .select('id, protection_expires_at')
      .single();

    if (regErr || !reg) {
      console.error('[public/cp/register] registration insert error:', regErr);
      return NextResponse.json(
        { error: 'Failed to create protection record' },
        { status: 500 }
      );
    }

    const cpPartnerLabel = `${parsed.data.cp_name}${parsed.data.cp_company ? ` (${parsed.data.cp_company})` : ''}`;

    // Ensure an open CRM conversation exists, auto-route via active rules,
    // trigger `new_contact_created` automations, and seed an open CP-attributed deal
    let conversationId: string | null = null;
    let assignedAgentUserId: string | null = null;
    try {
      const conv = await ensureConversationForContact(
        admin,
        account.id,
        contactId,
        auditUserId
      );
      conversationId = conv?.id ?? null;
      assignedAgentUserId = conv?.assigned_agent_id ?? null;
      const wasUnassigned = !assignedAgentUserId;

      if (created && conversationId && !assignedAgentUserId) {
        assignedAgentUserId = await autoRouteIfConfigured({
          db: admin,
          accountId: account.id,
          contactId,
          conversationId,
        });
      }

      if (wasUnassigned && assignedAgentUserId && conversationId) {
        await dispatchConversationAssigned({
          accountId: account.id,
          contactId,
          conversationId,
          previousAgentId: null,
          nextAgentId: assignedAgentUserId,
          vars: {
            name: parsed.data.lead_name,
            source: 'Channel Partner',
          },
        });
      }

      if (created) {
        await runAutomationsForTrigger({
          accountId: account.id,
          triggerType: 'new_contact_created',
          contactId,
          context: {
            conversation_id: conversationId ?? undefined,
            vars: {
              name: parsed.data.lead_name,
              phone: leadE164,
              source: 'Channel Partner',
              channel_partner: cpPartnerLabel,
            },
          },
        });
      }

      const { data: pipeline } = await admin
        .from('pipelines')
        .select('id')
        .eq('account_id', account.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (pipeline?.id) {
        const { data: firstStage } = await admin
          .from('pipeline_stages')
          .select('id')
          .eq('pipeline_id', pipeline.id)
          .order('position', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (firstStage?.id) {
          let propTitle: string | null = null;
          let propPrice: number | null = null;
          let propCommPct: number | null = null;
          if (parsed.data.property_id) {
            const { data: pRow } = await admin
              .from('properties')
              .select('title, price, commission_pct')
              .eq('id', parsed.data.property_id)
              .maybeSingle();
            if (pRow) {
              propTitle = (pRow.title as string | null) ?? null;
              propPrice = (pRow.price as number | null) ?? null;
              propCommPct = (pRow.commission_pct as number | null) ?? null;
            }
          }

          let assignedProfileId: string | null = null;
          if (assignedAgentUserId) {
            const { data: prof } = await admin
              .from('profiles')
              .select('id')
              .eq('account_id', account.id)
              .eq('user_id', assignedAgentUserId)
              .maybeSingle();
            assignedProfileId = (prof?.id as string | undefined) ?? null;
          }

          const dealVal =
            parsedBudgetMax && !Number.isNaN(parsedBudgetMax)
              ? parsedBudgetMax
              : (propPrice ?? 0);

          const dealPayload = {
            user_id: assignedAgentUserId ?? auditUserId,
            property_id: parsed.data.property_id || null,
            title: propTitle
              ? `${parsed.data.lead_name} — ${propTitle}`
              : `${parsed.data.lead_name} (CP Lead)`,
            value: dealVal,
            commission_pct: propCommPct,
            channel_partner_name: cpPartnerLabel,
            assigned_to: assignedProfileId,
            last_activity_at: new Date().toISOString(),
          };

          // `on_contact_created_lifecycle` trigger may already have seeded an
          // initial open deal for this new contact; enrich it instead of duplicating.
          const dealsTable = admin.from('deals') as unknown as {
            select?: (...args: unknown[]) => {
              eq: (...a: unknown[]) => unknown;
            };
            update?: (row: Record<string, unknown>) => {
              eq: (col: string, val: string) => Promise<{ error?: unknown }>;
            };
            insert: (
              row: Record<string, unknown>
            ) => Promise<{ error?: unknown }>;
          };

          let existingOpenDealId: string | null = null;
          if (typeof dealsTable.select === 'function') {
            const { data: existingOpenDeal } = await admin
              .from('deals')
              .select('id')
              .eq('account_id', account.id)
              .eq('contact_id', contactId)
              .eq('status', 'open')
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            existingOpenDealId =
              (existingOpenDeal?.id as string | undefined) ?? null;
          }

          if (existingOpenDealId && typeof dealsTable.update === 'function') {
            await dealsTable.update(dealPayload).eq('id', existingOpenDealId);
          } else {
            await admin.from('deals').insert({
              account_id: account.id,
              contact_id: contactId,
              pipeline_id: pipeline.id,
              stage_id: firstStage.id,
              status: 'open',
              ...dealPayload,
            });
          }
        }
      }
    } catch (loopErr) {
      console.warn('[public/cp/register] post-register loop warning:', loopErr);
    }

    // Notify workspace owner/admins (best-effort)
    try {
      const { data: admins } = await admin
        .from('profiles')
        .select('user_id')
        .eq('account_id', account.id)
        .in('account_role', ['owner', 'admin']);

      const title = `CP Lead Registered: ${parsed.data.lead_name}`;
      const bodyText = `Submitted by ${parsed.data.cp_name}${parsed.data.cp_company ? ` (${parsed.data.cp_company})` : ''}`;

      if (admins && admins.length > 0) {
        await admin.from('notifications').insert(
          admins.map((a: { user_id: string }) => ({
            account_id: account.id,
            user_id: a.user_id,
            type: 'cp_lead_registered' as const,
            contact_id: contactId,
            title,
            body: bodyText,
          }))
        );
        await Promise.allSettled(
          admins.map((a: { user_id: string }) =>
            sendPushToUser(a.user_id, {
              title,
              body: bodyText,
              url: `/contacts?contactId=${contactId}`,
            })
          )
        );
      }
    } catch (notifyErr) {
      console.warn('[public/cp/register] notify warning:', notifyErr);
    }

    void dispatchWebhookEvent(admin, account.id, 'cp.lead_registered', {
      registration_id: reg.id,
      contact_id: contactId,
      channel_partner_id: partner.id,
      channel_partner_name: parsed.data.cp_name,
      channel_partner_company: parsed.data.cp_company || null,
      property_id: parsed.data.property_id || null,
      protected_until: reg.protection_expires_at,
    }).catch(() => {});

    return NextResponse.json(
      {
        status: 'registered',
        registrationId: reg.id,
        protectedUntil: reg.protection_expires_at,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[public/cp/register] unexpected error:', err);
    return NextResponse.json(
      { error: 'Failed to submit registration' },
      { status: 500 }
    );
  }
}
