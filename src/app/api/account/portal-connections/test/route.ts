import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import { normalizePortalPayload } from '@/lib/schemas/portal-lead';
import { ingestPortalLead } from '@/lib/integrations/ingest-lead';

const SAMPLE_PORTAL_PAYLOADS: Record<string, Record<string, unknown>> = {
  '99acres': {
    name: 'Test Lead (99acres)',
    phone: '+919900112233',
    email: 'test.99acres@example.com',
    projName: 'Skyline Residency',
    location: 'Noida Sector 62',
    budget: '1.2 Cr',
    query: 'Interested in 3BHK site visit',
  },
  MagicBricks: {
    name: 'Test Lead (MagicBricks)',
    mobile: '+919900112234',
    email: 'test.magicbricks@example.com',
    project: 'Emerald Towers',
    city: 'Gurgaon',
    budget: '95 L',
    message: 'Looking for ready to move apartment',
  },
  HousingCom: {
    lead_name: 'Test Lead (Housing.com)',
    lead_phone: '+919900112235',
    lead_email: 'test.housing@example.com',
    property_title: 'Lakeview Greens',
    city: 'Pune',
    notes: '2BHK urgent requirement',
  },
  NoBroker: {
    customer_name: 'Test Lead (NoBroker)',
    contact_number: '+919900112236',
    email_id: 'test.nobroker@example.com',
    locality: 'HSR Layout, Bengaluru',
    property_type: 'Apartment',
  },
  JustDial: {
    name: 'Test Lead (JustDial)',
    mobile: '+919900112237',
    email: 'test.justdial@example.com',
    area: 'Bandra West',
    category: 'Residential',
    requirement: 'Looking for 3BHK flat',
  },
  MetaLeadAds: {
    full_name: 'Test Lead (Meta Lead Ads)',
    phone_number: '+919900112238',
    email: 'test.meta@example.com',
    bhk: '3BHK',
    budget: '1.5 Cr',
    form_id: 'test_form_001',
  },
  Gmail: {
    name: 'Test Lead (Gmail)',
    phone: '+919900112239',
    email: 'test.gmail@example.com',
    source: 'Gmail',
    location_preference: 'Whitefield',
  },
};

/**
 * Trigger a realistic end-to-end test lead for the requested portal so an
 * admin can verify deduplication, `lead_details`, tags, and routing rules.
 */
export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');

    const limit = checkRateLimit(
      `admin:portalTest:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as {
      portal?: unknown;
    } | null;

    const portal =
      typeof body?.portal === 'string' && body.portal.trim()
        ? body.portal.trim()
        : 'CustomWebhooks';

    const samplePayload = SAMPLE_PORTAL_PAYLOADS[portal] ?? {
      name: `Test Lead (${portal})`,
      phone: '+919900112240',
      email: 'test.webhook@example.com',
      source: portal,
      location_preference: 'Central District',
    };

    const normalized = normalizePortalPayload(portal, samplePayload);
    const result = await ingestPortalLead({
      db: supabaseAdmin(),
      accountId: ctx.accountId,
      lead: normalized,
      portalConnectionKey: portal,
      markConnected: false,
    });

    return NextResponse.json({
      success: true,
      contact_id: result.contactId,
      conversation_id: result.conversationId,
      created: result.created,
      source: result.source,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
