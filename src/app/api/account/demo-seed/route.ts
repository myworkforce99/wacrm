// ============================================================
// /api/account/demo-seed
//
//   POST   — Idempotently seeds realistic Indian real estate demo records
//            (5 leads across 99acres/MagicBricks/Meta Ads/NoBroker/Walk-in,
//            2 RERA properties, open/won deals, 2 site visits) tagged
//            `"Sample Data"`. Stores created IDs in `accounts.settings.demo_seed_ids`
//            so DELETE removes only synthetic sample rows. Admin+ only.
//   DELETE — Safely cleans up previously seeded sample records. Admin+ only.
// ============================================================

import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';

interface DemoSeedIds {
  propertyIds: string[];
  contactIds: string[];
  dealIds: string[];
  visitIds: string[];
}

export async function POST() {
  try {
    const { supabase, accountId, userId, account } = await requireRole('admin');
    const limit = checkRateLimit(
      `admin:demo-seed:${userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const settings = (account.settings as Record<string, unknown> | null) ?? {};
    if (settings.demo_seeded === true) {
      return NextResponse.json({ ok: true, alreadySeeded: true });
    }

    // 1. Ensure "Sample Data" tag exists
    const { data: existingTag } = await supabase
      .from('tags')
      .select('id')
      .eq('account_id', accountId)
      .eq('name', 'Sample Data')
      .maybeSingle();

    let sampleTagId = existingTag?.id as string | undefined;
    if (!sampleTagId) {
      const { data: newTag } = await supabase
        .from('tags')
        .insert({
          account_id: accountId,
          user_id: userId,
          name: 'Sample Data',
          color: '#6366f1',
        })
        .select('id')
        .single();
      sampleTagId = newTag?.id;
    }

    // 2. Insert 2 RERA Indian properties
    const { data: insertedProps, error: propErr } = await supabase
      .from('properties')
      .insert([
        {
          account_id: accountId,
          title: 'Prestige Lakeside Habitat 3BHK',
          project_name: 'Prestige Lakeside Habitat',
          builder_name: 'Prestige Group',
          location: 'Whitefield, Bengaluru',
          price: 14500000,
          property_type: 'Apartment',
          bedrooms: 3,
          configuration: '3BHK',
          carpet_area: 1420,
          possession_status: 'ready_to_move',
          listing_status: 'available',
          units_total: 12,
          units_available: 4,
          commission_pct: 2,
          maps_url: 'https://maps.google.com/?q=12.9569,77.7497',
          rera_id: 'PRM/KA/RERA/1251/446/PR/171015/000394',
          tags: ['Sample Data', 'Ready to Move', 'Clubhouse'],
        },
        {
          account_id: accountId,
          title: 'Lodha Park Sea-View 4BHK',
          project_name: 'Lodha Park',
          builder_name: 'Lodha Group',
          location: 'Worli, Mumbai',
          price: 42000000,
          property_type: 'Apartment',
          bedrooms: 4,
          configuration: '4BHK',
          carpet_area: 1980,
          possession_status: 'nearing_possession',
          listing_status: 'available',
          units_total: 8,
          units_available: 2,
          commission_pct: 2,
          maps_url: 'https://maps.google.com/?q=19.0005,72.8260',
          rera_id: 'P51900001339',
          tags: ['Sample Data', 'Luxury', 'Sea View'],
        },
      ])
      .select('id');

    if (propErr) {
      console.error('[demo-seed] properties insert failed:', propErr);
      return NextResponse.json(
        { error: 'Failed to seed sample properties' },
        { status: 500 }
      );
    }

    const propertyIds = (insertedProps ?? []).map((p) => p.id);

    // 3. Insert 5 Indian sample leads (using distinct synthetic +9190000000xx numbers)
    const suffix = String(Math.floor(10 + Math.random() * 89));
    const sampleContactsSpec = [
      {
        name: 'Aarav Mehta',
        phone: `+91900001${suffix}1`,
        email: 'aarav.mehta.sample@example.in',
        source: '99acres',
        location: 'Whitefield, Bengaluru',
        min: 12000000,
        max: 16000000,
        configs: ['3BHK'],
        intent: 'End Use',
        possession: 'ready_to_move_only',
      },
      {
        name: 'Priya Nair',
        phone: `+91900001${suffix}2`,
        email: 'priya.nair.sample@example.in',
        source: 'MagicBricks',
        location: 'Indiranagar, Bengaluru',
        min: 9000000,
        max: 13000000,
        configs: ['2BHK', '3BHK'],
        intent: 'Investment',
        possession: 'any',
      },
      {
        name: 'Vikram Deshmukh',
        phone: `+91900001${suffix}3`,
        email: 'vikram.d.sample@example.in',
        source: 'Meta Ads',
        location: 'Worli, Mumbai',
        min: 35000000,
        max: 50000000,
        configs: ['4BHK'],
        intent: 'End Use',
        possession: 'under_construction_ok',
      },
      {
        name: 'Neha Kapoor',
        phone: `+91900001${suffix}4`,
        email: 'neha.kapoor.sample@example.in',
        source: 'NoBroker',
        location: 'HSR Layout, Bengaluru',
        min: 7500000,
        max: 10500000,
        configs: ['2BHK'],
        intent: 'Rental Yield',
        possession: 'ready_to_move_only',
      },
      {
        name: 'Rohan Iyer',
        phone: `+91900001${suffix}5`,
        email: 'rohan.iyer.sample@example.in',
        source: 'Walk-in',
        location: 'Sarjapur Road, Bengaluru',
        min: 11000000,
        max: 15000000,
        configs: ['3BHK'],
        intent: 'End Use',
        possession: 'any',
      },
    ];

    const { data: insertedContacts, error: contactsErr } = await supabase
      .from('contacts')
      .insert(
        sampleContactsSpec.map((c) => ({
          account_id: accountId,
          user_id: userId,
          name: c.name,
          phone: c.phone,
          email: c.email,
        }))
      )
      .select('id, phone');

    if (contactsErr) {
      console.error('[demo-seed] contacts insert failed:', contactsErr);
      return NextResponse.json(
        { error: 'Failed to seed sample contacts' },
        { status: 500 }
      );
    }

    const contactIds = (insertedContacts ?? []).map((c) => c.id);

    if (contactIds.length > 0) {
      await supabase.from('lead_details').upsert(
        contactIds.map((cid, idx) => {
          const spec = sampleContactsSpec[idx];
          return {
            account_id: accountId,
            contact_id: cid,
            source: spec.source,
            location_preference: spec.location,
            budget_min: spec.min,
            budget_max: spec.max,
            configuration_preference: spec.configs,
            property_type: 'Apartment',
            intent: spec.intent,
            possession_preference: spec.possession,
          };
        }),
        { onConflict: 'contact_id' }
      );

      if (sampleTagId) {
        await supabase.from('contact_tags').insert(
          contactIds.map((cid) => ({
            contact_id: cid,
            tag_id: sampleTagId,
          }))
        );
      }
    }

    // 4. Create sample deals if the workspace has a pipeline + stages, and
    // capture ALL deals linked to the sample contacts (including any created by
    // the DB `contact_created_lifecycle_trigger`) so DELETE cleans up cleanly.
    const dealIdSet = new Set<string>();
    const { data: pipelines } = await supabase
      .from('pipelines')
      .select('id, pipeline_stages(id, position)')
      .eq('account_id', accountId)
      .order('created_at', { ascending: true })
      .limit(1);

    const firstPipeline = pipelines?.[0] as
      | {
          id: string;
          pipeline_stages?: Array<{ id: string; position: number }>;
        }
      | undefined;

    if (
      firstPipeline?.id &&
      Array.isArray(firstPipeline.pipeline_stages) &&
      firstPipeline.pipeline_stages.length > 0 &&
      contactIds.length >= 3
    ) {
      const stages = [...firstPipeline.pipeline_stages].sort(
        (a, b) => a.position - b.position
      );
      const { data: profileRow } = await supabase
        .from('profiles')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle();

      const stageSiteVisit = stages[Math.min(2, stages.length - 1)].id;
      const stageNegotiation = stages[Math.min(3, stages.length - 1)].id;
      const stageBooking = stages[stages.length - 1].id;

      // Enrich the trigger-created deals (from migration 127's
      // contact_created_lifecycle_trigger) instead of inserting duplicates,
      // and attach `property_id` so demo pipelines showcase 5 clean deals.
      const dealUpdates = [
        {
          contactId: contactIds[0],
          stageId: stageSiteVisit,
          propertyId: propertyIds[0] ?? null,
          title: 'Aarav Mehta — Prestige Lakeside 3BHK',
          value: 14500000,
          status: 'open',
        },
        {
          contactId: contactIds[2],
          stageId: stageNegotiation,
          propertyId: propertyIds[1] ?? propertyIds[0] ?? null,
          title: 'Vikram Deshmukh — Lodha Park 4BHK',
          value: 42000000,
          status: 'open',
        },
        {
          contactId: contactIds[1],
          stageId: stageBooking,
          propertyId: propertyIds[0] ?? null,
          title: 'Priya Nair — Token Paid (Sample Booking)',
          value: 11500000,
          wonValue: 11500000,
          status: 'won',
          closedAt: new Date().toISOString(),
        },
      ];

      for (const spec of dealUpdates) {
        const { data: existingDeal } = await supabase
          .from('deals')
          .select('id')
          .eq('account_id', accountId)
          .eq('contact_id', spec.contactId)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        const patch: Record<string, unknown> = {
          pipeline_id: firstPipeline.id,
          stage_id: spec.stageId,
          assigned_to: profileRow?.id ?? null,
          property_id: spec.propertyId,
          title: spec.title,
          value: spec.value,
          currency: 'INR',
          status: spec.status,
          ...(spec.wonValue !== undefined ? { won_value: spec.wonValue } : {}),
          ...(spec.closedAt ? { closed_at: spec.closedAt } : {}),
        };

        if (existingDeal?.id) {
          const { error: updErr } = await supabase
            .from('deals')
            .update(patch)
            .eq('id', existingDeal.id);
          if (updErr) {
            console.error('[demo-seed] deal update failed:', updErr);
          } else {
            dealIdSet.add(existingDeal.id);
          }
        } else {
          const { data: insertedDeal, error: insErr } = await supabase
            .from('deals')
            .insert({
              account_id: accountId,
              user_id: userId,
              contact_id: spec.contactId,
              ...patch,
            })
            .select('id')
            .single();
          if (insErr) {
            console.error('[demo-seed] deal insert failed:', insErr);
          } else if (insertedDeal?.id) {
            dealIdSet.add(insertedDeal.id);
          }
        }
      }
    }

    if (contactIds.length > 0) {
      const { data: linkedDeals } = await supabase
        .from('deals')
        .select('id')
        .in('contact_id', contactIds);
      for (const d of linkedDeals ?? []) dealIdSet.add(d.id);
    }
    const dealIds = Array.from(dealIdSet);

    // 5. Schedule 2 sample site visits (today + tomorrow).
    // Include explicit `pickup_required` & `pickup_location` on every row
    // so PostgREST batch insert does not turn omitted keys into NULL against
    // the NOT NULL `pickup_required` constraint.
    const visitIds: string[] = [];
    if (contactIds.length >= 2 && propertyIds.length >= 1) {
      const todaySlot = new Date();
      todaySlot.setHours(16, 0, 0, 0);
      const tomorrowSlot = new Date(Date.now() + 24 * 60 * 60 * 1000);
      tomorrowSlot.setHours(11, 30, 0, 0);

      const { data: insertedVisits, error: visitsErr } = await supabase
        .from('site_visits')
        .insert([
          {
            account_id: accountId,
            contact_id: contactIds[0],
            property_id: propertyIds[0],
            scheduled_at: todaySlot.toISOString(),
            status: 'confirmed',
            pickup_required: true,
            pickup_location: 'Indiranagar Metro Station',
            notes: 'Sample site visit — family prefers east-facing unit.',
          },
          {
            account_id: accountId,
            contact_id: contactIds[2] ?? contactIds[1],
            property_id: propertyIds[1] ?? propertyIds[0],
            scheduled_at: tomorrowSlot.toISOString(),
            status: 'pending',
            pickup_required: false,
            pickup_location: null,
            notes: 'Sample luxury walk-through.',
          },
        ])
        .select('id');

      if (visitsErr) {
        console.error('[demo-seed] site_visits insert failed:', visitsErr);
      }
      for (const v of insertedVisits ?? []) visitIds.push(v.id);
    }

    const demoSeedIds: DemoSeedIds = {
      propertyIds,
      contactIds,
      dealIds,
      visitIds,
    };

    await supabase
      .from('accounts')
      .update({
        settings: {
          ...settings,
          demo_seeded: true,
          demo_seed_ids: demoSeedIds,
        },
      })
      .eq('id', accountId);

    return NextResponse.json({
      ok: true,
      alreadySeeded: false,
      counts: {
        properties: propertyIds.length,
        contacts: contactIds.length,
        deals: dealIds.length,
        visits: visitIds.length,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE() {
  try {
    const { supabase, accountId, userId, account } = await requireRole('admin');
    const limit = checkRateLimit(
      `admin:demo-seed:${userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const settings = {
      ...((account.settings as Record<string, unknown> | null) ?? {}),
    };
    const ids = settings.demo_seed_ids as Partial<DemoSeedIds> | undefined;

    if (ids?.visitIds?.length) {
      await supabase
        .from('site_visits')
        .delete()
        .eq('account_id', accountId)
        .in('id', ids.visitIds);
    }
    if (ids?.contactIds?.length) {
      // Remove any trigger-created deals linked to these contacts before deleting contacts
      await supabase
        .from('deals')
        .delete()
        .eq('account_id', accountId)
        .in('contact_id', ids.contactIds);
    }
    if (ids?.dealIds?.length) {
      await supabase
        .from('deals')
        .delete()
        .eq('account_id', accountId)
        .in('id', ids.dealIds);
    }
    if (ids?.contactIds?.length) {
      await supabase
        .from('contacts')
        .delete()
        .eq('account_id', accountId)
        .in('id', ids.contactIds);
    }
    if (ids?.propertyIds?.length) {
      await supabase
        .from('properties')
        .delete()
        .eq('account_id', accountId)
        .in('id', ids.propertyIds);
    }

    delete settings.demo_seeded;
    delete settings.demo_seed_ids;

    await supabase.from('accounts').update({ settings }).eq('id', accountId);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
