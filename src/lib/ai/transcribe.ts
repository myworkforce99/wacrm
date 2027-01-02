import type { SupabaseClient } from '@supabase/supabase-js';
import { aiRequestTimeoutMs } from './defaults';
import { getPlatformAiConfig } from '@/lib/platform/config';
import { resolvePlatformAiCredentials } from './platform';
import { logAiUsage } from './usage';
import { AiError, type AiConfig, type AiProvider } from './types';
import { decrypt } from '@/lib/whatsapp/encryption';
import { downloadMedia, getMediaUrl } from '@/lib/whatsapp/meta-api';

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

/**
 * SSRF-guarded audio loader. Supports ONLY:
 *   1. Internal `/api/whatsapp/media/<id>` proxy paths (fetched directly from Meta
 *      using the tenant's encrypted access token).
 *   2. Public Supabase Storage objects hosted on `NEXT_PUBLIC_SUPABASE_URL`.
 */
export async function loadTrustedAudioBuffer(args: {
  db: SupabaseClient;
  accountId: string;
  mediaUrl: string;
  mediaType?: string | null;
}): Promise<{ buffer: Buffer; mimeType: string }> {
  const { db, accountId, mediaUrl, mediaType } = args;
  const fallbackMime = (mediaType || 'audio/ogg').split(';')[0].trim();

  if (mediaUrl.startsWith('/api/whatsapp/media/')) {
    const mediaId = decodeURIComponent(
      mediaUrl.slice('/api/whatsapp/media/'.length).split('?')[0]
    );
    if (!mediaId || !/^[a-zA-Z0-9_-]+$/.test(mediaId)) {
      throw new AiError('Invalid WhatsApp media ID.', {
        code: 'invalid_media_url',
        status: 400,
      });
    }

    const { data: waConfig, error } = await db
      .from('whatsapp_config')
      .select('access_token')
      .eq('account_id', accountId)
      .maybeSingle();

    if (error || !waConfig?.access_token) {
      throw new AiError('WhatsApp is not configured for media download.', {
        code: 'whatsapp_not_configured',
        status: 400,
      });
    }

    const accessToken = decrypt(waConfig.access_token as string);
    const info = await getMediaUrl({ mediaId, accessToken });
    const downloaded = await downloadMedia({
      downloadUrl: info.url,
      accessToken,
    });
    const buffer = Buffer.from(downloaded.buffer);
    if (buffer.byteLength > MAX_AUDIO_BYTES) {
      throw new AiError('Audio file exceeds 15 MB transcription limit.', {
        code: 'audio_too_large',
        status: 400,
      });
    }
    return {
      buffer,
      mimeType: (downloaded.contentType || info.mimeType || fallbackMime)
        .split(';')[0]
        .trim(),
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(mediaUrl);
  } catch {
    throw new AiError('Unsupported audio URL.', {
      code: 'invalid_media_url',
      status: 400,
    });
  }

  const supabaseBase = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const allowedHost = supabaseBase ? new URL(supabaseBase).hostname : null;
  if (
    parsedUrl.protocol !== 'https:' ||
    !allowedHost ||
    parsedUrl.hostname !== allowedHost
  ) {
    throw new AiError('Untrusted audio storage host rejected.', {
      code: 'untrusted_media_host',
      status: 400,
    });
  }

  const res = await fetch(parsedUrl.toString(), {
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    throw new AiError(`Failed to fetch stored audio (HTTP ${res.status}).`, {
      code: 'audio_fetch_failed',
      status: 502,
    });
  }
  const arr = await res.arrayBuffer();
  if (arr.byteLength > MAX_AUDIO_BYTES) {
    throw new AiError('Audio file exceeds 15 MB transcription limit.', {
      code: 'audio_too_large',
      status: 400,
    });
  }
  const headerMime = res.headers.get('content-type')?.split(';')[0]?.trim();
  return {
    buffer: Buffer.from(arr),
    mimeType: headerMime || fallbackMime,
  };
}

function pickAudioProvider(config: AiConfig): {
  provider: 'gemini' | 'openai';
  apiKey: string;
  model: string;
} {
  if (config.provider === 'gemini' || config.provider === 'openai') {
    return {
      provider: config.provider,
      apiKey: config.apiKey,
      model: config.model,
    };
  }

  // Fallback when workspace runs Anthropic: use platform Gemini or OpenAI key if configured
  const geminiCreds = resolvePlatformAiCredentials({
    ai_provider: 'gemini',
    ai_model: null,
  });
  if (geminiCreds && geminiCreds.provider === 'gemini') {
    return {
      provider: 'gemini',
      apiKey: geminiCreds.apiKey,
      model: geminiCreds.model,
    };
  }
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    return {
      provider: 'openai',
      apiKey: openaiKey,
      model: 'whisper-1',
    };
  }

  throw new AiError(
    'Voice transcription requires a Gemini or OpenAI provider.',
    {
      code: 'provider_unsupported',
      status: 400,
    }
  );
}

async function transcribeWithGemini(args: {
  apiKey: string;
  model: string;
  buffer: Buffer;
  mimeType: string;
  timeoutMs: number;
}): Promise<{ transcript: string; totalTokens?: number }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    args.model
  )}:generateContent?key=${encodeURIComponent(args.apiKey)}`;

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: 'Transcribe this WhatsApp voice note verbatim in its original language (English, Hindi, or Hinglish). Output ONLY the clean transcript text with no labels or commentary.',
          },
          {
            inlineData: {
              mimeType: args.mimeType,
              data: args.buffer.toString('base64'),
            },
          },
        ],
      },
    ],
    generationConfig: {
      maxOutputTokens: 1024,
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(args.timeoutMs),
  });
  if (!res.ok) {
    throw new AiError(`Gemini transcription failed (HTTP ${res.status}).`, {
      code: 'transcription_failed',
      status: 502,
    });
  }
  const data = (await res.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { totalTokenCount?: number };
  } | null;
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new AiError('No speech transcript returned.', {
      code: 'empty_transcript',
      status: 502,
    });
  }
  return {
    transcript: text,
    totalTokens: data?.usageMetadata?.totalTokenCount,
  };
}

async function transcribeWithOpenAi(args: {
  apiKey: string;
  buffer: Buffer;
  mimeType: string;
  timeoutMs: number;
}): Promise<{ transcript: string }> {
  const ext = args.mimeType.includes('mpeg')
    ? 'mp3'
    : args.mimeType.includes('mp4') || args.mimeType.includes('m4a')
      ? 'm4a'
      : 'ogg';
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(args.buffer)], { type: args.mimeType }),
    `voice-note.${ext}`
  );
  form.append('model', 'whisper-1');

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${args.apiKey}` },
    body: form,
    signal: AbortSignal.timeout(args.timeoutMs),
  });
  if (!res.ok) {
    throw new AiError(`OpenAI Whisper failed (HTTP ${res.status}).`, {
      code: 'transcription_failed',
      status: 502,
    });
  }
  const data = (await res.json().catch(() => null)) as { text?: string } | null;
  const text = data?.text?.trim();
  if (!text) {
    throw new AiError('No speech transcript returned.', {
      code: 'empty_transcript',
      status: 502,
    });
  }
  return { transcript: text };
}

