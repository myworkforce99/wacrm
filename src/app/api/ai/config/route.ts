import { NextResponse } from 'next/server';
import {
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { requireLiveFeature } from '@/lib/billing/catalog';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import { encrypt, decrypt } from '@/lib/whatsapp/encryption';
import { validateAiCredentials } from '@/lib/ai/validate';
import { embedTexts } from '@/lib/ai/embeddings';
import {
  resolvePlatformAiCredentialsWithSettings,
  resolvePlatformEmbeddingsKeyWithSettings,
} from '@/lib/ai/platform';
import { AiError, type AiProvider } from '@/lib/ai/types';

function bad(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

function isProvider(v: unknown): v is AiProvider {
  return v === 'openai' || v === 'anthropic' || v === 'gemini';
}

/**
 * GET /api/ai/config
 *
 * Any member may read the config so the inbox/settings/agents page can
 * reflect whether AI is set up. Encrypted keys are NEVER returned —
 * only boolean flags (`has_key`, `has_embeddings_key`, `platform_managed`).
 */
export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount();

    const [{ data, error }, platformCreds] = await Promise.all([
      supabase
        .from('ai_configs')
        .select(
          'provider, model, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, handoff_agent_id, api_key, embeddings_api_key'
        )
        .eq('account_id', accountId)
        .maybeSingle(),
      resolvePlatformAiCredentialsWithSettings(),
    ]);

    if (error) {
      console.error('[ai/config GET] fetch error:', error);
      return NextResponse.json(
        { error: 'Failed to load AI configuration' },
        { status: 500 }
      );
    }

    const hasPlatformEmbeddings = Boolean(
      await resolvePlatformEmbeddingsKeyWithSettings()
    );

    if (!data) {
      if (platformCreds) {
        return NextResponse.json({
          configured: true,
          platform_managed: true,
          has_key: false,
          has_embeddings_key: hasPlatformEmbeddings,
          provider: platformCreds.provider,
          model: platformCreds.model,
          system_prompt: null,
          is_active: true,
          auto_reply_enabled: false,
          auto_reply_max_per_conversation: 3,
          handoff_agent_id: null,
        });
      }
      return NextResponse.json({ configured: false, platform_managed: false });
    }

    const { api_key, embeddings_api_key, ...safe } = data;
    return NextResponse.json({
      configured: true,
      platform_managed: Boolean(platformCreds),
      has_key: !!api_key,
      has_embeddings_key: Boolean(embeddings_api_key || hasPlatformEmbeddings),
      ...safe,
      provider: platformCreds?.provider ?? safe.provider,
      model: platformCreds?.model ?? safe.model,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * POST /api/ai/config  (admin+)
 *
 * Upsert the account's AI assistant settings (`system_prompt`,
 * `is_active`, `auto_reply_enabled`, `auto_reply_max_per_conversation`,
 * `handoff_agent_id`). In platform-managed SaaS mode, tenants do not
 * supply an API key, provider, or model — those resolve centrally from
 * `.env` / `platform_settings`.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId, account } = await requireRole('admin');

    const limit = checkRateLimit(
      `ai-config:${userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return bad('Invalid request body');

    const systemPrompt =
      typeof body.system_prompt === 'string' && body.system_prompt.trim()
        ? body.system_prompt.trim()
        : null;
    const isActive = body.is_active === true;
    const autoReplyEnabled = body.auto_reply_enabled === true;

    if (autoReplyEnabled) {
      await requireLiveFeature(account, 'ai_auto_reply');
    }

    let maxPer = Number(body.auto_reply_max_per_conversation);
    if (!Number.isFinite(maxPer)) maxPer = 3;
    maxPer = Math.min(20, Math.max(1, Math.floor(maxPer)));

    const rawHandoff =
      typeof body.handoff_agent_id === 'string'
        ? body.handoff_agent_id.trim()
        : '';
    const handoffProvided = 'handoff_agent_id' in body;
    let handoffAgentId: string | null = null;
    if (rawHandoff) {
      const { data: member } = await supabase
        .from('profiles')
        .select('user_id')
        .eq('account_id', accountId)
        .eq('user_id', rawHandoff)
        .maybeSingle();
      if (!member)
        return bad('handoff_agent_id must be a member of this account');
      handoffAgentId = rawHandoff;
    }

    const [platformCreds, { data: existing }] = await Promise.all([
      resolvePlatformAiCredentialsWithSettings(),
      supabase
        .from('ai_configs')
        .select('id, provider, model, api_key')
        .eq('account_id', accountId)
        .maybeSingle(),
    ]);

    const rawKey = typeof body.api_key === 'string' ? body.api_key.trim() : '';
    const rawEmbeddingsKey =
      typeof body.embeddings_api_key === 'string'
        ? body.embeddings_api_key.trim()
        : '';
    const clearEmbeddingsKey = body.embeddings_api_key === null;

    let provider: AiProvider | null = isProvider(body.provider)
      ? body.provider
      : (platformCreds?.provider ?? (existing?.provider as AiProvider | null));
    let model: string | null =
      typeof body.model === 'string' && body.model.trim()
        ? body.model.trim()
        : (platformCreds?.model ?? existing?.model ?? null);

    // If a caller supplied an explicit BYO api_key (or updated legacy
    // provider/model without platform AI), validate it against the provider.
    let encryptedKey: string | null = null;
    if (rawKey) {
      if (!provider) {
        return bad('provider must be "openai", "anthropic", or "gemini"');
      }
      if (!model) return bad('model is required');
      try {
        await validateAiCredentials({
          provider,
          model,
          apiKey: rawKey,
          systemPrompt,
          isActive,
          autoReplyEnabled,
          autoReplyMaxPerConversation: maxPer,
          handoffAgentId: null,
          embeddingsApiKey: null,
        });
      } catch (err) {
        if (err instanceof AiError) {
          return NextResponse.json(
            { error: err.message, code: err.code },
            { status: 400 }
          );
        }
        console.error('[ai/config POST] validation error:', err);
        return bad('Could not validate the API key with the provider.');
      }
      encryptedKey = encrypt(rawKey);
    } else if (!platformCreds) {
      // No platform key in .env — require an existing stored BYO key.
      if (!existing?.api_key) {
        return bad(
          'Platform AI is not configured on this server. Contact your administrator.'
        );
      }
      if (!provider || !model) {
        return bad('provider and model are required');
      }
      const credentialsChanged =
        provider !== existing.provider || model !== existing.model;
      if (credentialsChanged) {
        let apiKeyPlain: string;
        try {
          apiKeyPlain = decrypt(existing.api_key);
        } catch {
          return bad(
            'Stored API key could not be decrypted — contact your administrator.'
          );
        }
        try {
          await validateAiCredentials({
            provider,
            model,
            apiKey: apiKeyPlain,
            systemPrompt,
            isActive,
            autoReplyEnabled,
            autoReplyMaxPerConversation: maxPer,
            handoffAgentId: null,
            embeddingsApiKey: null,
          });
        } catch (err) {
          if (err instanceof AiError) {
            return NextResponse.json(
              { error: err.message, code: err.code },
              { status: 400 }
            );
          }
          console.error('[ai/config POST] validation error:', err);
          return bad('Could not validate the API key with the provider.');
        }
      }
    } else {
      // Platform-managed mode: align provider/model with platform config
      // (or keep null so loadAiConfig always resolves dynamically).
      provider = platformCreds.provider;
      model = platformCreds.model;
    }

    if (rawEmbeddingsKey) {
      try {
        await embedTexts(rawEmbeddingsKey, ['ping']);
      } catch (err) {
        if (err instanceof AiError) {
          return NextResponse.json(
            { error: `Embeddings key: ${err.message}`, code: err.code },
            { status: 400 }
          );
        }
        console.error('[ai/config POST] embeddings validation error:', err);
        return bad('Could not validate the embeddings key.');
      }
    }

    const shared: Record<string, unknown> = {
      provider,
      model,
      system_prompt: systemPrompt,
      is_active: isActive,
      auto_reply_enabled: autoReplyEnabled,
      auto_reply_max_per_conversation: maxPer,
    };
    if (handoffProvided) shared.handoff_agent_id = handoffAgentId;
    if (rawEmbeddingsKey) {
      shared.embeddings_api_key = encrypt(rawEmbeddingsKey);
    } else if (clearEmbeddingsKey) {
      shared.embeddings_api_key = null;
    }

    if (existing) {
      const { error: upErr } = await supabase
        .from('ai_configs')
        .update(encryptedKey ? { ...shared, api_key: encryptedKey } : shared)
        .eq('account_id', accountId);
      if (upErr) {
        console.error('[ai/config POST] update error:', upErr);
        return NextResponse.json(
          { error: 'Failed to save AI configuration' },
          { status: 500 }
        );
      }
    } else {
      const { error: insErr } = await supabase.from('ai_configs').insert({
        account_id: accountId,
        created_by: userId,
        api_key: encryptedKey,
        ...shared,
      });
      if (insErr) {
        console.error('[ai/config POST] insert error:', insErr);
        return NextResponse.json(
          { error: 'Failed to save AI configuration' },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * DELETE /api/ai/config  (admin+)
 *
 * Resets the account's AI assistant customizations back to platform defaults.
 */
export async function DELETE() {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const { error } = await supabase
      .from('ai_configs')
      .delete()
      .eq('account_id', accountId);
    if (error) {
      console.error('[ai/config DELETE] error:', error);
      return NextResponse.json(
        { error: 'Failed to reset AI configuration' },
        { status: 500 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
