// ============================================================
// Configuration — read once at startup from the environment.
//
// Supports `PROPFLOW_*` env vars (with legacy `WACRM_*` fallback).
// By default the server is READ-ONLY, so an MCP client can never see
// a tool that mutates data or sends a message unless the operator
// turns it on deliberately.
// ============================================================

export interface Config {
  baseUrl: string;
  apiKey: string;
  enableWrites: boolean;
  enableBroadcasts: boolean;
}

function truthy(value: string | undefined): boolean {
  if (!value) return false;
  const v = value.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

export function loadConfig(): Config {
  const baseUrlRaw = (
    process.env.PROPFLOW_BASE_URL || process.env.WACRM_BASE_URL
  )?.trim();
  const apiKey = (
    process.env.PROPFLOW_API_KEY || process.env.WACRM_API_KEY
  )?.trim();

  const missing: string[] = [];
  if (!baseUrlRaw) missing.push('PROPFLOW_BASE_URL');
  if (!apiKey) missing.push('PROPFLOW_API_KEY');
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        `Set PROPFLOW_BASE_URL to your workspace URL (e.g. https://app.example.com) ` +
        `and PROPFLOW_API_KEY to a Pro API key from Settings → Developer / API.`
    );
  }

  // Normalise: strip a trailing slash so path joins are predictable.
  const baseUrl = baseUrlRaw!.replace(/\/+$/, '');
  if (!/^https?:\/\//.test(baseUrl)) {
    throw new Error(
      `PROPFLOW_BASE_URL must start with http:// or https:// (got "${baseUrl}").`
    );
  }

  const enableWrites = truthy(
    process.env.PROPFLOW_ENABLE_WRITES ?? process.env.WACRM_ENABLE_WRITES
  );
  const enableBroadcasts = truthy(
    process.env.PROPFLOW_ENABLE_BROADCASTS ??
      process.env.WACRM_ENABLE_BROADCASTS
  );

  if (enableBroadcasts && !enableWrites) {
    throw new Error(
      'PROPFLOW_ENABLE_BROADCASTS requires PROPFLOW_ENABLE_WRITES to also be set.'
    );
  }

  return {
    baseUrl,
    apiKey: apiKey!,
    enableWrites,
    enableBroadcasts,
  };
}
