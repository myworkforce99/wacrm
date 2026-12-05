import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { ingestPortalLead } from '@/lib/integrations/ingest-lead';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';

const TestLeadBodySchema = z.object({
  source: z.string().trim().min(1).max(60).default('99acres'),
  name: z.string().trim().min(1).max(120).default('Support Test Lead'),
  phone: z.string().trim().min(7).max(30).default('+919876543210'),
  email: z.string().trim().email().optional().or(z.literal('')),
  location_preference: z.string().trim().max(120).optional(),
  configuration: z.string().trim().max(40).optional(),
  budget_min: z.number().nonnegative().optional(),
  budget_max: z.number().nonnegative().optional(),
});

type Params = { params: Promise<{ accountId: string }> };

/**
 * POST /api/super-admin/support/portals/[accountId]/test-lead
 *
 * Injects a synthetic test lead through `ingestPortalLead()` for a customer
 * workspace so support can verify deduplication, `lead_routing_rules`, and
 * `new_contact_created` automations end-to-end.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { admin, userId, email: operatorEmail } = await requireSuperAdmin();
    const { accountId } = await params;

    const { data: account, error: accErr } = await admin
      .from('accounts')
      .select('id, name')
      .eq('id', accountId)
      .maybeSingle();

    if (accErr) {
      return NextResponse.json(
        { error: 'Failed to load workspace' },
        { status: 500 }
      );
    }
    if (!account) {
      return NextResponse.json(
        { error: 'Workspace not found' },
        { status: 404 }
      );
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = TestLeadBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? 'Invalid test lead payload',
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const result = await ingestPortalLead({
      db: admin,
      accountId,
      lead: {
        source: data.source,
        name: data.name,
        phone: data.phone,
        email: data.email || null,
        location_preference: data.location_preference || null,
        configuration: data.configuration || null,
        budget_min: data.budget_min ?? null,
        budget_max: data.budget_max ?? null,
        notes: '[TEST_LEAD] Synthetic lead injected by Super Admin support',
      },
    });

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail,
      action: 'support.test_lead_injected',
      targetAccountId: accountId,
      targetEntity: 'contact',
      targetId: result.contactId,
      metadata: {
        is_test: true,
        source: result.source,
        created: result.created,
        conversation_id: result.conversationId,
      },
      request,
    });

    return NextResponse.json({
      success: true,
      is_test: true,
      result,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