/**
 * Transcribe a WhatsApp audio message and persist `messages.voice_transcript`.
 */
export async function transcribeAudioMessage(args: {
  adminDb: SupabaseClient;
  accountId: string;
  conversationId: string;
  messageId: string;
  mediaUrl: string;
  mediaType?: string | null;
  config: AiConfig;
}): Promise<string> {
  const {
    adminDb,
    accountId,
    conversationId,
    messageId,
    mediaUrl,
    mediaType,
    config,
  } = args;

  const { buffer, mimeType } = await loadTrustedAudioBuffer({
    db: adminDb,
    accountId,
    mediaUrl,
    mediaType,
  });

  const target = pickAudioProvider(config);
  const platformAi = await getPlatformAiConfig();
  const timeoutMs = platformAi.requestTimeoutMs ?? aiRequestTimeoutMs();

  let transcript: string;
  let usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  } | null = null;

  if (target.provider === 'gemini') {
    const out = await transcribeWithGemini({
      apiKey: target.apiKey,
      model: target.model,
      buffer,
      mimeType,
      timeoutMs,
    });
    transcript = out.transcript;
    if (typeof out.totalTokens === 'number') {
      usage = {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: out.totalTokens,
      };
    }
  } else {
    const out = await transcribeWithOpenAi({
      apiKey: target.apiKey,
      buffer,
      mimeType,
      timeoutMs,
    });
    transcript = out.transcript;
  }

  await adminDb
    .from('messages')
    .update({ voice_transcript: transcript })
    .eq('id', messageId);

  void logAiUsage(adminDb, {
    accountId,
    conversationId,
    mode: 'voice_transcribe',
    provider: target.provider as AiProvider,
    model: target.provider === 'openai' ? 'whisper-1' : target.model,
    usage,
  });

  return transcript;
}
