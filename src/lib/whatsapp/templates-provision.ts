import type { SupabaseClient } from '@supabase/supabase-js';
import {
  META_API_BASE,
  MetaApiError,
  readMetaError,
  submitMessageTemplate,
} from '@/lib/whatsapp/meta-api';
import {
  explainMetaError,
  metaErrorPayload,
} from '@/lib/whatsapp/meta-error-explain';
import { buildMetaTemplatePayload } from '@/lib/whatsapp/template-components';
import { normalizeStatus } from '@/lib/whatsapp/template-status-normalize';
import {
  validateTemplatePayload,
  type TemplatePayload,
} from '@/lib/whatsapp/template-validators';
import type { TemplateButton, TemplateSampleValues } from '@/types';

/**
 * Curated starter templates provisioned for newly onboarded accounts
 * (and installable on demand from Settings -> Templates).
 *
 * Every entry must pass `validateTemplatePayload` (snake_case name,
 * contiguous {{1}}..{{N}} variables, non-empty sample values).
 */
export const STARTER_TEMPLATES: TemplatePayload[] = [
  {
    name: 'lead_welcome_followup',
    category: 'Utility',
    language: 'en_US',
    body_text:
      'Hi {{1}}, thank you for your interest in {{2}}. When would be a good time for a quick call or site visit?',
    footer_text: 'Reply STOP to opt out',
    sample_values: {
      body: ['Rahul', 'Skyline Residency'],
    },
  },
  {
    name: 'site_visit_reminder',
    category: 'Utility',
    language: 'en_US',
    body_text:
      'Hi {{1}}, this is a reminder for your site visit to {{2}} scheduled for {{3}}. Tap a button below or reply CONFIRM / RESCHEDULE.',
    buttons: [
      { type: 'QUICK_REPLY', text: 'Confirm Visit' },
      { type: 'QUICK_REPLY', text: 'Reschedule' },
    ],
    sample_values: {
      body: ['Rahul', 'Skyline Residency', 'Tomorrow at 11:00 AM'],
    },
  },
  {
    name: 'property_brochure_followup',
    category: 'Utility',
    language: 'en_US',
    body_text:
      'Hi {{1}}, sharing the requested details for {{2}} ({{3}}). Let us know if you would like floor plans or pricing options.',
    sample_values: {
      body: ['Rahul', 'Skyline Residency', '3 BHK, Sector 62'],
    },
  },
  {
    name: 'new_project_launch',
    category: 'Marketing',
    language: 'en_US',
    body_text:
      'Hi {{1}}, {{2}} in {{3}} is now open for priority bookings starting at {{4}}. Reply YES to schedule a site visit.',
    footer_text: 'Reply STOP to opt out',
    sample_values: {
      body: ['Rahul', 'Skyline Residency', 'Noida Sector 62', 'Rs. 85 Lakhs'],
    },
  },
  {
    name: 're_engage_checkin',
    category: 'Marketing',
    language: 'en_US',
    body_text:
      'Hi {{1}}, checking in on your property search in {{2}}. We have new units available at {{3}}. Reply YES if you would like updated pricing.',
    footer_text: 'Reply STOP to opt out',
    sample_values: {
      body: ['Rahul', 'Noida Sector 62', 'Skyline Residency'],
    },
  },
  {
    name: 'price_drop_alert',
    category: 'Marketing',
    language: 'en_US',
    body_text:
      'Hi {{1}}, price update on {{2}} ({{3}}): now starting at {{4}}. Reply YES to request the updated cost sheet or book a visit.',
    footer_text: 'Reply STOP to opt out',
    sample_values: {
      body: ['Rahul', 'Skyline Residency', '3 BHK, Sector 62', 'Rs. 92 Lakhs'],
    },
  },
  {
    name: 'post_visit_thankyou',
    category: 'Utility',
    language: 'en_US',
    body_text:
      'Thank you for visiting {{2}}, {{1}}! Sharing our team contact for any floor plan or payment schedule questions on {{3}}.',
    sample_values: {
      body: ['Rahul', 'Skyline Residency', 'Tower B 3BHK'],
    },
  },
  {
    name: 'site_visit_confirmed',
    category: 'Utility',
    language: 'en_US',
    body_text:
      'Hi {{1}}, your site visit to {{2}} is confirmed for {{3}}. Location pin: {{4}}. Please tap below if you need to make changes.',
    buttons: [
      { type: 'QUICK_REPLY', text: 'Confirm' },
      { type: 'QUICK_REPLY', text: 'Reschedule' },
    ],
    sample_values: {
      body: [
        'Rahul',
        'Skyline Residency',
        'Saturday at 11:00 AM',
        'https://maps.google.com/?q=Sector+62+Noida',
      ],
    },
  },
  {
    name: 'booking_token_confirmation',
    category: 'Utility',
    language: 'en_US',
    body_text:
      'Hi {{1}}, thank you! We have received your booking token of {{2}} for {{3}} at {{4}}. Our team will share the allotment receipt shortly.',
    sample_values: {
      body: ['Rahul', 'Rs. 1,00,000', 'Tower B Unit 1204', 'Skyline Residency'],
    },
  },
];

