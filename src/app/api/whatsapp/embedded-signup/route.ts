import { NextResponse } from 'next/server';
import { randomInt } from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { getCurrentAccount } from '@/lib/auth/account';
import { canEditSettings } from '@/lib/auth/roles';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import {
  exchangeEmbeddedSignupCode,
  getSubscribedApps,
  registerPhoneNumber,
  subscribeWabaToApp,
  verifyPhoneNumber,
} from '@/lib/whatsapp/meta-api';
import {
  explainMetaError,
  metaErrorPayload,
  type MetaErrorContext,
} from '@/lib/whatsapp/meta-error-explain';
import {
  appSubscriptionState,
  isNumericMetaId,
} from '@/lib/whatsapp/waba-pairing';
import { encrypt, decrypt } from '@/lib/whatsapp/encryption';
import { provisionTemplatesAfterConnect } from '@/lib/whatsapp/templates-provision';

// Lazy-initialised service-role client for cross-account unique check.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _adminClient: any = null;
function supabaseAdmin() {
  if (!_adminClient) {
    _adminClient = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }
  return _adminClient;
}

function generateSecurePin(): string {
  return randomInt(0, 1000000).toString().padStart(6, '0');
}

export async function POST(request: Request) {
  try {
    let accountCtx;
    try {
      accountCtx = await getCurrentAccount();
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { accountId, userId, role } = accountCtx;

    if (!canEditSettings(role)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient permissions to configure WhatsApp' },
        { status: 403 }
      );
    }

    // Apply rate limiter on admin mutation
    const rateLimit = checkRateLimit(
      `whatsapp:embedded-signup:${userId}`,
      RATE_LIMITS.adminAction
    );
    if (!rateLimit.success) {
      return rateLimitResponse(rateLimit);
    }

    const body = (await request.json().catch(() => null)) as {
      code?: unknown;
      waba_id?: unknown;
      phone_number_id?: unknown;
      business_id?: unknown;
    } | null;

    if (!body) {
      return NextResponse.json(
        { error: 'Missing request body' },
        { status: 400 }
      );
    }

    const { code, waba_id, phone_number_id, business_id } = body;

    if (!code || typeof code !== 'string') {
      return NextResponse.json(
        { error: 'Authorization code is required' },
        { status: 400 }
      );
    }

    if (!phone_number_id || !isNumericMetaId(phone_number_id)) {
      return NextResponse.json(
        {
          error: 'Phone Number ID is required and must contain only digits.',
          field: 'phone_number_id',
        },
        { status: 400 }
      );
    }

    if (!waba_id || !isNumericMetaId(waba_id)) {
      return NextResponse.json(
        {
          error:
            'WhatsApp Business Account ID is required and must contain only digits.',
          field: 'waba_id',
        },
        { status: 400 }
      );
    }

    const businessIdStr =
      typeof business_id === 'string' && business_id.trim()
        ? business_id.trim()
        : null;

    // Check if phone_number_id is already claimed by another account
    const { data: claimed, error: claimedError } = await supabaseAdmin()
      .from('whatsapp_config')
      .select('account_id')
      .eq('phone_number_id', phone_number_id)
      .neq('account_id', accountId)
      .maybeSingle();

    if (claimedError) {
      console.error(
        '[embedded-signup] Error checking phone_number_id ownership:',
        claimedError
      );
      return NextResponse.json(
        { error: 'Failed to validate phone number ownership' },
        { status: 500 }
      );
    }

    if (claimed) {
      return NextResponse.json(
        {
          error:
            'This WhatsApp phone number is already connected to another account.',
        },
        { status: 409 }
      );
    }

    const metaAppId =
      process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID;
    const metaAppSecret = process.env.META_APP_SECRET;
    if (!metaAppId || !metaAppSecret) {
      return NextResponse.json(
        {
          error:
            'Meta App configuration missing on server (META_APP_ID / META_APP_SECRET)',
        },
        { status: 500 }
      );
    }

    const metaCtx: MetaErrorContext = {
      phoneNumberId: phone_number_id,
      wabaId: waba_id,
    };

    // ─────────────────────────────────────────────────────────────
    // Step 1: Exchange code for business token (~30s expiry on code)
    // ─────────────────────────────────────────────────────────────
    let accessToken: string;
    try {
      const tokenResult = await exchangeEmbeddedSignupCode({
        code,
        appId: metaAppId,
        appSecret: metaAppSecret,
      });
      accessToken = tokenResult.accessToken;
    } catch (err) {
      const explained = explainMetaError(err, 'exchange_code', metaCtx);
      console.error(
        '[embedded-signup] Code exchange failed:',
        explained.metaMessage
      );
      return NextResponse.json(
        {
          success: false,
          failed_step: 'exchange_token',
          steps: {
            exchange_token: 'failed',
          },
          error: explained.summary,
          meta: metaErrorPayload(explained),
        },
        { status: explained.httpStatus }
      );
    }

    // ─────────────────────────────────────────────────────────────
    // Step 2: Subscribe the customer's WABA to our app
    // ─────────────────────────────────────────────────────────────
    let subscribedAppsAt: string | null = null;
    try {
      await subscribeWabaToApp({
        wabaId: waba_id,
        accessToken,
      });
      subscribedAppsAt = new Date().toISOString();
    } catch (err) {
      const explained = explainMetaError(err, 'subscribe_waba', metaCtx);
      console.error(
        '[embedded-signup] WABA subscribe failed:',
        explained.metaMessage
      );
      return NextResponse.json(
        {
          success: false,
          failed_step: 'subscribed_apps',
          steps: {
            exchange_token: 'success',
            subscribed_apps: 'failed',
          },
          error: explained.summary,
          meta: metaErrorPayload(explained),
        },
        { status: explained.httpStatus }
      );
    }

    // ─────────────────────────────────────────────────────────────
    // Step 3: Register the number for Cloud API with a 6-digit PIN
    // ─────────────────────────────────────────────────────────────
    const supabase = await createClient();
    const { data: existingConfig } = await supabase
      .from('whatsapp_config')
      .select('id, pin_enc, registered_at, phone_number_id')
      .eq('account_id', accountId)
      .maybeSingle();

    let pin: string;
    if (existingConfig?.pin_enc) {
      try {
        pin = decrypt(existingConfig.pin_enc);
      } catch {
        pin = generateSecurePin();
      }
    } else {
      pin = generateSecurePin();
    }

    let registeredAt: string | null = null;
    let registrationError: string | null = null;
    let registrationExplained = null;

    try {
      await registerPhoneNumber({
        phoneNumberId: phone_number_id,
        accessToken,
        pin,
      });
      registeredAt = new Date().toISOString();
    } catch (err) {
      const explained = explainMetaError(err, 'register', metaCtx);
      registrationError = explained.summary;
      registrationExplained = explained;
      console.error(
        '[embedded-signup] Phone register failed:',
        explained.metaMessage
      );
    }

    // ─────────────────────────────────────────────────────────────
    // Step 4: Encrypt and save configuration for this account
    // ─────────────────────────────────────────────────────────────
    const now = new Date().toISOString();
    const encryptedAccessToken = encrypt(accessToken);
    const encryptedPin = encrypt(pin);

    const configRow = {
      account_id: accountId,
      user_id: userId,
      phone_number_id,
      waba_id,
      business_id: businessIdStr,
      access_token: encryptedAccessToken,
      pin_enc: encryptedPin,
      onboarding_method: 'embedded_signup',
      mirror_inbound_media: true,
      status: registrationError ? 'disconnected' : 'connected',
      connected_at: registrationError ? null : now,
      registered_at: registeredAt,
      subscribed_apps_at: subscribedAppsAt,
      webhook_subscribed_at: subscribedAppsAt,
      embedded_signup_completed_at: registrationError ? null : now,
      last_registration_error: registrationError,
      updated_at: now,
    };

    if (existingConfig) {
      const { error: updateError } = await supabase
        .from('whatsapp_config')
        .update(configRow)
        .eq('account_id', accountId);

      if (updateError) {
        console.error('[embedded-signup] DB update error:', updateError);
        return NextResponse.json(
          { error: 'Failed to update WhatsApp configuration' },
          { status: 500 }
        );
      }
    } else {
      const { error: insertError } = await supabase
        .from('whatsapp_config')
        .insert(configRow);

      if (insertError) {
        console.error('[embedded-signup] DB insert error:', insertError);
        return NextResponse.json(
          { error: 'Failed to create WhatsApp configuration' },
          { status: 500 }
        );
      }
    }

    // If registration failed, return partial progress and the error
    if (registrationError && registrationExplained) {
      return NextResponse.json(
        {
          success: false,
          failed_step: 'register_number',
          steps: {
            exchange_token: 'success',
            subscribed_apps: 'success',
            register_number: 'failed',
            save_config: 'partial',
          },
          error: registrationExplained.summary,
          meta: metaErrorPayload(registrationExplained),
        },
        { status: registrationExplained.httpStatus }
      );
    }

    // ─────────────────────────────────────────────────────────────
    // Step 5: Test connection check
    // ─────────────────────────────────────────────────────────────
    let phoneInfo = null;
    try {
      phoneInfo = await verifyPhoneNumber({
        phoneNumberId: phone_number_id,
        accessToken,
      });
    } catch (err) {
      console.warn(
        '[embedded-signup] Post-save verifyPhoneNumber warning:',
        err
      );
    }

    let wabaSubscription: {
      checked: boolean;
      subscribed: boolean | null;
      app_id_match: boolean | null;
    } = { checked: false, subscribed: null, app_id_match: null };

    try {
      const subs = await getSubscribedApps({
        wabaId: waba_id,
        accessToken,
      });
      const state = appSubscriptionState(
        subs,
        process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID
      );
      wabaSubscription = {
        checked: true,
        subscribed: state.subscribed,
        app_id_match: state.appIdMatch,
      };
    } catch (err) {
      console.warn(
        '[embedded-signup] Post-save getSubscribedApps warning:',
        err
      );
    }

    // ─────────────────────────────────────────────────────────────
    // Step 6: Sync existing Meta templates & seed starters for fresh WABAs
    // ─────────────────────────────────────────────────────────────
    let templatesSync: {
      synced: boolean;
      total: number;
      inserted: number;
      updated: number;
      starters_submitted: number;
      starters_skipped: number;
    } = {
      synced: false,
      total: 0,
      inserted: 0,
      updated: 0,
      starters_submitted: 0,
      starters_skipped: 0,
    };

    try {
      const dryRunTemplates =
        process.env.WHATSAPP_TEMPLATES_DRY_RUN === 'true' ||
        process.env.WHATSAPP_TEMPLATES_DRY_RUN === '1';
      const prov = await provisionTemplatesAfterConnect({
        supabase,
        accountId,
        userId,
        wabaId: waba_id,
        accessToken,
        dryRun: dryRunTemplates,
      });
      templatesSync = {
        synced: true,
        total: prov.sync.total,
        inserted: prov.sync.inserted,
        updated: prov.sync.updated,
        starters_submitted: prov.starters?.submitted ?? 0,
        starters_skipped: prov.starters?.skipped ?? 0,
      };
    } catch (err) {
      console.warn(
        '[embedded-signup] Post-connect template sync/seed warning:',
        err
      );
    }

    return NextResponse.json({
      success: true,
      steps: {
        exchange_token: 'success',
        subscribed_apps: 'success',
        register_number: 'success',
        save_config: 'success',
        test_connection: 'success',
      },
      phone_info: phoneInfo,
      waba_subscription: wabaSubscription,
      templates_sync: templatesSync,
    });
  } catch (error) {
    console.error('[embedded-signup] Unhandled error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
