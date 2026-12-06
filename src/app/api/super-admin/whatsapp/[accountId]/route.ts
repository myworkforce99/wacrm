import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/auth/account';
import { requireSuperAdmin } from '@/lib/auth/super-admin';
import { recordSuperAdminAudit } from '@/lib/super-admin/audit';
import { decrypt, encrypt } from '@/lib/whatsapp/encryption';
import {
  getSubscribedApps,
  listWabaPhoneNumbers,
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
  describeWabaPhoneMismatch,
  isNumericMetaId,
  phoneNumberBelongsToWaba,
} from '@/lib/whatsapp/waba-pairing';
import { provisionTemplatesAfterConnect } from '@/lib/whatsapp/templates-provision';

type Params = { params: Promise<{ accountId: string }> };

/**
 * GET /api/super-admin/whatsapp/[accountId]?probe=1
 *
 * Inspect a workspace's WhatsApp configuration (safe metadata only)
 * and optionally run the live registration diagnostic probe.
 */
export async function GET(request: Request, { params }: Params) {
  try {
    const { admin } = await requireSuperAdmin();
    const { accountId } = await params;
    const probe = new URL(request.url).searchParams.get('probe') === '1';

    const { data: config, error } = await admin
      .from('whatsapp_config')
      .select(
        'id, account_id, user_id, phone_number_id, waba_id, business_id, onboarding_method, status, connected_at, registered_at, subscribed_apps_at, webhook_subscribed_at, embedded_signup_completed_at, last_registration_error, mirror_inbound_media, access_token, verify_token, pin_enc, updated_at'
      )
      .eq('account_id', accountId)
      .maybeSingle();

    if (error) {
      console.error('[super-admin/whatsapp GET] fetch error:', error);
      return NextResponse.json(
        { error: 'Failed to load WhatsApp config' },
        { status: 500 }
      );
    }

    if (!config) {
      return NextResponse.json({ configured: false, config: null });
    }

    const safeConfig = {
      id: config.id,
      account_id: config.account_id,
      phone_number_id: config.phone_number_id,
      waba_id: config.waba_id,
      business_id: config.business_id,
      onboarding_method: config.onboarding_method ?? 'manual',
      status: config.status,
      connected_at: config.connected_at,
      registered_at: config.registered_at,
      subscribed_apps_at: config.subscribed_apps_at,
      webhook_subscribed_at: config.webhook_subscribed_at,
      embedded_signup_completed_at: config.embedded_signup_completed_at,
      last_registration_error: config.last_registration_error,
      mirror_inbound_media: config.mirror_inbound_media !== false,
      has_access_token: Boolean(config.access_token),
      has_verify_token: Boolean(config.verify_token),
      has_pin: Boolean(config.pin_enc),
      updated_at: config.updated_at,
    };

    if (!probe) {
      return NextResponse.json({ configured: true, config: safeConfig });
    }

    let accessToken: string;
    try {
      accessToken = decrypt(config.access_token);
    } catch {
      return NextResponse.json({
        configured: true,
        config: safeConfig,
        probe: {
          live: false,
          checks: {
            config_exists: true,
            token_decryptable: false,
            phone_metadata_ok: false,
            waba_subscribed_to_app: null,
            locally_marked_registered: config.registered_at != null,
          },
          errors: [
            'Stored access token could not be decrypted — check ENCRYPTION_KEY or re-enter token.',
          ],
        },
      });
    }

    const checks: {
      config_exists: boolean;
      token_decryptable: boolean;
      phone_metadata_ok: boolean;
      waba_subscribed_to_app: boolean | null;
      locally_marked_registered: boolean;
    } = {
      config_exists: true,
      token_decryptable: true,
      phone_metadata_ok: false,
      waba_subscribed_to_app: null,
      locally_marked_registered: config.registered_at != null,
    };
    const errors: string[] = [];
    let phoneInfo = null;
    let wabaSubscription = null;

    try {
      phoneInfo = await verifyPhoneNumber({
        phoneNumberId: config.phone_number_id,
        accessToken,
      });
      checks.phone_metadata_ok = true;
    } catch (err) {
      errors.push(
        `Phone metadata check failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    if (config.waba_id) {
      try {
        const subs = await getSubscribedApps({
          wabaId: config.waba_id,
          accessToken,
        });
        const state = appSubscriptionState(
          subs,
          process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID
        );
        checks.waba_subscribed_to_app = subs.length > 0;
        wabaSubscription = {
          checked: true,
          subscribed: state.subscribed,
          app_id_match: state.appIdMatch,
        };
        if (!checks.waba_subscribed_to_app) {
          errors.push(
            'WABA has no subscribed apps. Re-save configuration to subscribe.'
          );
        }
      } catch (err) {
        errors.push(
          `WABA subscription check failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    } else {
      errors.push('No WABA ID on file.');
    }

    const live =
      checks.phone_metadata_ok &&
      (checks.waba_subscribed_to_app ?? false) &&
      checks.locally_marked_registered;

    return NextResponse.json({
      configured: true,
      config: safeConfig,
      probe: {
        live,
        checks,
        errors,
        phone_info: phoneInfo,
        waba_subscription: wabaSubscription,
        last_registration_error: config.last_registration_error ?? null,
        registered_at: config.registered_at ?? null,
        subscribed_apps_at: config.subscribed_apps_at ?? null,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * POST /api/super-admin/whatsapp/[accountId]
 *
 * Manual WhatsApp Cloud API provisioning & repair for Super Admin ops.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();
    const { accountId } = await params;

    const { data: account } = await admin
      .from('accounts')
      .select('id, owner_user_id')
      .eq('id', accountId)
      .maybeSingle();

    if (!account) {
      return NextResponse.json(
        { error: 'Workspace not found' },
        { status: 404 }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      phone_number_id?: string;
      waba_id?: string | null;
      access_token?: string;
      verify_token?: string | null;
      pin?: string | null;
      mirror_inbound_media?: boolean;
    } | null;

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Invalid request body' },
        { status: 400 }
      );
    }

    const phoneNumberId = (body.phone_number_id ?? '').trim();
    const wabaId = body.waba_id ? body.waba_id.trim() : null;
    const rawAccessToken = (body.access_token ?? '').trim();
    const verifyToken = body.verify_token ? body.verify_token.trim() : null;
    const pin = body.pin ? body.pin.trim() : null;
    const mirrorInboundMedia = body.mirror_inbound_media !== false;

    if (!phoneNumberId || !isNumericMetaId(phoneNumberId)) {
      return NextResponse.json(
        { error: 'phone_number_id must be a numeric Meta ID' },
        { status: 400 }
      );
    }
    if (wabaId && !isNumericMetaId(wabaId)) {
      return NextResponse.json(
        { error: 'waba_id must be a numeric Meta ID' },
        { status: 400 }
      );
    }
    if (pin && !/^\d{6}$/.test(pin)) {
      return NextResponse.json(
        { error: 'PIN must be exactly 6 digits' },
        { status: 400 }
      );
    }

    const { data: existing } = await admin
      .from('whatsapp_config')
      .select('id, access_token, verify_token, registered_at, phone_number_id')
      .eq('account_id', accountId)
      .maybeSingle();

    let accessTokenPlain = rawAccessToken;
    if (!accessTokenPlain) {
      if (!existing?.access_token) {
        return NextResponse.json(
          { error: 'access_token is required for initial setup' },
          { status: 400 }
        );
      }
      try {
        accessTokenPlain = decrypt(existing.access_token);
      } catch {
        return NextResponse.json(
          {
            error:
              'Stored access_token cannot be decrypted — supply a fresh access_token.',
          },
          { status: 400 }
        );
      }
    }

    // Cross-account phone_number_id collision check
    const { data: claimed } = await admin
      .from('whatsapp_config')
      .select('account_id')
      .eq('phone_number_id', phoneNumberId)
      .neq('account_id', accountId)
      .maybeSingle();

    if (claimed) {
      return NextResponse.json(
        {
          error: 'This phone_number_id is already linked to another workspace.',
        },
        { status: 409 }
      );
    }

    const metaCtx: MetaErrorContext = { phoneNumberId, wabaId };

    let phoneInfo;
    try {
      phoneInfo = await verifyPhoneNumber({
        phoneNumberId,
        accessToken: accessTokenPlain,
      });
    } catch (err) {
      const explained = explainMetaError(err, 'verify_number', metaCtx);
      return NextResponse.json(
        { error: explained.summary, meta: metaErrorPayload(explained) },
        { status: explained.httpStatus }
      );
    }

    if (wabaId) {
      try {
        const wabaNumbers = await listWabaPhoneNumbers({
          wabaId,
          accessToken: accessTokenPlain,
        });
        if (!phoneNumberBelongsToWaba(wabaNumbers, phoneNumberId)) {
          return NextResponse.json(
            {
              error: describeWabaPhoneMismatch(
                wabaNumbers,
                phoneNumberId,
                wabaId
              ),
            },
            { status: 400 }
          );
        }
      } catch (err) {
        const explained = explainMetaError(err, 'waba_phone_numbers', metaCtx);
        return NextResponse.json(
          { error: explained.summary, meta: metaErrorPayload(explained) },
          { status: explained.httpStatus }
        );
      }
    }

    const sameNumber =
      existing?.phone_number_id === phoneNumberId &&
      existing?.registered_at != null;
    let registeredAt: string | null = sameNumber
      ? (existing?.registered_at ?? null)
      : null;
    let registrationError: string | null = null;
    let registrationMeta = null;

    if (!sameNumber || pin) {
      if (pin) {
        try {
          await registerPhoneNumber({
            phoneNumberId,
            accessToken: accessTokenPlain,
            pin,
          });
          registeredAt = new Date().toISOString();
        } catch (err) {
          const explained = explainMetaError(err, 'register', metaCtx);
          registrationError = explained.summary;
          registrationMeta = metaErrorPayload(explained);
        }
      }
    }

    let subscribedAppsAt: string | null = null;
    if (wabaId) {
      try {
        await subscribeWabaToApp({ wabaId, accessToken: accessTokenPlain });
        subscribedAppsAt = new Date().toISOString();
      } catch (err) {
        const explained = explainMetaError(err, 'subscribe_waba', metaCtx);
        return NextResponse.json(
          { error: explained.summary, meta: metaErrorPayload(explained) },
          { status: explained.httpStatus }
        );
      }
    }

    const now = new Date().toISOString();
    const isRegistered = Boolean(registeredAt && !registrationError);
    const rowData: Record<string, unknown> = {
      phone_number_id: phoneNumberId,
      waba_id: wabaId,
      access_token: encrypt(accessTokenPlain),
      onboarding_method: 'manual',
      mirror_inbound_media: mirrorInboundMedia,
      status: isRegistered ? 'connected' : 'disconnected',
      connected_at: isRegistered ? now : null,
      registered_at: isRegistered ? registeredAt : null,
      subscribed_apps_at: subscribedAppsAt,
      last_registration_error: registrationError,
      updated_at: now,
    };

    if (verifyToken !== null) {
      rowData.verify_token = verifyToken ? encrypt(verifyToken) : null;
    }
    if (pin) {
      rowData.pin_enc = encrypt(pin);
    }

    if (existing) {
      const { error: upErr } = await admin
        .from('whatsapp_config')
        .update(rowData)
        .eq('account_id', accountId);
      if (upErr) {
        console.error('[super-admin/whatsapp POST] update error:', upErr);
        return NextResponse.json(
          { error: 'Failed to update WhatsApp config' },
          { status: 500 }
        );
      }
    } else {
      const auditUserId = account.owner_user_id ?? userId;
      const { error: insErr } = await admin.from('whatsapp_config').insert({
        account_id: accountId,
        user_id: auditUserId,
        ...rowData,
      });
      if (insErr) {
        console.error('[super-admin/whatsapp POST] insert error:', insErr);
        return NextResponse.json(
          { error: 'Failed to save WhatsApp config' },
          { status: 500 }
        );
      }
    }

    if (wabaId && !registrationError) {
      try {
        const dryRunTemplates =
          process.env.WHATSAPP_TEMPLATES_DRY_RUN === 'true' ||
          process.env.WHATSAPP_TEMPLATES_DRY_RUN === '1';
        await provisionTemplatesAfterConnect({
          supabase: admin,
          accountId,
          userId: account.owner_user_id ?? userId,
          wabaId,
          accessToken: accessTokenPlain,
          dryRun: dryRunTemplates,
        });
      } catch (syncErr) {
        console.warn(
          '[super-admin/whatsapp POST] template sync warning:',
          syncErr
        );
      }
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'whatsapp.provisioned',
      targetAccountId: accountId,
      targetEntity: 'whatsapp_config',
      targetId: phoneNumberId,
      metadata: {
        phone_number_id: phoneNumberId,
        waba_id: wabaId,
        registered: registeredAt != null && !registrationError,
        mirror_inbound_media: mirrorInboundMedia,
      },
      request,
    });

    return NextResponse.json({
      success: !registrationError,
      registered: registeredAt != null && !registrationError,
      registration_error: registrationError,
      meta: registrationMeta,
      phone_info: phoneInfo,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * PATCH /api/super-admin/whatsapp/[accountId]
 *
 * Toggle `mirror_inbound_media` without requiring token re-entry.
 */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();
    const { accountId } = await params;

    const body = (await request.json().catch(() => null)) as {
      mirror_inbound_media?: unknown;
    } | null;

    if (typeof body?.mirror_inbound_media !== 'boolean') {
      return NextResponse.json(
        { error: 'mirror_inbound_media boolean is required' },
        { status: 400 }
      );
    }

    const { data, error } = await admin
      .from('whatsapp_config')
      .update({ mirror_inbound_media: body.mirror_inbound_media })
      .eq('account_id', accountId)
      .select('id, mirror_inbound_media')
      .maybeSingle();

    if (error) {
      console.error('[super-admin/whatsapp PATCH] error:', error);
      return NextResponse.json(
        { error: 'Failed to update media setting' },
        { status: 500 }
      );
    }
    if (!data) {
      return NextResponse.json(
        { error: 'WhatsApp config not found' },
        { status: 404 }
      );
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'whatsapp.updated',
      targetAccountId: accountId,
      targetEntity: 'whatsapp_config',
      targetId: data.id,
      metadata: { mirror_inbound_media: body.mirror_inbound_media },
      request,
    });

    return NextResponse.json({ success: true, config: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * DELETE /api/super-admin/whatsapp/[accountId]
 *
 * Remove a workspace's WhatsApp config row.
 */
export async function DELETE(request: Request, { params }: Params) {
  try {
    const { admin, userId, email } = await requireSuperAdmin();
    const { accountId } = await params;

    const { error } = await admin
      .from('whatsapp_config')
      .delete()
      .eq('account_id', accountId);

    if (error) {
      console.error('[super-admin/whatsapp DELETE] error:', error);
      return NextResponse.json(
        { error: 'Failed to delete WhatsApp config' },
        { status: 500 }
      );
    }

    await recordSuperAdminAudit({
      admin,
      operatorUserId: userId,
      operatorEmail: email,
      action: 'whatsapp.reset',
      targetAccountId: accountId,
      targetEntity: 'whatsapp_config',
      targetId: accountId,
      request,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