/**
 * Hindi (`language: 'hi'`) companion starter templates submitted alongside
 * English starters when an account prefers Hindi/Hinglish (`hi` or `hi-en`),
 * or when explicitly requested via `includeHindi: true`.
 */
export const HINDI_STARTER_TEMPLATES: TemplatePayload[] = [
  {
    name: 'lead_welcome_followup',
    category: 'Utility',
    language: 'hi',
    body_text:
      'नमस्ते {{1}}, {{2}} में आपकी रुचि के लिए धन्यवाद। क्या हम कॉल या साइट विज़िट के लिए एक समय तय कर सकते हैं?',
    footer_text: 'ऑप्ट-आउट के लिए STOP लिखें',
    sample_values: {
      body: ['राहुल', 'स्काईलाइन रेजीडेंसी'],
    },
  },
  {
    name: 'site_visit_reminder',
    category: 'Utility',
    language: 'hi',
    body_text:
      'नमस्ते {{1}}, {{2}} के लिए आपकी साइट विज़िट {{3}} पर निर्धारित है। कृपया नीचे दिए गए बटन से पुष्टि करें या नया समय चुनें।',
    buttons: [
      { type: 'QUICK_REPLY', text: 'Confirm Visit' },
      { type: 'QUICK_REPLY', text: 'Reschedule' },
    ],
    sample_values: {
      body: ['राहुल', 'स्काईलाइन रेजीडेंसी', 'कल सुबह 11:00 बजे'],
    },
  },
  {
    name: 'post_visit_thankyou',
    category: 'Utility',
    language: 'hi',
    body_text:
      '{{2}} विज़िट करने के लिए धन्यवाद, {{1}}! {{3}} के फ़्लोर प्लान या पेमेंट प्लान की जानकारी के लिए हमें रिप्लाई करें।',
    sample_values: {
      body: ['राहुल', 'स्काईलाइन रेजीडेंसी', 'टावर B 3BHK'],
    },
  },
  {
    name: 'property_brochure_followup',
    category: 'Utility',
    language: 'hi',
    body_text:
      'नमस्ते {{1}}, {{2}} ({{3}}) की माँगी गई जानकारी साझा कर रहे हैं। यदि आप फ़्लोर प्लान या कीमत देखना चाहते हैं तो कृपया बताएं।',
    sample_values: {
      body: ['राहुल', 'स्काईलाइन रेजीडेंसी', '3 BHK, सेक्टर 62'],
    },
  },
  {
    name: 'new_project_launch',
    category: 'Marketing',
    language: 'hi',
    body_text:
      'नमस्ते {{1}}, {{3}} में {{2}} की प्रायोरिटी बुकिंग अब {{4}} से शुरू हो चुकी है। साइट विज़िट बुक करने के लिए YES लिखें।',
    footer_text: 'ऑप्ट-आउट के लिए STOP लिखें',
    sample_values: {
      body: ['राहुल', 'स्काईलाइन रेजीडेंसी', 'नोएडा सेक्टर 62', '₹85 लाख'],
    },
  },
  {
    name: 're_engage_checkin',
    category: 'Marketing',
    language: 'hi',
    body_text:
      'नमस्ते {{1}}, {{2}} में आपकी प्रॉपर्टी खोज के बारे में जानकारी ले रहे थे। {{3}} में नए यूनिट उपलब्ध हैं। अपडेटेड कीमत के लिए YES लिखें।',
    footer_text: 'ऑप्ट-आउट के लिए STOP लिखें',
    sample_values: {
      body: ['राहुल', 'नोएडा सेक्टर 62', 'स्काईलाइन रेजीडेंसी'],
    },
  },
  {
    name: 'price_drop_alert',
    category: 'Marketing',
    language: 'hi',
    body_text:
      'नमस्ते {{1}}, {{2}} ({{3}}) के लिए नया प्राइस अपडेट: अब {{4}} से शुरू। कॉस्ट शीट या साइट विज़िट के लिए YES लिखें।',
    footer_text: 'ऑप्ट-आउट के लिए STOP लिखें',
    sample_values: {
      body: ['राहुल', 'स्काईलाइन रेजीडेंसी', '3 BHK, सेक्टर 62', '₹92 लाख'],
    },
  },
  {
    name: 'site_visit_confirmed',
    category: 'Utility',
    language: 'hi',
    body_text:
      'नमस्ते {{1}}, {{2}} की आपकी साइट विज़िट {{3}} के लिए कन्फ़र्म है। लोकेशन पिन: {{4}}। बदलाव के लिए नीचे बटन दबाएं।',
    buttons: [
      { type: 'QUICK_REPLY', text: 'Confirm' },
      { type: 'QUICK_REPLY', text: 'Reschedule' },
    ],
    sample_values: {
      body: [
        'राहुल',
        'स्काईलाइन रेजीडेंसी',
        'शनिवार सुबह 11:00 बजे',
        'https://maps.google.com/?q=Sector+62+Noida',
      ],
    },
  },
  {
    name: 'booking_token_confirmation',
    category: 'Utility',
    language: 'hi',
    body_text:
      'नमस्ते {{1}}, धन्यवाद! {{4}} में {{3}} के लिए आपका {{2}} का बुकिंग टोकन प्राप्त हो गया है। हमारी टीम जल्द ही रसीद साझा करेगी।',
    sample_values: {
      body: ['राहुल', '₹1,00,000', 'टावर B यूनिट 1204', 'स्काईलाइन रेजीडेंसी'],
    },
  },
];

