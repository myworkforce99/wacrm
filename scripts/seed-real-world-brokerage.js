/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * scripts/seed-real-world-brokerage.js
 *
 * Idempotent real-world Indian real estate brokerage seed & cleanup script.
 * Creates "Saffron Crest Estates Pvt. Ltd." with an 8-member cross-role team
 * (1 Owner, 2 Admins, 4 Agents [3 active + 1 on leave], 1 Read-Only Viewer),
 * plus an optional Platform Super Admin test operator (`ops-tester@wacrm.app`).
 *
 * Covers every workspace entity so RBAC, team handoffs, routing, pipelines,
 * Lost Reasons, Won ROI, RERA properties + Storage media, site visits, tasks,
 * broadcasts, social approvals, flows, automations, AI KB/usage, Public API,
 * webhooks, invitations, and Super Admin operations can all be tested end-to-end.
 *
 * Usage:
 *   node scripts/seed-real-world-brokerage.js              # Seed / refresh org
 *   node scripts/seed-real-world-brokerage.js --cleanup    # Remove seeded test org + users
 */

const { createClient } = require('@supabase/supabase-js');
const crypto = require('node:crypto');
require('dotenv').config({ path: '.env.local' });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;

if (!SUPABASE_URL || !SERVICE_KEY || !ENCRYPTION_KEY) {
  console.error(
    'Missing required Supabase or encryption env vars in .env.local'
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const ORG_NAME = 'Saffron Crest Estates Pvt. Ltd.';
const DEFAULT_PASSWORD = process.env.SEED_TEST_PASSWORD || 'Test@1234';
const OPS_TESTER_EMAIL = 'ops-tester@wacrm.app';

const TEAM_MEMBERS = [
  {
    key: 'owner',
    role: 'owner',
    email: 'owner@saffroncrest.in',
    name: 'Rajesh Kulkarni',
    available: true,
    presence: 'online',
    title: 'Managing Partner',
  },
  {
    key: 'admin1',
    role: 'admin',
    email: 'admin1@saffroncrest.in',
    name: 'Meera Deshpande',
    available: true,
    presence: 'online',
    title: 'Sales Head - South & Central Mumbai',
  },
  {
    key: 'admin2',
    role: 'admin',
    email: 'admin2@saffroncrest.in',
    name: 'Siddharth Nair',
    available: true,
    presence: 'away',
    title: 'Operations & Inventory Head',
  },
  {
    key: 'agent1',
    role: 'agent',
    email: 'agent1@saffroncrest.in',
    name: 'Kabir Malhotra',
    available: true,
    presence: 'online',
    title: 'Senior Advisor - Luxury & Seafront',
    targetVisits: 16,
    targetBookings: 4,
  },
  {
    key: 'agent2',
    role: 'agent',
    email: 'agent2@saffroncrest.in',
    name: 'Aarti Joshi',
    available: true,
    presence: 'online',
    title: 'Property Advisor - Powai & Thane',
    targetVisits: 18,
    targetBookings: 3,
  },
  {
    key: 'agent3',
    role: 'agent',
    email: 'agent3@saffroncrest.in',
    name: 'Rohan Sawant',
    available: true,
    presence: 'online',
    title: 'Field Executive - Western Suburbs & Pune',
    targetVisits: 20,
    targetBookings: 3,
  },
  {
    key: 'agent4',
    role: 'agent',
    email: 'agent4@saffroncrest.in',
    name: 'Devika Menon',
    available: false, // Explicitly on leave for availability & handoff testing
    presence: 'offline',
    title: 'Advisory Specialist (On Leave)',
    targetVisits: 10,
    targetBookings: 2,
  },
  {
    key: 'viewer',
    role: 'viewer',
    email: 'viewer@saffroncrest.in',
    name: 'Kiran Patwardhan',
    available: false,
    presence: 'offline',
    title: 'Finance & Compliance Auditor',
  },
];

function encryptSecret(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    'aes-256-gcm',
    Buffer.from(ENCRYPTION_KEY, 'hex'),
    iv
  );
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${encrypted}:${authTag.toString('hex')}`;
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function mustOk(res, label) {
  if (res.error) {
    throw new Error(`${label} failed: ${res.error.message}`);
  }
  return res.data;
}

function isoHoursAgo(hours) {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function isoDaysFromNow(days, hourIst = 11) {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  d.setUTCHours(hourIst - 5, 30, 0, 0);
  return d.toISOString();
}

function dateOnlyFromNow(days) {
  return new Date(Date.now() + days * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);
}

// Valid 1x1 teal/gold PNG buffer (~68 bytes) so browser <img> previews always load HTTP 200
function createSamplePngBuffer() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFklEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
    'base64'
  );
}

// Valid minimal PDF 1.4 buffer for real downloadable brochure testing
function createSamplePdfBuffer(title, reraId, priceLabel) {
  const safeTitle = title.replace(/[()\\]/g, '');
  const stream = `BT /F1 14 Tf 50 740 Td (${safeTitle}) Tj 0 -24 Td (MahaRERA: ${reraId} | Guide Price: ${priceLabel}) Tj ET`;
  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

async function listAllAuthUsers() {
  const users = [];
  let page = 1;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw error;
    const batch = data?.users || [];
    users.push(...batch);
    if (batch.length < 200) break;
    page += 1;
  }
  return users;
}

async function cleanupExistingData() {
  console.log('Cleaning up existing Saffron Crest Estates test data...');
  const { data: accounts } = await supabase
    .from('accounts')
    .select('id, name')
    .eq('name', ORG_NAME);

  for (const acc of accounts || []) {
    // Delete property-media files for this workspace
    const { data: folders } = await supabase.storage
      .from('property-media')
      .list(acc.id);
    if (folders && folders.length > 0) {
      const filesToDelete = [];
      for (const item of folders) {
        const subPath = `${acc.id}/${item.name}`;
        const { data: nested } = await supabase.storage
          .from('property-media')
          .list(subPath);
        if (nested && nested.length > 0) {
          for (const f of nested) filesToDelete.push(`${subPath}/${f.name}`);
        } else {
          filesToDelete.push(subPath);
        }
      }
      if (filesToDelete.length > 0) {
        await supabase.storage.from('property-media').remove(filesToDelete);
      }
    }

    // Delete account-scoped child records safely where cascade might be restricted
    await supabase.from('profiles').delete().eq('account_id', acc.id);
    const { error: delAccErr } = await supabase
      .from('accounts')
      .delete()
      .eq('id', acc.id);
    if (delAccErr) {
      console.warn(
        `  Warning deleting account ${acc.id}: ${delAccErr.message}`
      );
    } else {
      console.log(`  Removed workspace ${acc.name} (${acc.id})`);
    }
  }

  // Delete @saffroncrest.in and ops-tester@wacrm.app auth users (+ any empty orphan accounts)
  const authUsers = await listAllAuthUsers();
  const targetEmails = new Set([
    ...TEAM_MEMBERS.map((m) => m.email.toLowerCase()),
    OPS_TESTER_EMAIL.toLowerCase(),
  ]);

  for (const u of authUsers) {
    const email = (u.email || '').toLowerCase();
    if (!targetEmails.has(email)) continue;

    await supabase.from('platform_admins').delete().eq('user_id', u.id);

    const { data: orphanAccounts } = await supabase
      .from('accounts')
      .select('id')
      .eq('owner_user_id', u.id);
    for (const oa of orphanAccounts || []) {
      await supabase.from('profiles').delete().eq('account_id', oa.id);
      await supabase.from('accounts').delete().eq('id', oa.id);
    }

    await supabase.from('profiles').delete().eq('user_id', u.id);
    await supabase.auth.admin.deleteUser(u.id);
    console.log(`  Removed auth user ${email}`);
  }
}

async function createTeamAuthUser(email, fullName, existingUsersMap) {
  const existing = existingUsersMap.get(email.toLowerCase());
  if (existing) {
    await supabase.auth.admin.updateUserById(existing.id, {
      password: DEFAULT_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    return existing.id;
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: DEFAULT_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) {
    throw new Error(`Failed to create user ${email}: ${error.message}`);
  }
  return data.user.id;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  await cleanupExistingData();

  if (args.has('--cleanup')) {
    console.log('\nCleanup complete.');
    return;
  }

  console.log('\n====================================================');
  console.log(`Seeding ${ORG_NAME} (8-Member Brokerage + Ops Tester)`);
  console.log('====================================================\n');

  const existingUsersMap = new Map(
    (await listAllAuthUsers()).map((u) => [(u.email || '').toLowerCase(), u])
  );

  // 1. Create auth users for all 8 team members + platform test operator
  console.log('Step 1: Creating auth users...');
  const userIds = {};
  for (const m of TEAM_MEMBERS) {
    userIds[m.key] = await createTeamAuthUser(
      m.email,
      m.name,
      existingUsersMap
    );
    console.log(`  + ${m.role.padEnd(6)} ${m.name} <${m.email}>`);
  }

  const opsUserId = await createTeamAuthUser(
    OPS_TESTER_EMAIL,
    'Platform Ops Tester',
    existingUsersMap
  );
  // Remove ops-tester's auto-created tenant clutter or keep clean
  const { error: opsErr } = await supabase.from('platform_admins').upsert(
    {
      user_id: opsUserId,
      email: OPS_TESTER_EMAIL,
      note: 'Saffron Crest E2E Verification Operator',
    },
    { onConflict: 'user_id' }
  );
  if (opsErr)
    throw new Error(`Failed platform_admins insert: ${opsErr.message}`);
  console.log(`  + ops    Platform Ops Tester <${OPS_TESTER_EMAIL}>`);

  // 2. Resolve Owner account -> convert into Saffron Crest Estates Pvt. Ltd.
  const ownerUserId = userIds.owner;
  const { data: ownerProf } = await supabase
    .from('profiles')
    .select('id, account_id')
    .eq('user_id', ownerUserId)
    .single();

  if (!ownerProf?.account_id) {
    throw new Error('Owner profile/account missing after auth trigger');
  }
  const accountId = ownerProf.account_id;

  const portalSecret99 = 'sc_99acres_wh_sec_2026';
  const portalSecretMb = 'sc_magicbricks_wh_sec_2026';
  const inboundEmailKey = 'sc_gmail_inbound_sec_2026';

  const { error: accUpdateErr } = await supabase
    .from('accounts')
    .update({
      name: ORG_NAME,
      plan_tier: 'growth',
      subscription_status: 'active',
      seat_limit: 10,
      default_currency: 'INR',
      current_period_end: isoDaysFromNow(45),
      ai_monthly_token_limit: 500000,
      portal_connections: {
        '99acres': {
          connected: true,
          connected_at: isoHoursAgo(240),
          webhook_secret: portalSecret99,
          test_lead_received: true,
          last_lead_at: isoHoursAgo(4),
        },
        MagicBricks: {
          connected: true,
          connected_at: isoHoursAgo(200),
          webhook_secret: portalSecretMb,
          test_lead_received: true,
          last_lead_at: isoHoursAgo(12),
        },
        MetaLeadAds: {
          connected: true,
          connected_at: isoHoursAgo(120),
          test_lead_received: true,
          last_lead_at: isoHoursAgo(2),
        },
        Gmail: {
          connected: true,
          connected_at: isoHoursAgo(180),
          inbound_secret: inboundEmailKey,
          test_lead_received: true,
          last_lead_at: isoHoursAgo(28),
        },
      },
      settings: {
        timezone: 'Asia/Kolkata',
        onboarding_dismissed: true,
        business_type: 'Residential & Luxury Real Estate Brokerage',
        city: 'Mumbai & Pune',
        rera_registration: 'A51900044120',
      },
    })
    .eq('id', accountId);
  if (accUpdateErr) throw accUpdateErr;

  // 3. Rebind all 8 team profiles to Saffron Crest Estates and delete orphan auto-accounts
  console.log('\nStep 2: Consolidating 8 team members under workspace...');
  const profileIds = {};
  for (const m of TEAM_MEMBERS) {
    const uid = userIds[m.key];
    const { data: existingProf } = await supabase
      .from('profiles')
      .select('id, account_id')
      .eq('user_id', uid)
      .maybeSingle();

    const oldAccId = existingProf?.account_id;
    const { data: updatedProf, error: profErr } = await supabase
      .from('profiles')
      .update({
        account_id: accountId,
        account_role: m.role,
        full_name: m.name,
        email: m.email,
        is_available: m.available,
        preferred_locale: 'en',
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', uid)
      .select('id')
      .single();
    if (profErr) throw profErr;
    profileIds[m.key] = updatedProf.id;

    await supabase.from('member_presence').upsert(
      {
        user_id: uid,
        account_id: accountId,
        status: m.presence,
        last_seen_at:
          m.presence === 'online' ? new Date().toISOString() : isoHoursAgo(18),
      },
      { onConflict: 'user_id' }
    );

    if (oldAccId && oldAccId !== accountId) {
      await supabase.from('accounts').delete().eq('id', oldAccId);
    }
  }

  // 4. WhatsApp Config & Approved Message Templates
  console.log(
    '\nStep 3: Seeding WhatsApp config, templates & cost-sheet quick replies...'
  );
  await supabase.from('whatsapp_config').delete().eq('account_id', accountId);
  const mockPhoneNumberId = '998877665544331';
  await supabase
    .from('whatsapp_config')
    .delete()
    .eq('phone_number_id', mockPhoneNumberId);

  await supabase.from('whatsapp_config').insert({
    account_id: accountId,
    user_id: ownerUserId,
    phone_number_id: mockPhoneNumberId,
    waba_id: '887766554433221',
    business_id: '776655443322110',
    onboarding_method: 'embedded_signup',
    access_token: encryptSecret('EAAG_MOCK_SAFFRON_CREST_TOKEN_FOR_TESTING'),
    verify_token: encryptSecret('saffron_verify_token'),
    status: 'connected',
    connected_at: isoHoursAgo(240),
    registered_at: isoHoursAgo(240),
    subscribed_apps_at: isoHoursAgo(240),
    webhook_subscribed_at: isoHoursAgo(240),
    embedded_signup_completed_at: isoHoursAgo(240),
    mirror_inbound_media: true,
  });

  // Ensure templates
  const templatesToSeed = [
    {
      name: 'welcome_brokerage_lead',
      category: 'MARKETING',
      language: 'en',
      header_type: 'TEXT',
      header_content: 'Saffron Crest Estates',
      body_text:
        'Namaste {{1}}, thank you for enquiring about {{2}} in Mumbai/Pune. Reply with a preferred time for a private site visit or brochure.',
      footer_text: 'MahaRERA Reg: A51900044120',
      status: 'APPROVED',
      sample_values: { 1: 'Rohan', 2: 'Worli Seaface 4BHK' },
    },
    {
      name: 'site_visit_confirmed',
      category: 'UTILITY',
      language: 'en',
      header_type: 'TEXT',
      header_content: 'Site Visit Confirmed',
      body_text:
        'Hi {{1}}, your visit for {{2}} is confirmed on {{3}}. Advisor {{4}} will coordinate pickup at {{5}}.',
      footer_text: 'Saffron Crest Estates',
      status: 'APPROVED',
      sample_values: {
        1: 'Anirudh',
        2: 'Crest Marina 4BHK',
        3: 'Tomorrow 11:00 AM',
        4: 'Kabir',
        5: 'BKC Trident',
      },
    },
    {
      name: 'monsoon_launch_offer',
      category: 'MARKETING',
      language: 'en',
      header_type: 'TEXT',
      header_content: 'Zero Stamp Duty Benefit',
      body_text:
        'Hi {{1}}, limited Festive & Pre-Possession Residences available at {{2}} starting {{3}}. Reply YES for updated cost sheet.',
      footer_text: 'Reply STOP to opt out',
      status: 'APPROVED',
      sample_values: {
        1: 'Priya',
        2: 'Powai Lakeview Residences',
        3: '₹1.85 Cr',
      },
    },
    {
      name: 'cost_sheet_pending_review',
      category: 'UTILITY',
      language: 'en',
      header_type: 'NONE',
      header_content: null,
      body_text:
        'Hello {{1}}, please let us know if you reviewed the itemized cost sheet for {{2}} or need home loan slab comparison.',
      footer_text: 'Saffron Crest Advisory',
      status: 'PENDING',
      sample_values: { 1: 'Vikram', 2: 'Powai 3BHK' },
    },
  ];

  for (const tpl of templatesToSeed) {
    await supabase.from('message_templates').upsert(
      {
        account_id: accountId,
        user_id: ownerUserId,
        ...tpl,
      },
      { onConflict: 'account_id,name,language' }
    );
  }

  // Cost-sheet quick reply + standard quick replies
  const { data: csQr } = await supabase
    .from('quick_replies')
    .insert({
      account_id: accountId,
      user_id: ownerUserId,
      title: 'Saffron Crest Property Sheet',
      kind: 'cost_sheet',
      content_text:
        '🏠 *{{property_title}}*\n📍 Location: {{location}}\n💰 Guide Price: {{price}}\n📐 Config: {{property_type}} | {{configuration}} ({{carpet_area}} sq ft)\n🏛️ MahaRERA: {{rera_id}} | Builder: {{builder_name}}\n🔑 Possession: {{possession_status}}\n\n👤 Dedicated Advisor: {{agent_name}} ({{agent_phone}})',
    })
    .select('id')
    .single();

  if (csQr?.id) {
    await supabase
      .from('accounts')
      .update({ cost_sheet_template_id: csQr.id })
      .eq('id', accountId);
  }

  await supabase.from('quick_replies').insert([
    {
      account_id: accountId,
      user_id: userIds.admin1,
      title: 'RERA & Home Loan Docs Checklist',
      kind: 'text',
      content_text:
        'For fast loan sanction with HDFC/SBI/ICICI, keep PAN, Aadhaar, last 3 months salary slips / 2-yr ITR, and 6-month bank statement ready.',
    },
    {
      account_id: accountId,
      user_id: userIds.agent1,
      title: 'NRI Virtual Video Walkthrough',
      kind: 'text',
      content_text:
        'We can host a live 20-minute WhatsApp/Zoom sample-flat walkthrough with our project architect at your convenient time zone.',
    },
  ]);

  // 5. Fetch pre-seeded pipeline + stages + lost reasons (and ensure exact 5 stages + defaults)
  let { data: pipeline } = await supabase
    .from('pipelines')
    .select('id')
    .eq('account_id', accountId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!pipeline) {
    const { data: createdPipe } = await supabase
      .from('pipelines')
      .insert({
        account_id: accountId,
        user_id: ownerUserId,
        name: 'Saffron Residential & Luxury Sales',
      })
      .select('id')
      .single();
    pipeline = createdPipe;
  }

  let { data: stages } = await supabase
    .from('pipeline_stages')
    .select('id, name, position')
    .eq('pipeline_id', pipeline.id)
    .order('position', { ascending: true });

  if (!stages || stages.length < 5) {
    await supabase
      .from('pipeline_stages')
      .delete()
      .eq('pipeline_id', pipeline.id);
    const { data: insertedStages } = await supabase
      .from('pipeline_stages')
      .insert([
        {
          pipeline_id: pipeline.id,
          name: 'New Inquiry',
          position: 0,
          color: '#3b82f6',
        },
        {
          pipeline_id: pipeline.id,
          name: 'Qualified / Call Done',
          position: 1,
          color: '#8b5cf6',
        },
        {
          pipeline_id: pipeline.id,
          name: 'Site Visit',
          position: 2,
          color: '#ec4899',
        },
        {
          pipeline_id: pipeline.id,
          name: 'Negotiation / Offer',
          position: 3,
          color: '#f59e0b',
        },
        {
          pipeline_id: pipeline.id,
          name: 'Booking / Token Paid',
          position: 4,
          color: '#10b981',
        },
      ])
      .select('id, name, position')
      .order('position', { ascending: true });
    stages = insertedStages;
  }
  const stageIds = stages.map((s) => s.id);

  let { data: lostReasons } = await supabase
    .from('lost_reasons')
    .select('id, label')
    .eq('account_id', accountId)
    .order('position', { ascending: true });

  if (!lostReasons || lostReasons.length === 0) {
    const { data: seededReasons } = await supabase
      .from('lost_reasons')
      .insert([
        {
          account_id: accountId,
          label: 'Budget / Price Mismatch',
          position: 0,
          is_active: true,
        },
        {
          account_id: accountId,
          label: 'Bought with Competitor / Direct',
          position: 1,
          is_active: true,
        },
        {
          account_id: accountId,
          label: 'Location Preference Changed',
          position: 2,
          is_active: true,
        },
        {
          account_id: accountId,
          label: 'Home Loan Eligibility Rejected',
          position: 3,
          is_active: true,
        },
        {
          account_id: accountId,
          label: 'Possession Timeline Too Long',
          position: 4,
          is_active: true,
        },
      ])
      .select('id, label');
    lostReasons = seededReasons;
  }

  // 6. Seed 8 RERA Properties with real Storage images & PDF brochures
  console.log(
    '\nStep 4: Seeding 8 RERA properties & uploading Storage media...'
  );
  const samplePng = createSamplePngBuffer();
  const propertySpecs = [
    {
      title: 'Crest Marina Residences — 4BHK Seaface',
      location: 'Worli Sea Face, Mumbai',
      price: 89000000, // ₹8.90 Cr
      property_type: 'apartment',
      bedrooms: 4,
      configuration: '4BHK',
      builder_name: 'Lodha & Partners Luxury',
      project_name: 'Crest Marina',
      rera_id: 'P51900048102',
      possession_status: 'under_construction',
      possession_date: dateOnlyFromNow(360),
      carpet_area: 2650,
      facing: 'West',
      tags: ['sea-view', 'luxury', 'hni'],
    },
    {
      title: 'Saffron Lakeview Heights — 3BHK Deck',
      location: 'Powai, Mumbai',
      price: 28500000, // ₹2.85 Cr
      property_type: 'apartment',
      bedrooms: 3,
      configuration: '3BHK',
      builder_name: 'Hiranandani & Saffron JV',
      project_name: 'Saffron Lakeview',
      rera_id: 'P51800039411',
      possession_status: 'ready_to_move',
      carpet_area: 1420,
      facing: 'North-East',
      tags: ['ready-to-move', 'lake-view'],
    },
    {
      title: 'Pali Hill Crown — 4BHK Simplex',
      location: 'Bandra West, Mumbai',
      price: 145000000, // ₹14.50 Cr
      property_type: 'apartment',
      bedrooms: 4,
      configuration: '4BHK',
      builder_name: 'Rustomjee Crest',
      project_name: 'Pali Hill Crown',
      rera_id: 'P51800051204',
      possession_status: 'nearing_possession',
      possession_date: dateOnlyFromNow(90),
      carpet_area: 3100,
      facing: 'East',
      tags: ['ultra-luxury', 'nri-favorite'],
    },
    {
      title: 'Thane Greenwoods — 2BHK Smart Home',
      location: 'Pokhran Road 2, Thane West',
      price: 11800000, // ₹1.18 Cr
      property_type: 'apartment',
      bedrooms: 2,
      configuration: '2BHK',
      builder_name: 'Raymond Realty',
      project_name: 'Thane Greenwoods',
      rera_id: 'P51700033890',
      possession_status: 'ready_to_move',
      carpet_area: 760,
      facing: 'North',
      tags: ['family', 'oc-received'],
    },
    {
      title: 'Koregaon Verve — 3BHK Garden Residence',
      location: 'Balewadi High Street, Pune',
      price: 16500000, // ₹1.65 Cr
      property_type: 'apartment',
      bedrooms: 3,
      configuration: '3BHK',
      builder_name: 'Panchshil Urban',
      project_name: 'Koregaon Verve',
      rera_id: 'P52100044712',
      possession_status: 'ready_to_move',
      carpet_area: 1380,
      facing: 'East',
      tags: ['pune', 'it-corridor'],
    },
    {
      title: 'Sahyadri Mist Estate — 4BHK Weekend Villa',
      location: 'Tungarli, Lonavala',
      price: 34000000, // ₹3.40 Cr
      property_type: 'villa',
      bedrooms: 4,
      configuration: 'Villa',
      builder_name: 'Saffron Holiday Homes',
      project_name: 'Sahyadri Mist',
      rera_id: 'P52100050129',
      possession_status: 'ready_to_move',
      carpet_area: 3600,
      facing: 'South-East',
      tags: ['holiday-home', 'private-pool'],
    },
    {
      title: 'BKC Equinox — Grade-A Commercial Suite',
      location: 'Bandra Kurla Complex, Mumbai',
      price: 54000000, // ₹5.40 Cr
      property_type: 'commercial',
      bedrooms: 0,
      configuration: 'Commercial',
      builder_name: 'Brookfield & Saffron',
      project_name: 'BKC Equinox',
      rera_id: 'P51800049980',
      possession_status: 'nearing_possession',
      possession_date: dateOnlyFromNow(60),
      carpet_area: 1950,
      facing: 'North',
      tags: ['commercial', 'high-yield'],
    },
    {
      title: 'Alibaug Horizon — NA Residential Plot',
      location: 'Mandwa Jetty Road, Alibaug',
      price: 8800000, // ₹88 L
      property_type: 'plot',
      bedrooms: 0,
      configuration: 'Plot',
      builder_name: 'Coastal Landmarks',
      project_name: 'Alibaug Horizon',
      rera_id: 'P52000041109',
      possession_status: 'ready_to_move',
      carpet_area: 4500,
      facing: 'West',
      tags: ['na-plot', 'coastal'],
    },
  ];

  const insertedProperties = [];
  for (const spec of propertySpecs) {
    const { data: propRow, error: propErr } = await supabase
      .from('properties')
      .insert({
        account_id: accountId,
        ...spec,
        images: [],
        documents: [],
      })
      .select('*')
      .single();
    if (propErr) throw propErr;

    const imgPath = `${accountId}/${propRow.id}/floorplan-preview.png`;
    const pdfPath = `${accountId}/${propRow.id}/rera-brochure.pdf`;
    const pdfBuf = createSamplePdfBuffer(
      spec.title,
      spec.rera_id,
      `INR ${Math.round(spec.price / 100000)}L`
    );

    await supabase.storage.from('property-media').upload(imgPath, samplePng, {
      contentType: 'image/png',
      upsert: true,
    });
    await supabase.storage.from('property-media').upload(pdfPath, pdfBuf, {
      contentType: 'application/pdf',
      upsert: true,
    });

    const imgPub = supabase.storage
      .from('property-media')
      .getPublicUrl(imgPath);
    const pdfPub = supabase.storage
      .from('property-media')
      .getPublicUrl(pdfPath);

    const images = [
      {
        url: imgPub.data.publicUrl,
        path: imgPath,
        name: `${spec.project_name.toLowerCase().replace(/\s+/g, '-')}-plan.png`,
        size: samplePng.length,
      },
    ];
    const documents = [
      {
        url: pdfPub.data.publicUrl,
        path: pdfPath,
        name: `${spec.project_name} RERA Brochure.pdf`,
        size: pdfBuf.length,
      },
    ];

    const { data: finalProp } = await supabase
      .from('properties')
      .update({ images, documents })
      .eq('id', propRow.id)
      .select('*')
      .single();

    insertedProperties.push(finalProp);
  }

  // 7. Seed Tags & Custom Fields
  console.log('\nStep 5: Seeding tags, custom fields & routing rules...');
  const { data: tagRows } = await supabase
    .from('tags')
    .insert([
      {
        account_id: accountId,
        user_id: ownerUserId,
        name: 'hot-buyer',
        color: '#ef4444',
      },
      {
        account_id: accountId,
        user_id: ownerUserId,
        name: 'nri-hni',
        color: '#f59e0b',
      },
      {
        account_id: accountId,
        user_id: ownerUserId,
        name: 'loan-preapproved',
        color: '#10b981',
      },
      {
        account_id: accountId,
        user_id: ownerUserId,
        name: 'ready-possession',
        color: '#3b82f6',
      },
      {
        account_id: accountId,
        user_id: ownerUserId,
        name: 'site-visit-done',
        color: '#8b5cf6',
      },
      {
        account_id: accountId,
        user_id: ownerUserId,
        name: 'investor',
        color: '#0ea5e9',
      },
    ])
    .select('id, name');
  const tagByName = new Map((tagRows || []).map((t) => [t.name, t.id]));

  const { data: customFields } = await supabase
    .from('custom_fields')
    .insert([
      {
        account_id: accountId,
        user_id: ownerUserId,
        field_name: 'Home Loan Bank',
        field_type: 'select',
        field_options: ['HDFC', 'SBI', 'ICICI', 'Self-Funded'],
      },
      {
        account_id: accountId,
        user_id: ownerUserId,
        field_name: 'Decision Timeline (Days)',
        field_type: 'number',
        field_options: null,
      },
    ])
    .select('id, field_name');

  // Lead Routing Rules
  await supabase.from('lead_routing_rules').insert([
    {
      account_id: accountId,
      priority: 1,
      condition_type: 'budget_gte',
      condition_value: '35000000', // >= 3.5 Cr -> Admin/HNI Head
      action_type: 'assign_to_role',
      action_value: 'admin',
      is_active: true,
    },
    {
      account_id: accountId,
      priority: 2,
      condition_type: 'location_contains',
      condition_value: 'Thane',
      action_type: 'assign_to_agent',
      action_value: userIds.agent2,
      is_active: true,
    },
    {
      account_id: accountId,
      priority: 3,
      condition_type: 'configuration',
      condition_value: '4BHK',
      action_type: 'assign_to_agent',
      action_value: userIds.agent1,
      is_active: true,
    },
  ]);

  // Agent Targets for current month
  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1)
    .toISOString()
    .slice(0, 10);
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    .toISOString()
    .slice(0, 10);

  await supabase.from('agent_targets').insert(
    TEAM_MEMBERS.filter((m) => m.role === 'agent').map((m) => ({
      account_id: accountId,
      agent_id: userIds[m.key],
      period_start: periodStart,
      period_end: periodEnd,
      target_visits: m.targetVisits,
      target_bookings: m.targetBookings,
    }))
  );

  // 8. Seed 16 realistic leads (contacts + triggers handle initial convs & deals, then we enrich!)
  console.log(
    '\nStep 6: Seeding 16 leads, conversations, SLA threads, deals & handoff history...'
  );
  const leadFixtures = [
    // --- Kabir (agent1 - Luxury) ---
    {
      name: 'Vikramaditya Singhania',
      phone: '+919820112201',
      email: 'v.singhania@bharatventures.in',
      company: 'Bharat Ventures Capital',
      source: 'Referral',
      budget_min: 75000000,
      budget_max: 95000000,
      location: 'Worli Sea Face',
      config: ['4BHK'],
      possession: 'flexible',
      intent: 'buy',
      ownerKey: 'agent1',
      tags: ['hot-buyer', 'nri-hni'],
      loanBank: 'Self-Funded',
      timelineDays: '15',
      dealStageIdx: 4, // Booking / Token Paid -> WON
      dealValue: 89000000,
      dealStatus: 'won',
      wonValue: 89000000,
      closedHoursAgo: 72,
      propIdx: 0,
      lastMsg:
        'Token RTGS of ₹25L transferred. Please send allotment confirmation.',
      msgs: [
        {
          from: 'customer',
          text: 'Looking at higher floor 4BHK options in Crest Marina Worli.',
          h: 96,
        },
        {
          from: 'agent',
          text: 'Shared 38th floor sea-facing unit plan and RERA cost sheet.',
          h: 94,
        },
        {
          from: 'customer',
          text: 'Token RTGS of ₹25L transferred. Please send allotment confirmation.',
          h: 72,
        },
      ],
    },
    {
      name: 'Dr. Ananya Rao',
      phone: '+919820112202',
      email: 'ananya.rao@breachcandyhealth.in',
      company: 'Breach Candy Clinics',
      source: '99acres',
      budget_min: 80000000,
      budget_max: 110000000,
      location: 'Worli / Bandra West',
      config: ['4BHK'],
      possession: 'nearing_possession_6_months',
      intent: 'buy',
      ownerKey: 'agent1',
      tags: ['hot-buyer', 'site-visit-done'],
      loanBank: 'HDFC',
      timelineDays: '20',
      dealStageIdx: 3, // Negotiation
      dealValue: 89000000,
      dealStatus: 'open',
      propIdx: 0,
      slaOverdueHours: 2.5,
      unread: 1,
      lastMsg: 'Can the builder waive floor-rise above 25th floor?',
      msgs: [
        {
          from: 'agent',
          text: 'Namaste Dr. Rao, thank you for visiting Crest Marina yesterday!',
          h: 18,
        },
        {
          from: 'customer',
          text: 'Can the builder waive floor-rise above 25th floor?',
          h: 2.5,
        },
      ],
    },
    {
      name: 'Nikhil Somani (Dubai NRI)',
      phone: '+971504821903',
      email: 'nikhil.somani@gulfholdings.ae',
      company: 'Gulf Meridian FZCO',
      source: 'Meta Ads',
      budget_min: 120000000,
      budget_max: 155000000,
      location: 'Bandra West',
      config: ['4BHK'],
      possession: 'ready_to_move_only',
      intent: 'invest',
      ownerKey: 'agent1',
      tags: ['nri-hni', 'investor'],
      loanBank: 'Self-Funded',
      timelineDays: '30',
      dealStageIdx: 2, // Site Visit
      dealValue: 145000000,
      dealStatus: 'open',
      propIdx: 2,
      lastMsg: 'Zoom walkthrough works for Sunday 5 PM IST.',
      msgs: [
        {
          from: 'customer',
          text: 'Interested in Pali Hill Crown simplex for NRI family use.',
          h: 30,
        },
        {
          from: 'agent',
          text: 'Arranged virtual architect walkthrough for this weekend.',
          h: 6,
        },
        {
          from: 'customer',
          text: 'Zoom walkthrough works for Sunday 5 PM IST.',
          h: 5,
        },
      ],
    },
    {
      name: 'Suresh Parekh',
      phone: '+919820112204',
      email: 'suresh.parekh@parekhmetals.in',
      company: 'Parekh Precision Metals',
      source: 'MagicBricks',
      budget_min: 48000000,
      budget_max: 60000000,
      location: 'BKC',
      config: ['Commercial'],
      possession: 'nearing_possession_6_months',
      intent: 'invest',
      ownerKey: 'agent1',
      tags: ['investor'],
      loanBank: 'ICICI',
      timelineDays: '45',
      dealStageIdx: 1,
      dealValue: 54000000,
      dealStatus: 'open',
      propIdx: 6,
      lastMsg: 'Share lease yield projection for BKC Equinox 1,950 sqft.',
      msgs: [
        {
          from: 'customer',
          text: 'Share lease yield projection for BKC Equinox 1,950 sqft.',
          h: 14,
        },
        {
          from: 'agent',
          text: 'Sent corporate lease memo (7.8% gross yield projection).',
          h: 12,
        },
      ],
    },
    // --- Aarti (agent2 - Mid-Segment Powai & Thane) ---
    {
      name: 'Pratiksha Gokhale',
      phone: '+919820112205',
      email: 'pratiksha.g@infosys.com',
      company: 'Infosys BPM',
      source: '99acres',
      budget_min: 24000000,
      budget_max: 30000000,
      location: 'Powai',
      config: ['3BHK'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: 'agent2',
      tags: ['hot-buyer', 'loan-preapproved', 'ready-possession'],
      loanBank: 'HDFC',
      timelineDays: '10',
      dealStageIdx: 4, // WON
      dealValue: 28500000,
      dealStatus: 'won',
      wonValue: 28000000,
      closedHoursAgo: 120,
      propIdx: 1,
      lastMsg: 'Agreement registration slot booked at Kurla SRO for Friday!',
      msgs: [
        {
          from: 'customer',
          text: 'HDFC sanction letter received for ₹2.1 Cr.',
          h: 140,
        },
        {
          from: 'agent',
          text: 'Congratulations! Shared registration checklist.',
          h: 122,
        },
        {
          from: 'customer',
          text: 'Agreement registration slot booked at Kurla SRO for Friday!',
          h: 120,
        },
      ],
    },
    {
      name: 'Harish & Kavya Nair',
      phone: '+919820112206',
      email: 'harish.nair@tcs.com',
      company: 'Tata Consultancy Services',
      source: 'NoBroker',
      budget_min: 10500000,
      budget_max: 13000000,
      location: 'Thane West',
      config: ['2BHK'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: 'agent2',
      tags: ['loan-preapproved', 'ready-possession'],
      loanBank: 'SBI',
      timelineDays: '14',
      dealStageIdx: 4, // WON
      dealValue: 11800000,
      dealStatus: 'won',
      wonValue: 11600000,
      closedHoursAgo: 210,
      propIdx: 3,
      lastMsg: 'Keys handover scheduled after bank disbursement.',
      msgs: [
        {
          from: 'agent',
          text: 'SBI disbursement request processed cleanly.',
          h: 212,
        },
        {
          from: 'customer',
          text: 'Keys handover scheduled after bank disbursement.',
          h: 210,
        },
      ],
    },
    {
      name: 'Sameer Kulkarni',
      phone: '+919820112207',
      email: 'sameer.k@axisbank.com',
      company: 'Axis Bank Ltd',
      source: 'Housing.com',
      budget_min: 11000000,
      budget_max: 14000000,
      location: 'Thane West',
      config: ['2BHK'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: 'agent2',
      tags: ['site-visit-done'],
      loanBank: 'HDFC',
      timelineDays: '25',
      dealStageIdx: 2, // Site Visit
      dealValue: 11800000,
      dealStatus: 'open',
      propIdx: 3,
      slaOverdueHours: 1.5,
      unread: 2,
      lastMsg: 'What are the monthly society maintenance charges per sq ft?',
      msgs: [
        {
          from: 'agent',
          text: 'Thanks for visiting Thane Greenwoods today!',
          h: 5,
        },
        {
          from: 'customer',
          text: 'What are the monthly society maintenance charges per sq ft?',
          h: 1.5,
        },
      ],
    },
    {
      name: 'Ritika Chawla',
      phone: '+919820112208',
      email: 'ritika.chawla@nykaa.com',
      company: 'FSN E-Commerce',
      source: 'MagicBricks',
      budget_min: 25000000,
      budget_max: 31000000,
      location: 'Powai',
      config: ['3BHK'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: 'agent2',
      tags: ['ready-possession'],
      loanBank: 'ICICI',
      timelineDays: '30',
      dealStageIdx: 1,
      dealValue: 28500000,
      dealStatus: 'lost',
      lostReasonIdx: 1, // Bought with competitor
      lostNote:
        'Client purchased a resale unit in Hiranandani Gardens directly via family contact.',
      reEngageDays: 90,
      propIdx: 1,
      lastMsg:
        'Decided to go ahead with a resale flat in the same lane, thanks!',
      msgs: [
        {
          from: 'customer',
          text: 'Decided to go ahead with a resale flat in the same lane, thanks!',
          h: 80,
        },
      ],
    },
    // --- Rohan (agent3 - Pune / Villas / Plots) ---
    {
      name: 'Aditya Deshmukh',
      phone: '+919820112209',
      email: 'aditya.d@persistent.com',
      company: 'Persistent Systems',
      source: 'Meta Ads',
      budget_min: 15000000,
      budget_max: 19000000,
      location: 'Balewadi Pune',
      config: ['3BHK'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: 'agent3',
      tags: ['hot-buyer', 'loan-preapproved'],
      loanBank: 'HDFC',
      timelineDays: '12',
      dealStageIdx: 4, // WON
      dealValue: 16500000,
      dealStatus: 'won',
      wonValue: 16200000,
      closedHoursAgo: 48,
      propIdx: 4,
      lastMsg: 'Booking cheque handed over at Pune office.',
      msgs: [
        {
          from: 'customer',
          text: 'Booking cheque handed over at Pune office.',
          h: 48,
        },
      ],
    },
    {
      name: 'Gaurav Bansal',
      phone: '+919820112210',
      email: 'gaurav@bansallogistics.in',
      company: 'Bansal Cold Chain',
      source: 'JustDial',
      budget_min: 30000000,
      budget_max: 38000000,
      location: 'Lonavala',
      config: ['Villa'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: 'agent3',
      tags: ['hot-buyer'],
      loanBank: 'Self-Funded',
      timelineDays: '21',
      dealStageIdx: 3, // Negotiation
      dealValue: 34000000,
      dealStatus: 'open',
      propIdx: 5,
      lastMsg: 'Can we inspect villa #4 with my vaastu consultant on Saturday?',
      msgs: [
        {
          from: 'customer',
          text: 'Can we inspect villa #4 with my vaastu consultant on Saturday?',
          h: 9,
        },
        {
          from: 'agent',
          text: 'Yes, confirmed 11 AM Saturday with private cab pickup from Dadar.',
          h: 7,
        },
      ],
    },
    {
      name: 'Manisha Hegde',
      phone: '+919820112211',
      email: 'manisha@hegdecapital.in',
      company: 'Hegde Family Office',
      source: 'Website',
      budget_min: 8000000,
      budget_max: 11000000,
      location: 'Alibaug',
      config: ['Plot'],
      possession: 'ready_to_move_only',
      intent: 'invest',
      ownerKey: 'agent3',
      tags: ['investor'],
      loanBank: 'Self-Funded',
      timelineDays: '40',
      dealStageIdx: 2,
      dealValue: 8800000,
      dealStatus: 'open',
      propIdx: 7,
      lastMsg: 'Please WhatsApp the 7/12 extract and NA order copy.',
      msgs: [
        {
          from: 'customer',
          text: 'Please WhatsApp the 7/12 extract and NA order copy.',
          h: 4,
        },
      ],
    },
    // --- Devika (agent4 - ON LEAVE: tests manager reassigning stalled leads!) ---
    {
      name: 'Varun Khanna',
      phone: '+919820112212',
      email: 'varun.khanna@jpmorgan.com',
      company: 'J.P. Morgan India',
      source: '99acres',
      budget_min: 25000000,
      budget_max: 32000000,
      location: 'Powai',
      config: ['3BHK'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: 'agent4',
      tags: ['hot-buyer'],
      loanBank: 'ICICI',
      timelineDays: '18',
      dealStageIdx: 2,
      dealValue: 28500000,
      dealStatus: 'open',
      propIdx: 1,
      slaOverdueHours: 4.0,
      unread: 1,
      lastMsg: 'Hello Devika, waiting for Saturday visit confirmation?',
      msgs: [
        {
          from: 'customer',
          text: 'Hello Devika, waiting for Saturday visit confirmation?',
          h: 4,
        },
      ],
    },
    {
      name: 'Nandini Verma',
      phone: '+919820112213',
      email: 'nandini.verma@hindustanunilever.com',
      company: 'HUL Mumbai',
      source: 'MagicBricks',
      budget_min: 10000000,
      budget_max: 13000000,
      location: 'Thane West',
      config: ['2BHK'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: 'agent4',
      tags: ['ready-possession'],
      loanBank: 'SBI',
      timelineDays: '60',
      dealStageIdx: 1,
      dealValue: 11800000,
      dealStatus: 'lost',
      lostReasonIdx: 0, // Budget mismatch
      lostNote: 'Targeting under ₹1.05 Cr all-inclusive after registration.',
      reEngageDays: 45,
      propIdx: 3,
      lastMsg: 'Will wait for Q2 inventory under 1 Cr.',
      msgs: [
        {
          from: 'customer',
          text: 'Will wait for Q2 inventory under 1 Cr.',
          h: 150,
        },
      ],
    },
    // --- Meera (admin1 - Escalated VIP lead) ---
    {
      name: 'Zubin & Natasha Irani (UK NRI)',
      phone: '+447700900412',
      email: 'zubin.irani@canarywharf-law.co.uk',
      company: 'Irani Partners LLP',
      source: 'Referral',
      budget_min: 130000000,
      budget_max: 160000000,
      location: 'Bandra West',
      config: ['4BHK'],
      possession: 'nearing_possession_6_months',
      intent: 'buy',
      ownerKey: 'admin1',
      tags: ['nri-hni', 'hot-buyer'],
      loanBank: 'Self-Funded',
      timelineDays: '10',
      dealStageIdx: 3,
      dealValue: 145000000,
      dealStatus: 'open',
      propIdx: 2,
      lastMsg: 'Meera, our POA lawyer will call Siddharth tomorrow at 11 AM.',
      msgs: [
        {
          from: 'customer',
          text: 'Meera, our POA lawyer will call Siddharth tomorrow at 11 AM.',
          h: 3,
        },
        {
          from: 'agent',
          text: 'Noted Zubin, Siddharth has the draft MOU ready.',
          h: 2,
        },
      ],
    },
    // --- 2 Unassigned Pool Leads (ready for Claim / Manager Reassign testing) ---
    {
      name: 'Siddhant Malhotra',
      phone: '+919820112214',
      email: 'siddhant.m@kotak.com',
      company: 'Kotak Mahindra AMC',
      source: 'Meta Ads',
      budget_min: 22000000,
      budget_max: 30000000,
      location: 'Powai',
      config: ['3BHK'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: null, // UNASSIGNED POOL!
      tags: ['hot-buyer', 'ready-possession'],
      loanBank: 'HDFC',
      timelineDays: '15',
      dealStageIdx: 0,
      dealValue: 28500000,
      dealStatus: 'open',
      propIdx: 1,
      slaOverdueHours: 0.75,
      unread: 1,
      lastMsg:
        'Hi, saw your Meta ad for Saffron Lakeview Powai 3BHK. Is Possession immediate?',
      msgs: [
        {
          from: 'customer',
          text: 'Hi, saw your Meta ad for Saffron Lakeview Powai 3BHK. Is Possession immediate?',
          h: 0.75,
        },
      ],
    },
    {
      name: 'Rhea Sengupta',
      phone: '+919820112215',
      email: 'rhea.sengupta@deloitte.com',
      company: 'Deloitte India',
      source: '99acres',
      budget_min: 14500000,
      budget_max: 18500000,
      location: 'Balewadi, Pune',
      config: ['3BHK'],
      possession: 'ready_to_move_only',
      intent: 'buy',
      ownerKey: null, // UNASSIGNED POOL!
      tags: ['loan-preapproved'],
      loanBank: 'ICICI',
      timelineDays: '30',
      dealStageIdx: 0,
      dealValue: 16500000,
      dealStatus: 'open',
      propIdx: 4,
      slaOverdueHours: 0.5,
      unread: 1,
      lastMsg:
        'Looking for 3BHK near Balewadi High Street. Can someone call back?',
      msgs: [
        {
          from: 'customer',
          text: 'Looking for 3BHK near Balewadi High Street. Can someone call back?',
          h: 0.5,
        },
      ],
    },
  ];

  const createdContacts = [];
  const contactMap = new Map();

  for (const lf of leadFixtures) {
    // Trigger on_contact_created_lifecycle auto-creates initial conversation + open deal
    const { data: contact, error: cErr } = await supabase
      .from('contacts')
      .insert({
        account_id: accountId,
        user_id: ownerUserId,
        name: lf.name,
        phone: lf.phone,
        email: lf.email,
        company: lf.company,
      })
      .select('*')
      .single();
    if (cErr) throw cErr;

    await supabase.from('lead_details').insert({
      account_id: accountId,
      contact_id: contact.id,
      source: lf.source,
      budget_min: lf.budget_min,
      budget_max: lf.budget_max,
      location_preference: lf.location,
      property_type: 'apartment',
      intent: lf.intent,
      configuration_preference: lf.config,
      possession_preference: lf.possession,
    });

    // Attach tags & custom fields
    for (const tagName of lf.tags || []) {
      const tid = tagByName.get(tagName);
      if (tid) {
        await supabase
          .from('contact_tags')
          .insert({ contact_id: contact.id, tag_id: tid });
      }
    }
    if (customFields && customFields.length >= 2) {
      await supabase.from('contact_custom_values').insert([
        {
          contact_id: contact.id,
          custom_field_id: customFields[0].id,
          value: lf.loanBank,
        },
        {
          contact_id: contact.id,
          custom_field_id: customFields[1].id,
          value: lf.timelineDays,
        },
      ]);
    }
    await supabase.from('contact_notes').insert({
      account_id: accountId,
      contact_id: contact.id,
      user_id: lf.ownerKey ? userIds[lf.ownerKey] : userIds.admin1,
      note_text: `Qualified ${lf.config.join('/')} buyer via ${lf.source}. Prefers ${lf.location}.`,
    });

    // Enrich auto-created conversation
    const { data: conv } = await supabase
      .from('conversations')
      .select('id')
      .eq('account_id', accountId)
      .eq('contact_id', contact.id)
      .single();

    const assignedAgentUid = lf.ownerKey ? userIds[lf.ownerKey] : null;
    if (conv) {
      await supabase
        .from('conversations')
        .update({
          assigned_agent_id: assignedAgentUid,
          status: 'open',
          unread_count: lf.unread ?? 0,
          last_message_text: lf.lastMsg,
          last_message_at: isoHoursAgo(lf.slaOverdueHours ?? 4),
        })
        .eq('id', conv.id);

      for (const m of lf.msgs) {
        await supabase.from('messages').insert({
          conversation_id: conv.id,
          sender_type: m.from,
          sender_id: m.from === 'agent' ? assignedAgentUid : null,
          content_type: 'text',
          content_text: m.text,
          status: m.from === 'agent' ? 'read' : 'delivered',
          created_at: isoHoursAgo(m.h),
        });
      }

      if (lf.slaOverdueHours) {
        await supabase
          .from('conversations')
          .update({ first_unanswered_at: isoHoursAgo(lf.slaOverdueHours) })
          .eq('id', conv.id);
      }
    }

    // Enrich auto-created deal
    const dealPatch = {
      pipeline_id: pipeline.id,
      stage_id: stageIds[lf.dealStageIdx] || stageIds[0],
      conversation_id: conv?.id || null,
      title: `${lf.name.split(' ')[0]} — ${insertedProperties[lf.propIdx]?.project_name || 'Residential'}`,
      value: lf.dealValue,
      currency: 'INR',
      assigned_to: lf.ownerKey ? profileIds[lf.ownerKey] : null,
      status: lf.dealStatus,
      expected_close_date: dateOnlyFromNow(25),
      last_activity_at: isoHoursAgo(lf.closedHoursAgo ?? 6),
    };
    if (lf.dealStatus === 'won') {
      dealPatch.won_value = lf.wonValue;
      dealPatch.closed_at = isoHoursAgo(lf.closedHoursAgo || 48);
    } else if (lf.dealStatus === 'lost') {
      dealPatch.lost_reason_id =
        lostReasons[lf.lostReasonIdx ?? 0]?.id || lostReasons[0].id;
      dealPatch.lost_note = lf.lostNote;
      dealPatch.lost_from_stage_id = stageIds[1];
      dealPatch.closed_at = isoHoursAgo(80);
      dealPatch.re_engage_on = dateOnlyFromNow(lf.reEngageDays ?? 60);
    }

    await supabase
      .from('deals')
      .update(dealPatch)
      .eq('account_id', accountId)
      .eq('contact_id', contact.id);

    createdContacts.push({ ...contact, convId: conv?.id, fixture: lf });
    contactMap.set(lf.name, { ...contact, convId: conv?.id });
  }

  // Enrich assignment_history with realistic team handoff stories
  const drAnanya = contactMap.get('Dr. Ananya Rao');
  const zubin = contactMap.get('Zubin & Natasha Irani (UK NRI)');
  const varun = contactMap.get('Varun Khanna');
  if (drAnanya && zubin && varun) {
    await supabase.from('assignment_history').insert([
      {
        account_id: accountId,
        contact_id: drAnanya.id,
        from_agent_id: userIds.admin1,
        to_agent_id: userIds.agent1,
        actor_id: userIds.admin1,
        reason: 'manual_reassign',
        created_at: isoHoursAgo(20),
      },
      {
        account_id: accountId,
        contact_id: zubin.id,
        from_agent_id: userIds.agent1,
        to_agent_id: userIds.admin1,
        actor_id: userIds.owner,
        reason: 'manual_reassign',
        created_at: isoHoursAgo(10),
      },
      {
        account_id: accountId,
        contact_id: varun.id,
        from_agent_id: null,
        to_agent_id: userIds.agent4,
        actor_id: userIds.admin2,
        reason: 'auto_round_robin',
        created_at: isoHoursAgo(15),
      },
    ]);
  }

  // 9. Seed 8 Site Visits & 7 Agent Tasks
  console.log('\nStep 7: Seeding 8 site visits & 7 tasks...');
  const svDefs = [
    {
      contactName: 'Dr. Ananya Rao',
      propIdx: 0,
      at: isoDaysFromNow(0, 16), // Today 4 PM IST
      status: 'confirmed',
      pickup: true,
      pickupLoc: 'Breach Candy Hospital Main Gate',
      notes: 'Show 38th floor sample & club deck.',
    },
    {
      contactName: 'Sameer Kulkarni',
      propIdx: 3,
      at: isoDaysFromNow(0, 18), // Today 6 PM IST
      status: 'pending',
      pickup: false,
      pickupLoc: null,
      notes: 'Evening family visit with parents.',
    },
    {
      contactName: 'Gaurav Bansal',
      propIdx: 5,
      at: isoDaysFromNow(2, 11),
      status: 'confirmed',
      pickup: true,
      pickupLoc: 'Dadar TT Circle',
      notes: 'Innova cab arranged with vaastu compass.',
    },
    {
      contactName: 'Manisha Hegde',
      propIdx: 7,
      at: isoDaysFromNow(3, 10),
      status: 'rescheduled',
      pickup: true,
      pickupLoc: 'Mandwa Ro-Ro Jetty',
      notes: 'Rescheduled due to tide schedule.',
    },
    {
      contactName: 'Pratiksha Gokhale',
      propIdx: 1,
      at: isoDaysFromNow(-4, 15),
      status: 'completed',
      pickup: false,
      pickupLoc: null,
      notes: 'Loved lake view; proceeded to token booking.',
    },
    {
      contactName: 'Varun Khanna',
      propIdx: 1,
      at: isoDaysFromNow(1, 11),
      status: 'pending',
      pickup: true,
      pickupLoc: 'Powai Galleria Fountain',
      notes: 'Assigned to Devika (on leave) — needs manager reassignment!',
    },
    {
      contactName: 'Ritika Chawla',
      propIdx: 1,
      at: isoDaysFromNow(-6, 12),
      status: 'no_show',
      pickup: false,
      pickupLoc: null,
      notes: 'Did not turn up; bought direct resale later.',
    },
    {
      contactName: 'Nikhil Somani (Dubai NRI)',
      propIdx: 2,
      at: isoDaysFromNow(1, 17),
      status: 'confirmed',
      pickup: false,
      pickupLoc: 'Zoom Virtual Walkthrough',
      notes: 'Dubai time 3:30 PM / IST 5:00 PM live video.',
    },
  ];

  const createdVisits = [];
  for (const sv of svDefs) {
    const c = contactMap.get(sv.contactName);
    const p = insertedProperties[sv.propIdx];
    if (!c || !p) continue;
    const { data: visit } = await supabase
      .from('site_visits')
      .insert({
        account_id: accountId,
        contact_id: c.id,
        property_id: p.id,
        scheduled_at: sv.at,
        status: sv.status,
        notes: sv.notes,
        pickup_required: sv.pickup,
        pickup_location: sv.pickupLoc,
      })
      .select('id')
      .single();
    if (visit) createdVisits.push({ id: visit.id, contactId: c.id, sv });
  }

  await supabase.from('tasks').insert([
    {
      account_id: accountId,
      contact_id: drAnanya?.id || createdContacts[0].id,
      site_visit_id: createdVisits[0]?.id || null,
      title: 'Get builder floor-rise waiver approval for Dr. Ananya',
      due_at: isoDaysFromNow(0, 14),
      done: false,
      created_by: userIds.admin1,
      assigned_to: userIds.agent1,
    },
    {
      account_id: accountId,
      contact_id: contactMap.get('Sameer Kulkarni')?.id || null,
      site_visit_id: createdVisits[1]?.id || null,
      title: 'Send Thane Greenwoods maintenance circular on WhatsApp',
      due_at: isoHoursAgo(2), // Overdue task
      done: false,
      created_by: userIds.agent2,
      assigned_to: userIds.agent2,
    },
    {
      account_id: accountId,
      contact_id: varun?.id || null,
      site_visit_id: createdVisits[5]?.id || null,
      title: 'Reassign Varun Khanna Powai visit while Devika is on leave',
      due_at: isoDaysFromNow(0, 13),
      done: false,
      created_by: userIds.admin2,
      assigned_to: userIds.admin1,
    },
    {
      account_id: accountId,
      contact_id: contactMap.get('Gaurav Bansal')?.id || null,
      site_visit_id: createdVisits[2]?.id || null,
      title: 'Confirm Lonavala Innova driver & gate pass',
      due_at: isoDaysFromNow(1, 18),
      done: false,
      created_by: userIds.agent3,
      assigned_to: userIds.agent3,
    },
    {
      account_id: accountId,
      contact_id: contactMap.get('Pratiksha Gokhale')?.id || null,
      site_visit_id: createdVisits[4]?.id || null,
      title: 'Collect stamp duty e-SBTR challan receipt',
      due_at: isoHoursAgo(24),
      done: true,
      done_at: isoHoursAgo(12),
      created_by: userIds.agent2,
      assigned_to: userIds.agent2,
    },
  ]);

  // 10. Automations & Visual Flows
  console.log(
    '\nStep 8: Seeding automations, visual flows, broadcasts & social posts...'
  );
  const { data: auto1 } = await supabase
    .from('automations')
    .insert({
      account_id: accountId,
      user_id: ownerUserId,
      name: 'Round-Robin Inbound Lead Router',
      description:
        'Auto-assign new 99acres/Meta leads across available advisors.',
      trigger_type: 'new_contact_created',
      trigger_config: {},
      is_active: true,
      execution_count: 14,
      last_executed_at: isoHoursAgo(2),
    })
    .select('id')
    .single();
  if (auto1) {
    mustOk(
      await supabase.from('automation_steps').insert({
        automation_id: auto1.id,
        step_type: 'assign_conversation',
        step_config: { mode: 'round_robin' },
        position: 0,
      }),
      'automation_steps auto1'
    );
    mustOk(
      await supabase.from('automation_logs').insert([
        {
          account_id: accountId,
          automation_id: auto1.id,
          user_id: ownerUserId,
          contact_id: drAnanya?.id || null,
          trigger_event: 'new_contact_created',
          steps_executed: [
            { step: 'assign_conversation', mode: 'round_robin', status: 'ok' },
          ],
          status: 'success',
          error_message: null,
        },
        {
          account_id: accountId,
          automation_id: auto1.id,
          user_id: ownerUserId,
          contact_id: varun?.id || null,
          trigger_event: 'new_contact_created',
          steps_executed: [
            {
              step: 'assign_conversation',
              mode: 'round_robin',
              status: 'warning',
            },
          ],
          status: 'partial',
          error_message: 'Excluded unavailable agent (Devika on leave)',
        },
      ]),
      'automation_logs auto1'
    );
  }

  const { data: auto2 } = await supabase
    .from('automations')
    .insert({
      account_id: accountId,
      user_id: userIds.admin1,
      name: 'Site Visit Confirmation Follow-up',
      description: 'Send WhatsApp confirmation when a site visit is scheduled.',
      trigger_type: 'site_visit_scheduled',
      trigger_config: {},
      is_active: true,
      execution_count: 8,
      last_executed_at: isoHoursAgo(6),
    })
    .select('id')
    .single();
  if (auto2) {
    await supabase.from('automation_steps').insert({
      automation_id: auto2.id,
      step_type: 'send_template',
      step_config: { template_name: 'site_visit_confirmed' },
      position: 0,
    });
  }

  // Visual Qualifier Flow
  const { data: flow1 } = await supabase
    .from('flows')
    .insert({
      account_id: accountId,
      user_id: userIds.admin1,
      name: 'Luxury & Mid-Segment Buyer Qualifier',
      description:
        'Interactive 2-button WhatsApp bot to triage Site Visits vs Cost Sheet requests.',
      status: 'active',
      trigger_type: 'keyword',
      trigger_config: {
        keywords: ['brochure', 'price', 'visit', 'flat'],
        match_type: 'contains',
      },
      entry_node_id: 'start',
      fallback_policy: { max_reprompts: 2, on_exhausted: 'handoff' },
      execution_count: 11,
      last_executed_at: isoHoursAgo(3),
    })
    .select('id')
    .single();

  if (flow1) {
    await supabase.from('flow_nodes').insert([
      {
        flow_id: flow1.id,
        node_key: 'start',
        node_type: 'start',
        config: { next_node_key: 'welcome_buttons' },
        position_x: 100,
        position_y: 80,
      },
      {
        flow_id: flow1.id,
        node_key: 'welcome_buttons',
        node_type: 'send_buttons',
        config: {
          text: 'Welcome to Saffron Crest Estates! How can our advisory team help you?',
          footer_text: 'Tap below to choose',
          buttons: [
            {
              reply_id: 'book_visit',
              title: 'Book Site Visit',
              next_node_key: 'visit_handoff',
            },
            {
              reply_id: 'cost_sheet',
              title: 'Get Cost Sheet',
              next_node_key: 'pricing_handoff',
            },
          ],
        },
        position_x: 100,
        position_y: 220,
      },
      {
        flow_id: flow1.id,
        node_key: 'visit_handoff',
        node_type: 'handoff',
        config: { note: 'Requested site visit via qualifier bot' },
        position_x: 40,
        position_y: 380,
      },
      {
        flow_id: flow1.id,
        node_key: 'pricing_handoff',
        node_type: 'handoff',
        config: { note: 'Requested RERA cost sheet via qualifier bot' },
        position_x: 240,
        position_y: 380,
      },
    ]);

    if (drAnanya?.convId) {
      await supabase.from('flow_runs').insert({
        account_id: accountId,
        flow_id: flow1.id,
        user_id: ownerUserId,
        contact_id: drAnanya.id,
        conversation_id: drAnanya.convId,
        status: 'handed_off',
        current_node_key: 'visit_handoff',
        vars: { selection: 'book_visit' },
        reprompt_count: 0,
        started_at: isoHoursAgo(24),
        last_advanced_at: isoHoursAgo(23),
        ended_at: isoHoursAgo(23),
        end_reason: 'handed_off_to_agent',
      });
    }
  }

  // Broadcasts
  const { data: bc1 } = await supabase
    .from('broadcasts')
    .insert({
      account_id: accountId,
      user_id: userIds.admin1,
      name: 'Powai Lakeview Possession Launch',
      template_name: 'monsoon_launch_offer',
      template_language: 'en',
      audience_filter: { tags: ['ready-possession'] },
      status: 'sent',
      total_recipients: 4,
      sent_count: 4,
      delivered_count: 3,
      read_count: 2,
      replied_count: 1,
      failed_count: 1,
      created_at: isoHoursAgo(48),
      updated_at: isoHoursAgo(47),
    })
    .select('id')
    .single();

  if (bc1) {
    await supabase.from('broadcast_recipients').insert([
      {
        broadcast_id: bc1.id,
        contact_id: createdContacts[0].id,
        status: 'replied',
        sent_at: isoHoursAgo(48),
        delivered_at: isoHoursAgo(48),
        read_at: isoHoursAgo(47),
        replied_at: isoHoursAgo(46),
      },
      {
        broadcast_id: bc1.id,
        contact_id: createdContacts[4].id,
        status: 'read',
        sent_at: isoHoursAgo(48),
        delivered_at: isoHoursAgo(48),
        read_at: isoHoursAgo(45),
      },
      {
        broadcast_id: bc1.id,
        contact_id: createdContacts[5].id,
        status: 'delivered',
        sent_at: isoHoursAgo(48),
        delivered_at: isoHoursAgo(48),
      },
      {
        broadcast_id: bc1.id,
        contact_id: createdContacts[7].id,
        status: 'failed',
        sent_at: isoHoursAgo(48),
        error_message:
          '131026: Recipient number temporarily unreachable on WhatsApp',
      },
    ]);
  }

  await supabase.from('broadcasts').insert({
    account_id: accountId,
    user_id: ownerUserId,
    name: 'NRI Q4 Worli Seaface Showcase (Draft)',
    template_name: 'welcome_brokerage_lead',
    template_language: 'en',
    audience_filter: { tags: ['nri-hni'] },
    status: 'draft',
    total_recipients: 2,
    sent_count: 0,
  });

  // Social Media Accounts & Posts (including Agent Draft for Admin approval workflow!)
  const { data: igAcc } = await supabase
    .from('social_accounts')
    .insert({
      account_id: accountId,
      platform: 'instagram',
      display_name: '@saffroncrest.mumbai',
      platform_user_id: 'ig_saffron_178414001',
      access_token_enc: encryptSecret('IG_MOCK_PAGE_TOKEN'),
      token_expires_at: isoDaysFromNow(45),
      is_active: true,
    })
    .select('id')
    .single();

  const { data: fbAcc } = await supabase
    .from('social_accounts')
    .insert({
      account_id: accountId,
      platform: 'facebook',
      display_name: 'Saffron Crest Estates Pvt Ltd',
      platform_user_id: 'fb_saffron_104400921',
      access_token_enc: encryptSecret('FB_MOCK_PAGE_TOKEN'),
      token_expires_at: isoDaysFromNow(45),
      is_active: true,
    })
    .select('id')
    .single();

  const heroImageUrl = insertedProperties[0]?.images?.[0]?.url || null;
  if (igAcc && fbAcc) {
    mustOk(
      await supabase.from('social_posts').insert([
        {
          account_id: accountId,
          social_account_id: igAcc.id,
          caption:
            'Sea-facing living at Worli Sea Face ✨ 4BHK Residences starting ₹8.90 Cr. Book a private sunset viewing.',
          media_url: heroImageUrl,
          status: 'published',
          scheduled_at: null,
          platform_post_id: '179990001234',
          failure_reason: null,
          retry_count: 0,
          last_attempt_at: isoHoursAgo(36),
          created_by: userIds.admin1,
        },
        {
          account_id: accountId,
          social_account_id: fbAcc.id,
          caption:
            'Powai Lakeview Ready-to-Move 3BHK — Zero Wait, OC Received! Contact Aarti Joshi for an express tour.',
          media_url: insertedProperties[1]?.images?.[0]?.url || heroImageUrl,
          status: 'scheduled',
          scheduled_at: isoDaysFromNow(2, 10),
          platform_post_id: null,
          failure_reason: null,
          retry_count: 0,
          last_attempt_at: null,
          created_by: userIds.admin2,
        },
        {
          account_id: accountId,
          social_account_id: igAcc.id,
          caption:
            '[Agent Draft for Approval] Exclusive Lonavala Private Pool Villa weekend preview this Sunday!',
          media_url: insertedProperties[5]?.images?.[0]?.url || heroImageUrl,
          status: 'draft',
          scheduled_at: null,
          platform_post_id: null,
          failure_reason: null,
          retry_count: 0,
          last_attempt_at: null,
          created_by: userIds.agent1, // Created by Agent Kabir -> awaits Admin Meera approval/publish
        },
        {
          account_id: accountId,
          social_account_id: fbAcc.id,
          caption: 'Pali Hill Crown Bandra West — Preview Weekend Post',
          media_url: heroImageUrl,
          status: 'failed',
          scheduled_at: null,
          platform_post_id: null,
          failure_reason:
            'OAuth token refresh retry queued (Graph API #190 mock)',
          retry_count: 1,
          last_attempt_at: isoHoursAgo(5),
          created_by: userIds.admin1,
        },
      ]),
      'social_posts'
    );
  }

  // 11. AI Config, Knowledge Base, Usage Log
  console.log(
    '\nStep 9: Seeding AI config, KB docs, API keys, webhooks & audit trail...'
  );
  await supabase.from('ai_configs').insert({
    account_id: accountId,
    created_by: ownerUserId,
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    system_prompt:
      'You are the property advisory assistant for Saffron Crest Estates (Mumbai & Pune). Quote prices strictly in INR Lakhs/Crores, highlight MahaRERA IDs, never invent discounts, and hand off high-value Worli/Bandra buyers to Kabir or Meera.',
    is_active: true,
    auto_reply_enabled: true,
    auto_reply_max_per_conversation: 4,
    handoff_agent_id: userIds.agent1,
  });

  await supabase.from('ai_knowledge_documents').insert([
    {
      account_id: accountId,
      created_by: userIds.admin1,
      title: 'Maharashtra Stamp Duty & GST Guide 2026',
      content:
        'Mumbai residential stamp duty is 6% for male buyers and 5% for female sole buyers. Ready-to-move projects with OC (like Saffron Lakeview Powai & Thane Greenwoods) attract 0% GST. Under-construction residential units attract 5% GST without ITC.',
    },
    {
      account_id: accountId,
      created_by: userIds.admin2,
      title: 'Crest Marina Worli — Floor Rise & Payment Plan',
      content:
        'Crest Marina Worli offers 20:30:30:20 construction-linked plan. Base carpet area 2,650 sq ft starts at ₹8.90 Cr plus floor-rise ₹250/sqft above 10th floor and 2 covered podium car parks.',
    },
  ]);

  await supabase.from('ai_usage_log').insert([
    {
      account_id: accountId,
      conversation_id: drAnanya?.convId || null,
      mode: 'draft',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      prompt_tokens: 420,
      completion_tokens: 135,
      total_tokens: 555,
    },
    {
      account_id: accountId,
      conversation_id: drAnanya?.convId || null,
      mode: 'auto_reply',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      prompt_tokens: 610,
      completion_tokens: 180,
      total_tokens: 790,
    },
    {
      account_id: accountId,
      mode: 'playground',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      prompt_tokens: 340,
      completion_tokens: 210,
      total_tokens: 550,
    },
  ]);

  // Public API Key + Outbound Webhook + Pending Invitation + Audit Logs
  const sampleApiKey = `wacrm_live_${crypto.randomBytes(24).toString('base64url')}`;
  await supabase.from('api_keys').insert({
    account_id: accountId,
    created_by: ownerUserId,
    name: 'Saffron Website & ERP Sync Key',
    key_prefix: sampleApiKey.slice(0, 19),
    key_hash: sha256Hex(sampleApiKey),
    scopes: [
      'contacts:read',
      'contacts:write',
      'properties:read',
      'site_visits:read',
    ],
  });

  await supabase.from('webhook_endpoints').insert({
    account_id: accountId,
    created_by: userIds.admin2,
    url: 'https://example.com/webhooks/saffron-erp',
    secret: 'whsec_saffron_test_secret_2026',
    events: ['contact.created', 'deal.won', 'site_visit.scheduled'],
    is_active: false, // Inactive placeholder so live runs never hit external hosts unexpectedly
    failure_count: 0,
  });

  const sampleInviteToken = `inv_${crypto.randomBytes(16).toString('hex')}`;
  await supabase.from('account_invitations').insert({
    account_id: accountId,
    token_hash: sha256Hex(sampleInviteToken),
    role: 'agent',
    created_by_user_id: userIds.admin1,
    label: 'Pune Field Advisor Onboarding',
    expires_at: isoDaysFromNow(7),
  });

  await supabase.from('audit_logs').insert([
    {
      account_id: accountId,
      actor_user_id: ownerUserId,
      actor_email: 'owner@saffroncrest.in',
      action: 'member.invited',
      entity_type: 'account_invitation',
      metadata: { role: 'agent', label: 'Pune Field Advisor Onboarding' },
      created_at: isoHoursAgo(12),
    },
    {
      account_id: accountId,
      actor_user_id: userIds.admin1,
      actor_email: 'admin1@saffroncrest.in',
      action: 'routing_rule.updated',
      entity_type: 'lead_routing_rules',
      metadata: { priority: 1, threshold: '3.5Cr' },
      created_at: isoHoursAgo(8),
    },
    {
      account_id: accountId,
      actor_user_id: userIds.admin2,
      actor_email: 'admin2@saffroncrest.in',
      action: 'property.created',
      entity_type: 'property',
      metadata: { title: 'Crest Marina Residences — 4BHK Seaface' },
      created_at: isoHoursAgo(6),
    },
  ]);

  console.log('\n====================================================');
  console.log(`SEEDING COMPLETE: ${ORG_NAME}`);
  console.log(`Account ID: ${accountId}`);
  console.log('Plan: Growth (INR, 10 Seats, Active)');
  console.log(
    '\nTeam Logins (Password configured via SEED_TEST_PASSWORD or Test@1234):'
  );
  for (const m of TEAM_MEMBERS) {
    console.log(
      `  - ${m.role.padEnd(6)} | ${m.email.padEnd(26)} | ${m.name} (${m.available ? 'Available' : 'Unavailable/Leave'})`
    );
  }
  console.log(
    `  - super  | ${OPS_TESTER_EMAIL.padEnd(26)} | Platform Ops Tester`
  );
  console.log('\nPortal Webhook Secrets:');
  console.log(`  - 99acres Secret:     ${portalSecret99}`);
  console.log(`  - MagicBricks Secret: ${portalSecretMb}`);
  console.log('\nPending Invite Link Path:');
  console.log(`  - /join/${sampleInviteToken}`);
  console.log('\nPublic API v1 Test Key (save now, shown once):');
  console.log(`  - ${sampleApiKey}`);
  console.log('====================================================\n');
}

main().catch((err) => {
  console.error('\nFatal error seeding Saffron Crest Estates:', err);
  process.exit(1);
});
