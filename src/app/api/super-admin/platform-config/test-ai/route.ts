import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { getPlatformAiConfig } from '@/lib/platform/config';
import { AI_PROVIDER_DEFAULT_MODEL } from '@/lib/ai/defaults';
import { generateGemini } from '@/lib/ai/providers/gemini';
import { generateOpenAi } from '@/lib/ai/providers/openai';
import { generateAnthropic } from '@/lib/ai/providers/anthropic';

const TestAiSchema = z.object({
  provider: z.enum(['gemini', 'openai', 'anthropic']),
  model: z.string().trim().max(120).optional(),
});

/**
 * POST /api/super-admin/platform-config/test-ai
 *
 * Verify that the effective platform key (DB or `.env`) for the requested
 * AI provider can successfully authenticate and answer a tiny test prompt.
 */
export async function POST(request: Request) {
  try {
    await requireSuperAdmin();

    const rawBody = await request.json().catch(() => null);
    const parsed = TestAiSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const { provider } = parsed.data;
    const cfg = await getPlatformAiConfig({ bypassCache: true });

    const apiKey =
      provider === 'gemini'
        ? cfg.geminiApiKey
        : provider === 'openai'
          ? cfg.openaiApiKey
          : cfg.anthropicApiKey;

    if (!apiKey) {
      return NextResponse.json(
        { error: `No API key configured for ${provider}` },
        { status: 400 }
      );
    }

    const model =
      parsed.data.model?.trim() ||
      cfg.modelOverride ||
      AI_PROVIDER_DEFAULT_MODEL[provider];
    const args = {
      apiKey,
      model,
      systemPrompt: 'Reply with the single word OK.',
      messages: [{ role: 'user' as const, content: 'ping' }],
      timeoutMs: 12_000,
    };

    const startedAt = Date.now();
    let res: { text: string; usage: unknown };
    if (provider === 'gemini') {
      res = await generateGemini(args);
    } else if (provider === 'openai') {
      res = await generateOpenAi(args);
    } else {
      res = await generateAnthropic(args);
    }

    return NextResponse.json({
      ok: true,
      provider,
      model,
      latency_ms: Date.now() - startedAt,
      reply_preview: res.text.trim().slice(0, 60),
    });
  } catch (err) {
    if (err instanceof Error && 'status' in err) {
      const status = Number((err as { status?: number }).status) || 502;
      return NextResponse.json(
        { error: err.message },
        { status: status >= 400 && status < 600 ? status : 502 }
      );
    }
    return toErrorResponse(err);
  }
}