interface MetaButton {
  type: string;
  text: string;
  url?: string;
  phone_number?: string;
  example?: string[] | string;
}

interface MetaTemplateComponent {
  type: string;
  text?: string;
  format?: string;
  buttons?: MetaButton[];
  example?: {
    header_text?: string[];
    header_handle?: string[];
    body_text?: string[][];
  };
}

interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  status: string;
  category: string;
  components?: MetaTemplateComponent[];
  quality_score?: { score?: string } | string;
}

function normalizeCategory(
  meta: string
): 'Marketing' | 'Utility' | 'Authentication' {
  const upper = meta.toUpperCase();
  if (upper === 'UTILITY') return 'Utility';
  if (upper === 'AUTHENTICATION') return 'Authentication';
  return 'Marketing';
}

function normalizeQualityScore(
  raw: MetaTemplate['quality_score']
): 'GREEN' | 'YELLOW' | 'RED' | null {
  const score =
    typeof raw === 'string' ? raw : raw?.score ? String(raw.score) : null;
  if (!score) return null;
  const upper = score.toUpperCase();
  return upper === 'GREEN' || upper === 'YELLOW' || upper === 'RED'
    ? (upper as 'GREEN' | 'YELLOW' | 'RED')
    : null;
}

function parseButtons(metaButtons: MetaButton[] | undefined): TemplateButton[] {
  if (!metaButtons?.length) return [];
  const out: TemplateButton[] = [];
  for (const b of metaButtons) {
    switch (b.type?.toUpperCase()) {
      case 'QUICK_REPLY':
        out.push({ type: 'QUICK_REPLY', text: b.text });
        break;
      case 'URL':
        out.push({
          type: 'URL',
          text: b.text,
          url: b.url ?? '',
          example: Array.isArray(b.example) ? b.example[0] : b.example,
        });
        break;
      case 'PHONE_NUMBER':
        out.push({
          type: 'PHONE_NUMBER',
          text: b.text,
          phone_number: b.phone_number ?? '',
        });
        break;
      case 'COPY_CODE':
        out.push({
          type: 'COPY_CODE',
          text: b.text,
          example: Array.isArray(b.example)
            ? (b.example[0] ?? '')
            : (b.example ?? ''),
        });
        break;
    }
  }
  return out;
}

