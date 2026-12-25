import { encrypt } from '@/lib/whatsapp/encryption';
import { PLATFORM_SECRET_KEYS, type PlatformSecretsMap } from './config';

/**
 * Encrypt a partial/full map of platform secrets into an AES-256-GCM
 * JSON envelope for `platform_settings.secrets_enc`.
 */
export function encryptPlatformSecrets(
  secrets: PlatformSecretsMap
): string | null {
  const normalized: PlatformSecretsMap = {};
  for (const key of PLATFORM_SECRET_KEYS) {
    const raw = secrets[key];
    const val = typeof raw === 'string' ? raw.trim() : '';
    if (val) normalized[key] = val;
  }
  if (Object.keys(normalized).length === 0) {
    return null;
  }
  return encrypt(JSON.stringify(normalized));
}
