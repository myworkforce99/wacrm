import { loadAiConfig } from '@/lib/ai/config';
import { logAiUsage } from '@/lib/ai/usage';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { generateOpenAi } from '@/lib/ai/providers/openai';
import { generateAnthropic } from '@/lib/ai/providers/anthropic';
import { generateGemini } from '@/lib/ai/providers/gemini';
import { parseBudget } from '@/lib/contacts/parse-budget';
import type { AiUsage, ChatMessage } from '@/lib/ai/types';
import type { NormalizedPortalLead } from '@/lib/schemas/portal-lead';

export type InboundEmailEvent =
  | {
      kind: 'gmail_confirmation';
      confirmationUrl: string | null;
      confirmationCode: string | null;
    }
  | {
      kind: 'lead';
      lead: NormalizedPortalLead;
    };

function detectPortalSource(contentLower: string): string {
  if (contentLower.includes('99acres')) return '99acres';
  if (contentLower.includes('magicbricks')) return 'MagicBricks';
  if (contentLower.includes('housing.com') || contentLower.includes('housing'))
    return 'Housing.com';
  if (contentLower.includes('nobroker')) return 'NoBroker';
  if (contentLower.includes('justdial')) return 'JustDial';
  if (
    contentLower.includes('meta lead ads') ||
    contentLower.includes('facebook lead')
  )
    return 'MetaLeadAds';
  return 'Gmail';
}

