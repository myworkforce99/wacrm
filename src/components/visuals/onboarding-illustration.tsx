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
        'h-24 w-auto select-none motion-reduce:transition-none md:h-32',
        className
      )}
    >
      {variant === 'contacts-import' && (
        <>
          <g id="import-backdrop">
            <circle
              cx="120"
              cy="92"
              r="64"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 38 148 H 202"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="csv-sheet"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="46"
              y="42"
              width="76"
              height="96"
              rx="10"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 60 64 H 108 M 60 82 H 108 M 60 100 H 108 M 60 118 H 92"
              stroke="currentColor"
              strokeOpacity="0.3"
            />
            <path d="M 80 64 V 118" stroke="var(--border)" />
          </g>
          <g
            id="flow-arrow"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 118 90 H 146"
              stroke="var(--primary)"
              strokeDasharray="4 4"
            />
            <path d="M 140 84 L 146 90 L 140 96" stroke="var(--primary)" />
          </g>
          <g
            id="lead-cards"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="138"
              y="48"
              width="60"
              height="42"
              rx="8"
              fill="var(--card)"
              stroke="var(--primary)"
              strokeOpacity="0.65"
            />
            <circle
              cx="154"
              cy="64"
              r="6"
              fill="var(--primary)"
              fillOpacity="0.16"
              stroke="var(--primary)"
            />
            <path
              d="M 166 64 H 188 M 150 78 H 182"
              stroke="var(--primary)"
              strokeOpacity="0.65"
            />
            <rect
              x="138"
              y="98"
              width="60"
              height="42"
              rx="8"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <circle
              cx="154"
              cy="114"
              r="6"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <path
              d="M 166 114 H 188 M 150 128 H 182"
              stroke="currentColor"
              strokeOpacity="0.3"
            />
            <circle
              cx="192"
              cy="48"
              r="10"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path d="M 188 48 L 191 51 L 197 45" stroke="var(--primary)" />
          </g>
        </>
      )}

      {variant === 'whatsapp-connect' && (
        <>
          <g id="onboarding-backdrop">
            <circle
              cx="110"
              cy="66"
              r="52"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 24 114 H 196"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="phone-device"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="34"
              y="24"
              width="46"
              height="82"
              rx="10"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path d="M 50 32 H 64" stroke="currentColor" strokeOpacity="0.3" />
            <circle
              cx="57"
              cy="62"
              r="12"
              fill="var(--sla-good)"
              fillOpacity="0.16"
              stroke="var(--sla-good)"
            />
            <path d="M 52 62 L 56 66 L 63 58" stroke="var(--sla-good)" />
          </g>
          <g
            id="webhook-signal"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 86 62 H 126"
              stroke="var(--primary)"
              strokeDasharray="4 4"
            />
            <circle
              cx="106"
              cy="62"
              r="8"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path d="M 103 62 H 109" stroke="var(--primary)" />
          </g>
          <g
            id="crm-desk-card"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="130"
              y="28"
              width="56"
              height="72"
              rx="10"
              fill="var(--card)"
              stroke="var(--primary)"
              strokeOpacity="0.65"
            />
            <rect
              x="130"
              y="28"
              width="56"
              height="72"
              rx="10"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 144 52 L 158 40 L 172 52 V 68 H 144 V 52 Z"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M 142 82 H 174"
              stroke="var(--primary)"
              strokeOpacity="0.6"
            />
          </g>
        </>
      )}
    </svg>
  );
}
