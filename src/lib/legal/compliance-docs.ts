import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  APP_COMPANY_ADDRESS,
  APP_DOMAIN,
  APP_JURISDICTION,
  APP_LEGAL_EMAIL,
  APP_LEGAL_ENTITY,
  APP_NAME,
  APP_PRIVACY_EMAIL,
  APP_SUPPORT_EMAIL,
  APP_SUPPORT_PHONE,
} from '@/lib/brand';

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
export function loadComplianceMarkdown(key: ComplianceDocKey): string {
  const filePath = join(
    process.cwd(),
    'docs',
    'meta-compliance',
    DOC_FILES[key]
  );
  const raw = readFileSync(filePath, 'utf8');

  return raw
    .replaceAll('[SmartShift CRM / Your Meta App Name]', APP_NAME)
    .replaceAll('SmartShift CRM', APP_NAME)
    .replaceAll('[Company / Legal Entity Name]', APP_LEGAL_ENTITY)
    .replaceAll('[Your Registered Company / Entity Name]', APP_LEGAL_ENTITY)
    .replaceAll('[Company Physical Registered Address]', APP_COMPANY_ADDRESS)
    .replaceAll(
      '[Full Physical Address, City, State, Postal Code, Country]',
      APP_COMPANY_ADDRESS
    )
    .replaceAll('[Company Name]', APP_LEGAL_ENTITY)
    .replaceAll('[COMPANY NAME]', APP_LEGAL_ENTITY.toUpperCase())
    .replaceAll('[privacy@yourdomain.com]', APP_PRIVACY_EMAIL)
    .replaceAll('privacy@[yourdomain.com]', APP_PRIVACY_EMAIL)
    .replaceAll('[support@yourdomain.com]', APP_SUPPORT_EMAIL)
    .replaceAll('support@[yourdomain.com]', APP_SUPPORT_EMAIL)
    .replaceAll('[legal@yourdomain.com]', APP_LEGAL_EMAIL)
    .replaceAll('legal@[yourdomain.com]', APP_LEGAL_EMAIL)
    .replaceAll('[yourdomain.com]', APP_DOMAIN)
    .replaceAll('[+91 XX XXXXXXXX]', APP_SUPPORT_PHONE)
    .replaceAll(
      '[Jurisdiction / e.g., India / State of Karnataka / Applicable State]',
      APP_JURISDICTION
    )
    .replaceAll('[City, State / e.g., Bengaluru, India]', APP_JURISDICTION)
    .replaceAll('/api/auth/meta-data-deletion', '/api/meta/data-deletion')
    .replaceAll('/data-deletion/status?id=', '/data-deletion?code=')
    .replaceAll('(PRIVACY_POLICY.md)', '(/privacy)')
    .replaceAll('(TERMS_OF_SERVICE.md)', '(/terms)')
    .replaceAll('(DATA_DELETION_INSTRUCTIONS.md)', '(/data-deletion)')
    .replaceAll(
      '[User Data Deletion Policy](#)',
      '[User Data Deletion Policy](/data-deletion)'
    )
    .replaceAll('[Terms of Service](#)', '[Terms of Service](/terms)');
}