function extractSampleValues(
  body: MetaTemplateComponent | undefined,
  header: MetaTemplateComponent | undefined
): TemplateSampleValues | null {
  const bodySample = body?.example?.body_text?.[0];
  const headerSample = header?.example?.header_text;
  if (!bodySample?.length && !headerSample?.length) return null;
  const sv: TemplateSampleValues = {};
  if (bodySample?.length) sv.body = bodySample;
  if (headerSample?.length) sv.header = headerSample;
  return sv;
}

export class MetaTemplateSyncError extends Error {
  readonly status: number;
  readonly meta?: ReturnType<typeof metaErrorPayload>;
  constructor(
    message: string,
    status = 502,
    meta?: ReturnType<typeof metaErrorPayload>
  ) {
    super(message);
    this.name = 'MetaTemplateSyncError';
    this.status = status;
    this.meta = meta;
  }
}

export interface SyncTemplatesResult {
  success: boolean;
  total: number;
  inserted: number;
  updated: number;
  deleted: number;
  errors: { name: string; language: string; message: string }[];
  truncated: boolean;
  syncedTemplates: Array<{ name: string; language: string; status: string }>;
}

/**
 * Pull all message templates from Meta for a WABA and upsert them into
 * `message_templates` scoped by `(account_id, name, language)`.
 */
