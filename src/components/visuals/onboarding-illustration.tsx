'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type OnboardingIllustrationVariant =
  'contacts-import' | 'whatsapp-connect';

interface OnboardingIllustrationProps {
  variant: OnboardingIllustrationVariant;
  className?: string;
}

const VIEWBOX_BY_VARIANT: Record<OnboardingIllustrationVariant, string> = {
  'contacts-import': '0 0 240 180',
  'whatsapp-connect': '0 0 220 132',
};

const EXTERNAL_KEY_BY_VARIANT: Record<OnboardingIllustrationVariant, string> = {
  'contacts-import': 'contacts-import-dropzone',
  'whatsapp-connect': 'settings-whatsapp-onboarding',
};

/**
 * Step-specific onboarding illustrations for CSV contact import and WhatsApp
 * Embedded Signup setup cards.
 */
export function OnboardingIllustration({
  variant,
  className,
}: OnboardingIllustrationProps) {
  const { visualSet } = useVisualSet();

  if (visualSet === 'external') {
    return (
      <ExternalSvg
        slotKey={EXTERNAL_KEY_BY_VARIANT[variant]}
        decorative
        className={cn(
          'h-24 w-auto select-none motion-reduce:transition-none md:h-32',
          className
        )}
      />
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={VIEWBOX_BY_VARIANT[variant]}
      fill="none"
      aria-hidden="true"
      className={cn(
        'mx-auto h-24 w-auto select-none motion-reduce:transition-none md:h-32',
        className
      )}
    >
      {variant === 'contacts-import' && (
        <>
          <circle cx="120" cy="92" r="68" fill="var(--primary-soft)" />
          <path
            d="M32 150h176"
            stroke="var(--border)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect
              x="28"
              y="36"
              width="74"
              height="98"
              rx="10"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M28 46a10 10 0 0 1 10-10h54a10 10 0 0 1 10 10v14H28V46Z"
              fill="var(--primary-soft)"
            />
            <path
              d="M28 60h74M56 60v74M28 84h74M28 108h74"
              stroke="var(--border)"
            />
            <path
              d="M40 48h28M64 72h26M64 96h22M64 120h20"
              stroke="var(--primary)"
              strokeOpacity="0.65"
            />
            <path
              d="M108 82c10-8 18-8 26 0"
              stroke="var(--supporting)"
              strokeDasharray="4 4"
            />
            <path d="M128 76l6 6-6 6" stroke="var(--supporting)" />
            <rect
              x="140"
              y="32"
              width="74"
              height="44"
              rx="10"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <circle
              cx="158"
              cy="54"
              r="8.5"
              fill="var(--primary-soft-2)"
              stroke="var(--primary)"
            />
            <path
              d="M174 48h28M174 59h20"
              stroke="var(--primary)"
              strokeOpacity="0.7"
            />
            <rect
              x="140"
              y="88"
              width="74"
              height="44"
              rx="10"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <circle
              cx="158"
              cy="110"
              r="8.5"
              fill="var(--supporting-soft)"
              stroke="var(--supporting)"
            />
            <path
              d="M174 104h28M174 115h22"
              stroke="var(--muted-foreground)"
              strokeOpacity="0.45"
            />
            <path
              d="M120 114l16 7v14c0 10-7 17-16 21-9-4-16-11-16-21v-14l16-7Z"
              fill="var(--supporting-soft-2)"
              stroke="var(--supporting)"
            />
            <path d="M113 135l5 5 10-10" stroke="var(--supporting)" />
          </g>
        </>
      )}

      {variant === 'whatsapp-connect' && (
        <>
          <circle cx="110" cy="66" r="56" fill="var(--primary-soft)" />
          <path
            d="M20 114h180"
            stroke="var(--border)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect
              x="24"
              y="18"
              width="48"
              height="94"
              rx="10"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path d="M40 26h16M44 104h8" stroke="var(--border)" />
            <rect
              x="32"
              y="42"
              width="32"
              height="16"
              rx="5"
              fill="var(--supporting-soft-2)"
              stroke="var(--supporting)"
            />
            <rect
              x="32"
              y="66"
              width="24"
              height="14"
              rx="5"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <circle
              cx="68"
              cy="24"
              r="11"
              fill="var(--card)"
              stroke="var(--supporting)"
            />
            <circle cx="68" cy="24" r="7.5" fill="var(--supporting-soft-2)" />
            <path d="M64 24l3 3 5.5-5.5" stroke="var(--supporting)" />
            <path
              d="M78 64h14M132 64h14"
              stroke="var(--primary)"
              strokeDasharray="3 4"
            />
            <circle
              cx="112"
              cy="64"
              r="14"
              fill="var(--card)"
              stroke="var(--accent-amber)"
            />
            <circle cx="112" cy="64" r="9" fill="var(--accent-amber-soft-2)" />
            <path d="M107 64h10M112 59v10" stroke="var(--accent-amber)" />
            <rect
              x="146"
              y="22"
              width="54"
              height="86"
              rx="10"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M156 38h34a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4h-22l-8 6v-6h-4a4 4 0 0 1-4-4V42a4 4 0 0 1 4-4Z"
              fill="var(--primary-soft-2)"
              stroke="var(--primary)"
            />
            <path d="M162 46h22M162 52h14" stroke="var(--primary)" />
            <path
              d="M160 96V82l13-9 13 9v14h-26Z"
              fill="var(--supporting-soft)"
              stroke="var(--supporting)"
            />
          </g>
        </>
      )}
    </svg>
  );
}
