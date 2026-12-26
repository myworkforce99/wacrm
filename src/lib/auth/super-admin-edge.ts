// ============================================================
// Edge-safe Super Admin email allowlist helpers.
//
// Imported by `src/middleware.ts` (Edge runtime) and
// `src/lib/auth/super-admin.ts` (Node server). Keep free of
// `next/headers` or Node-only imports.
// ============================================================

export function parseSuperAdminEmails(): Set<string> {
  const raw = process.env.SUPER_ADMIN_EMAILS ?? '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isSuperAdminEmail(
  email: string | null | undefined,
  emailConfirmedAt: string | null | undefined
): boolean {
  if (!email || !emailConfirmedAt) return false;
  const allowlist = parseSuperAdminEmails();
  if (allowlist.size === 0) return false;
  return allowlist.has(email.trim().toLowerCase());
}
