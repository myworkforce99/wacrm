'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type ErrorIllustrationVariant = 'offline' | 'reset-expired';

interface ErrorIllustrationProps {
  variant: ErrorIllustrationVariant;
  className?: string;
}

const EXTERNAL_KEY_BY_VARIANT: Record<ErrorIllustrationVariant, string> = {
  offline: 'error-offline-and-reset:offline',
  'reset-expired': 'error-offline-and-reset:reset-expired',
};

/**
 * Status & error-page inline vector illustrations (`/offline`, expired reset link).
 */
export function ErrorIllustration({
  variant,
  className,
}: ErrorIllustrationProps) {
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
      viewBox="0 0 200 140"
      fill="none"
      aria-hidden="true"
      className={cn(
        'h-24 w-auto select-none motion-reduce:transition-none md:h-32',
        className
      )}
    >
      {variant === 'offline' && (
        <>
          <g id="offline-backdrop">
            <circle
              cx="100"
              cy="70"
              r="52"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 32 118 H 168"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="muted-skyline"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="54"
              y="64"
              width="36"
              height="54"
              rx="7"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <rect
              x="96"
              y="48"
              width="48"
              height="70"
              rx="8"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 66 80 H 78 M 66 94 H 78 M 108 68 H 132 M 108 82 H 132 M 108 96 H 132"
              stroke="currentColor"
              strokeOpacity="0.22"
            />
          </g>
          <g
            id="signal-cut"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle
              cx="100"
              cy="54"
              r="24"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 86 52 C 94 44 106 44 114 52 M 91 59 C 96 54 104 54 109 59"
              stroke="var(--primary)"
              strokeOpacity="0.65"
            />
            <circle cx="100" cy="65" r="2" fill="var(--primary)" />
            <path d="M 84 68 L 116 38" stroke="var(--sla-critical)" />
          </g>
        </>
      )}

      {variant === 'reset-expired' && (
        <>
          <g id="expired-backdrop">
            <circle
              cx="100"
              cy="70"
              r="52"
              fill="var(--sla-critical)"
              fillOpacity="0.08"
            />
            <path
              d="M 32 118 H 168"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="broken-key-link"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="48"
              y="48"
              width="44"
              height="44"
              rx="12"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <circle
              cx="70"
              cy="70"
              r="8"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
            <rect
              x="108"
              y="48"
              width="44"
              height="44"
              rx="12"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path d="M 124 70 H 138 M 134 70 V 76" stroke="var(--primary)" />
            <circle
              cx="100"
              cy="70"
              r="14"
              fill="var(--card)"
              stroke="var(--sla-critical)"
            />
            <path
              d="M 95 65 L 105 75 M 105 65 L 95 75"
              stroke="var(--sla-critical)"
            />
          </g>
        </>
      )}
    </svg>
  );
}