function detectConfiguration(text: string): string | null {
  const bhkMatch = text.match(/\b([1-5]\s*bhk)\b/i);
  if (bhkMatch) return bhkMatch[1].replace(/\s+/g, '').toUpperCase();
  const typeMatch = text.match(/\b(villa|plot|studio|penthouse|commercial)\b/i);
  if (typeMatch) {
    const w = typeMatch[1].toLowerCase();
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  return null;
}

export function detectGmailConfirmation(
  subject: string,
  text: string,
  from = ''
): {
  confirmationUrl: string | null;
  confirmationCode: string | null;
} | null {
  const combined = `${from}\n${subject}\n${text}`;
  const lower = combined.toLowerCase();
  const looksLikeGmailForwarding =
    lower.includes('forwarding-noreply@google.com') ||
    lower.includes('gmail forwarding confirmation') ||
    (lower.includes('confirmation code') &&
      lower.includes('mail-settings.google.com'));

  if (!looksLikeGmailForwarding) return null;

  const urlMatch = combined.match(
    /https:\/\/mail-settings\.google\.com\/mail\/[^\s<>)"']+/i
  );
  const codeMatch =
    combined.match(/confirmation\s+code:\s*([0-9]{6,12})/i) ||
    combined.match(/\bcode\s*[:#]?\s*([0-9]{6,12})\b/i);

  return {
    confirmationUrl: urlMatch ? urlMatch[0] : null,
    confirmationCode: codeMatch ? codeMatch[1] : null,
  };
}

/**
 * Parse an inbound email (portal alert or Gmail forwarding confirmation)
 * using deterministic regex patterns first, falling back to the account's
 * configured LLM (Gemini / OpenAI / Anthropic) or `GEMINI_API_KEY`.
 */
export async function parseInboundEmailEvent(
  accountId: string,
  subject: string,
  text: string,
  from = ''
): Promise<InboundEmailEvent | null> {
  const gmailConfirm = detectGmailConfirmation(subject, text, from);
  if (gmailConfirm) {
    return {
      kind: 'gmail_confirmation',
      ...gmailConfirm,
    };
  }

  const plainText = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const contentLower = `${subject}\n${plainText}`.toLowerCase();
  const source = detectPortalSource(contentLower);

  // 1. Deterministic regex extraction (handles standard Indian portal alerts)
  const phoneMatch =
    plainText.match(
      /(?:phone|mobile|ph|contact|mob|tel|number)\s*[:=-]?\s*(\+?[\d\s()-]{10,16})/i
    ) || plainText.match(/(\+91[\s-]?\d{5}[\s-]?\d{5}|\b[6-9]\d{9}\b)/);

  const nameMatch = text.match(/(?:name|buyer|customer)\s*[:=-]\s*([^\n<]+)/i);
  const emailMatch = plainText.match(
    /(?:email|e-mail)\s*[:=-]?\s*([^\s,;<>]+@[^\s,;<>]+)/i
  );
  const budgetMatch = text.match(/(?:budget|price)\s*[:=-]\s*([^\n<]{2,40})/i);
  const locationMatch = text.match(
    /(?:location|locality|city|area)\s*[:=-]\s*([^\n<]{2,60})/i
  );
  const projectMatch = text.match(
    /(?:project|property|listing)\s*[:=-]\s*([^\n<]{2,80})/i
  );

  if (phoneMatch) {
    const rawDigits = phoneMatch[1].replace(/[\s()-]/g, '').trim();
    if (rawDigits.replace(/\D/g, '').length >= 10) {
      const budgetMax = budgetMatch ? parseBudget(budgetMatch[1]) : null;
      return {
        kind: 'lead',
        lead: {
          name: nameMatch ? nameMatch[1].trim() : null,
          phone: rawDigits,
          email: emailMatch ? emailMatch[1].trim() : null,
          source,
          project_name: projectMatch ? projectMatch[1].trim() : null,
          location_preference: locationMatch ? locationMatch[1].trim() : null,
          configuration: detectConfiguration(plainText),
          ...(budgetMax !== null ? { budget_max: budgetMax } : {}),
        },
      };
    }
  }

  // 2. LLM Fallback (account AI config -> platform AI config -> GEMINI_API_KEY env fallback)
  const config = await loadAiConfig(supabaseAdmin(), accountId, {
    requireActive: false,
  });
  const platformFallback = config
    ? null
    : await (
        await import('@/lib/ai/platform')
      ).resolvePlatformAiCredentialsWithSettings();

  const provider =
    config?.provider ??
    platformFallback?.provider ??
    (process.env.GEMINI_API_KEY ? 'gemini' : null);
  const apiKey =
    config?.apiKey ??
    platformFallback?.apiKey ??
    process.env.GEMINI_API_KEY ??
    null;
  const model = config?.model ?? platformFallback?.model ?? 'gemini-2.5-flash';

  if (!provider || !apiKey) {
    console.warn('[inbound-email] No AI config/key found, and regex failed.');
    return null;
  }

  const systemPrompt = `You extract real estate lead fields from an email. Return ONLY a raw JSON object with keys: "name" (string|null), "phone" (string|null, with country code if present), "email" (string|null), "source" (one of "99acres","MagicBricks","Housing.com","NoBroker","JustDial","Gmail"), "location_preference" (string|null), "configuration" (string|null, e.g. "2BHK","3BHK"), "budget" (string|null). If no phone is found, set "phone" to null. No markdown fences.`;

  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: `Subject: ${subject}\n\n${plainText.slice(0, 4000)}`,
    },
  ];

  let jsonText = '';
  let usage: AiUsage | null = null;
  try {
    if (provider === 'gemini') {
      const res = await generateGemini({
        apiKey,
        model,
        systemPrompt,
        messages,
        timeoutMs: 15000,
      });
      jsonText = res.text;
      usage = res.usage;
    } else if (provider === 'openai') {
      const res = await generateOpenAi({
        apiKey,
        model,
        systemPrompt,
        messages,
        timeoutMs: 15000,
      });
      jsonText = res.text;
      usage = res.usage;
    } else if (provider === 'anthropic') {
      const res = await generateAnthropic({
        apiKey,
        model,
        systemPrompt,
        messages,
        timeoutMs: 15000,
      });
      jsonText = res.text;
      usage = res.usage;
    }

    try {
      void logAiUsage(supabaseAdmin(), {
        accountId,
        conversationId: null,
        mode: 'inbound_email',
        provider,
        model,
        usage,
      });
    } catch (logErr) {
      console.error('[inbound-email] usage log skipped:', logErr);
    }

    jsonText = jsonText
      .replace(/^```json/i, '')
      .replace(/^```/i, '')
      .replace(/```$/, '')
      .trim();
    const data = JSON.parse(jsonText) as {
      name?: string | null;
      phone?: string | number | null;
      email?: string | null;
      source?: string | null;
      location_preference?: string | null;
      configuration?: string | null;
      budget?: string | null;
    };

    if (!data.phone) return null;
    const budgetMax = data.budget ? parseBudget(String(data.budget)) : null;

    return {
      kind: 'lead',
      lead: {
        name: data.name || null,
        phone: String(data.phone).trim(),
        email: data.email || null,
        source: data.source || source,
        location_preference: data.location_preference || null,
        configuration: data.configuration || null,
        ...(budgetMax !== null ? { budget_max: budgetMax } : {}),
      },
    };
  } catch (err) {
    console.error('[inbound-email] LLM extraction failed:', err);
    return null;
  }
}