export async function syncMetaTemplatesToAccount(args: {
  supabase: SupabaseClient;
  accountId: string;
  userId: string;
  wabaId: string;
  accessToken: string;
}): Promise<SyncTemplatesResult> {
  const { supabase, accountId, userId, wabaId, accessToken } = args;

  const metaTemplates: MetaTemplate[] = [];
  let nextUrl: string | null =
    `${META_API_BASE}/${wabaId}/message_templates?limit=100&fields=id,name,language,status,category,components,quality_score`;
  const PAGE_CAP = 20;
  let pageCount = 0;

  while (nextUrl && pageCount < PAGE_CAP) {
    pageCount++;
    const metaRes: Response = await fetch(nextUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!metaRes.ok) {
      const metaErr = await readMetaError(
        metaRes,
        `Meta API error: ${metaRes.status}`
      );
      const explained = explainMetaError(metaErr, 'sync_templates', { wabaId });
      throw new MetaTemplateSyncError(
        explained.summary,
        explained.httpStatus,
        metaErrorPayload(explained)
      );
    }

    const metaBody: {
      data?: MetaTemplate[];
      paging?: { next?: string };
    } = await metaRes.json();
    if (metaBody.data) metaTemplates.push(...metaBody.data);
    nextUrl = metaBody.paging?.next ?? null;
  }

  let inserted = 0;
  let updated = 0;
  const errors: { name: string; language: string; message: string }[] = [];
  const syncedTemplates: Array<{
    name: string;
    language: string;
    status: string;
  }> = [];

  for (const t of metaTemplates) {
    const body = (t.components ?? []).find((c) => c.type === 'BODY');
    const header = (t.components ?? []).find((c) => c.type === 'HEADER');
    const footer = (t.components ?? []).find((c) => c.type === 'FOOTER');
    const buttons = (t.components ?? []).find((c) => c.type === 'BUTTONS');

    const parsedButtons = parseButtons(buttons?.buttons);
    const sampleValues = extractSampleValues(body, header);

    const headerFormat = header?.format?.toUpperCase();
    const headerType =
      headerFormat === 'TEXT' ||
      headerFormat === 'IMAGE' ||
      headerFormat === 'VIDEO' ||
      headerFormat === 'DOCUMENT'
        ? headerFormat.toLowerCase()
        : null;

    const normalizedStatus = normalizeStatus(t.status);
    syncedTemplates.push({
      name: t.name,
      language: t.language,
      status: normalizedStatus,
    });

    const row = {
      account_id: accountId,
      user_id: userId,
      name: t.name,
      category: normalizeCategory(t.category),
      language: t.language,
      header_type: headerType,
      header_content: header?.text ?? null,
      header_handle: header?.example?.header_handle?.[0] ?? null,
      body_text: body?.text ?? '',
      footer_text: footer?.text ?? null,
      buttons: parsedButtons.length ? parsedButtons : null,
      sample_values: sampleValues,
      status: normalizedStatus,
      meta_template_id: t.id,
      quality_score: normalizeQualityScore(t.quality_score),
      updated_at: new Date().toISOString(),
    };

    const { data: existing, error: lookupErr } = await supabase
      .from('message_templates')
      .select('id')
      .eq('account_id', accountId)
      .eq('name', t.name)
      .eq('language', t.language)
      .maybeSingle();

    if (lookupErr) {
      errors.push({
        name: t.name,
        language: t.language,
        message: lookupErr.message,
      });
      continue;
    }

    if (existing?.id) {
      const { error: updErr } = await supabase
        .from('message_templates')
        .update(row)
        .eq('id', existing.id);
      if (updErr) {
        errors.push({
          name: t.name,
          language: t.language,
          message: updErr.message,
        });
      } else {
        updated++;
      }
    } else {
      const { error: insErr } = await supabase
        .from('message_templates')
        .insert(row);
      if (insErr) {
        errors.push({
          name: t.name,
          language: t.language,
          message: insErr.message,
        });
      } else {
        inserted++;
      }
    }
  }

  const truncated = pageCount >= PAGE_CAP && nextUrl !== null;
  let deleted = 0;

  // Prune Meta-backed rows (meta_template_id != null) that no longer exist on
  // Meta — e.g. deleted in Meta WhatsApp Manager or left over from a
  // previously connected WABA. Locally-created drafts (meta_template_id IS
  // NULL) are preserved, and pruning is skipped if the Meta listing was
  // truncated so we never drop templates beyond the page cap.
  if (!truncated && errors.length === 0) {
    const syncedKeys = new Set(
      syncedTemplates.map((t) => `${t.name}::${t.language}`)
    );
    const { data: localRows, error: listErr } = await supabase
      .from('message_templates')
      .select('id, name, language, meta_template_id')
      .eq('account_id', accountId);

    if (!listErr && Array.isArray(localRows)) {
      const staleIds = (
        localRows as Array<{
          id: string;
          name: string;
          language: string;
          meta_template_id: string | null;
        }>
      )
        .filter(
          (r) =>
            r.meta_template_id != null &&
            !syncedKeys.has(`${r.name}::${r.language}`)
        )
        .map((r) => r.id);

      if (staleIds.length > 0) {
        for (let i = 0; i < staleIds.length; i += 100) {
          const chunk = staleIds.slice(i, i + 100);
          const { error: delErr } = await supabase
            .from('message_templates')
            .delete()
            .eq('account_id', accountId)
            .in('id', chunk);
          if (delErr) break;
          deleted += chunk.length;
        }
      }
    }
  }

  return {
    success: errors.length === 0,
    total: metaTemplates.length,
    inserted,
    updated,
    deleted,
    errors,
    truncated,
    syncedTemplates,
  };
}

export interface SeedStarterTemplatesResult {
  submitted: number;
  skipped: number;
  failed: { name: string; language: string; message: string }[];
}

/**
 * Idempotently submit any missing templates from `STARTER_TEMPLATES` to Meta
 * and persist them into `message_templates` for the account.
 */
