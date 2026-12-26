import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_BRAND_CONFIG, type BrandConfig } from '@/lib/brand';

export type ComplianceDocKey = 'privacy' | 'terms' | 'data-deletion';

const DOC_FILES: Record<ComplianceDocKey, string> = {
  privacy: 'PRIVACY_POLICY.md',
  terms: 'TERMS_OF_SERVICE.md',
  'data-deletion': 'DATA_DELETION_INSTRUCTIONS.md',
};

/**
 * Resolve and sanitize a compliance markdown document from
 * `docs/meta-compliance/` so every placeholder, domain, and internal
 * doc link maps to the live commercial SaaS identity and routes.
 */
export function loadComplianceMarkdown(
  key: ComplianceDocKey,
  brand: BrandConfig = DEFAULT_BRAND_CONFIG
): string {
  const filePath = join(
    process.cwd(),
    'docs',
    'meta-compliance',
    DOC_FILES[key]
  );
  const raw = readFileSync(filePath, 'utf8');

  return raw
    .replaceAll('[SmartShift CRM / Your Meta App Name]', brand.appName)
    .replaceAll('SmartShift CRM', brand.appName)
    .replaceAll('[Company / Legal Entity Name]', brand.legalEntity)
    .replaceAll('[Your Registered Company / Entity Name]', brand.legalEntity)
    .replaceAll('[Company Physical Registered Address]', brand.companyAddress)
    .replaceAll(
      '[Full Physical Address, City, State, Postal Code, Country]',
      brand.companyAddress
    )
    .replaceAll('[Company Name]', brand.legalEntity)
    .replaceAll('[COMPANY NAME]', brand.legalEntity.toUpperCase())
    .replaceAll('[privacy@yourdomain.com]', brand.privacyEmail)
    .replaceAll('privacy@[yourdomain.com]', brand.privacyEmail)
    .replaceAll('[support@yourdomain.com]', brand.supportEmail)
    .replaceAll('support@[yourdomain.com]', brand.supportEmail)
    .replaceAll('[legal@yourdomain.com]', brand.legalEmail)
    .replaceAll('legal@[yourdomain.com]', brand.legalEmail)
    .replaceAll('[yourdomain.com]', brand.appDomain)
    .replaceAll('[+91 XX XXXXXXXX]', brand.supportPhone)
    .replaceAll(
      '[Jurisdiction / e.g., India / State of Karnataka / Applicable State]',
      brand.legalJurisdiction
    )
    .replaceAll(
      '[City, State / e.g., Bengaluru, India]',
      brand.legalJurisdiction
    )
    .replaceAll('/api/auth/meta-data-deletion', '/api/meta/data-deletion')
    .replaceAll('/data-deletion/status?id=', '/data-deletion?code=')
    .replaceAll('(PRIVACY_POLICY.md)', `(${brand.privacyPolicyUrl})`)
    .replaceAll('(TERMS_OF_SERVICE.md)', `(${brand.termsOfServiceUrl})`)
    .replaceAll('(DATA_DELETION_INSTRUCTIONS.md)', `(${brand.dataDeletionUrl})`)
    .replaceAll(
      '[User Data Deletion Policy](#)',
      `[User Data Deletion Policy](${brand.dataDeletionUrl})`
    )
    .replaceAll(
      '[Terms of Service](#)',
      `[Terms of Service](${brand.termsOfServiceUrl})`
    );
}