export async function seedStarterTemplatesForAccount(args: {
  supabase: SupabaseClient;
  accountId: string;
  userId: string;
  wabaId: string;
  accessToken: string;
  dryRun?: boolean;
  includeHindi?: boolean;
}): Promise<SeedStarterTemplatesResult> {
  const {
    supabase,
    accountId,
    userId,
    wabaId,
    accessToken,
    dryRun,
    includeHindi,
  } = args;

  let shouldIncludeHindi = Boolean(includeHindi);
  if (includeHindi === undefined) {
    try {
      const { data: acc } = await supabase
        .from('accounts')
        .select('preferred_language')
        .eq('id', accountId)
        .maybeSingle();
      const lang = (acc as { preferred_language?: string | null } | null)
        ?.preferred_language;
      shouldIncludeHindi = lang === 'hi' || lang === 'hi-en';
    } catch {
      shouldIncludeHindi = false;
    }
  }

  const catalog = shouldIncludeHindi
    ? [...STARTER_TEMPLATES, ...HINDI_STARTER_TEMPLATES]
    : STARTER_TEMPLATES;

  const { data: existingRows, error: existingErr } = await supabase
    .from('message_templates')
    .select('name, language')
    .eq('account_id', accountId);

  if (existingErr) {
    throw new Error(
      `Failed to read existing templates: ${existingErr.message}`
    );
  }

  const existingKeys = new Set(
    (existingRows ?? []).map(
      (r: { name: string; language: string }) => `${r.name}::${r.language}`
    )
  );

  let submitted = 0;
  let skipped = 0;
  const failed: { name: string; language: string; message: string }[] = [];

  for (const tpl of catalog) {
    const key = `${tpl.name}::${tpl.language}`;
    if (existingKeys.has(key)) {
      skipped++;
      continue;
    }

    try {
      validateTemplatePayload(tpl);
      let metaTemplateId: string;
      let metaStatus: string;

      if (dryRun) {
        metaTemplateId = `dry-run-${crypto.randomUUID()}`;
        metaStatus = 'PENDING';
      } else {
        const metaPayload = buildMetaTemplatePayload(tpl);
        const meta = await submitMessageTemplate({
          wabaId,
          accessToken,
          payload: metaPayload,
        });
        metaTemplateId = meta.id;
        metaStatus = meta.status;
      }

      const row = {
        account_id: accountId,
        user_id: userId,
        name: tpl.name,
        category: tpl.category,
        language: tpl.language,
        header_type: tpl.header_type ?? null,
        header_content: tpl.header_content ?? null,
        header_media_url: tpl.header_media_url ?? null,
        header_handle: tpl.header_handle ?? null,
        body_text: tpl.body_text,
        footer_text: tpl.footer_text ?? null,
        buttons: tpl.buttons ?? null,
        sample_values: tpl.sample_values ?? null,
        status: normalizeStatus(metaStatus),
        meta_template_id: metaTemplateId,
        submission_error: null,
        rejection_reason: null,
        last_submitted_at: new Date().toISOString(),
      };

      const { error: insErr } = await supabase
        .from('message_templates')
        .insert(row);
      if (insErr) {
        failed.push({
          name: tpl.name,
          language: tpl.language,
          message: insErr.message,
        });
      } else {
        submitted++;
        existingKeys.add(key);
      }
    } catch (err) {
      const msg =
        err instanceof MetaApiError && err.details
          ? `${err.message} (${err.details})`
          : err instanceof Error
            ? err.message
            : 'Failed to submit';
      // If Meta reports the template already exists, treat it as skipped
      // so repeated runs remain idempotent.
      if (/already exists/i.test(msg)) {
        skipped++;
      } else {
        failed.push({
          name: tpl.name,
          language: tpl.language,
          message: msg,
        });
      }
    }
  }

  return { submitted, skipped, failed };
}

function isBuiltInMetaSampleTemplate(name: string): boolean {
  return name === 'hello_world' || name.startsWith('sample_');
}

export interface ProvisionTemplatesResult {
  sync: SyncTemplatesResult;
  starters: SeedStarterTemplatesResult | null;
}

/**
 * Post-connection template onboarding:
 * 1. Always sync existing Meta templates into the CRM so users with an
 *    established WABA see their approved templates immediately.
 * 2. If the WABA has no custom templates yet (brand-new WABA or only Meta's
 *    built-in `hello_world` / `sample_*` templates), automatically submit
 *    the curated starter templates for Meta review.
 */
export async function provisionTemplatesAfterConnect(args: {
  supabase: SupabaseClient;
  accountId: string;
  userId: string;
  wabaId: string;
  accessToken: string;
  dryRun?: boolean;
}): Promise<ProvisionTemplatesResult> {
  const sync = await syncMetaTemplatesToAccount(args);

  const hasCustomTemplates = sync.syncedTemplates.some(
    (t) => !isBuiltInMetaSampleTemplate(t.name)
  );

  if (hasCustomTemplates) {
    return { sync, starters: null };
  }

  const starters = await seedStarterTemplatesForAccount(args);
  return { sync, starters };
}
