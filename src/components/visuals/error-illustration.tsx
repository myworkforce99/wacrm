'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type ErrorIllustrationVariant =
  | 'offline'
  | 'reset-expired'
  | 'generic-error'
  | 'not-found'
  | 'invite-invalid';

interface ErrorIllustrationProps {
  variant: ErrorIllustrationVariant;
  className?: string;
}

const EXTERNAL_KEY_BY_VARIANT: Partial<
  Record<ErrorIllustrationVariant, string>
> = {
  offline: 'error-offline-and-reset:offline',
  'reset-expired': 'error-offline-and-reset:reset-expired',
};

/**
 * Status & error-page inline vector illustrations (`/offline`, expired reset link,
 * dashboard error boundary, and 404 screen).
 */
export function ErrorIllustration({
  variant,
  className,
}: ErrorIllustrationProps) {
  const { visualSet } = useVisualSet();
  const externalKey = EXTERNAL_KEY_BY_VARIANT[variant];

  if (visualSet === 'external' && externalKey) {
    return (
      <ExternalSvg
        slotKey={externalKey}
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
        'mx-auto h-24 w-auto select-none motion-reduce:transition-none md:h-32',
        className
      )}
    >
      {variant === 'offline' && (
        <>
          <circle cx="100" cy="70" r="54" fill="var(--primary-soft)" />
          <path
            d="M28 118h144"
            stroke="var(--border)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect
              x="44"
              y="72"
              width="34"
              height="46"
              rx="6"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <rect
              x="82"
              y="56"
              width="42"
              height="62"
              rx="7"
              fill="var(--primary-soft)"
              stroke="var(--primary)"
              strokeOpacity="0.6"
            />
            <rect
              x="128"
              y="68"
              width="30"
              height="50"
              rx="6"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M54 86h14M54 98h14M93 74h20M93 88h20M93 102h20M137 84h12M137 96h12"
              stroke="var(--muted-foreground)"
              strokeOpacity="0.35"
            />
            <circle
              cx="103"
              cy="48"
              r="22"
              fill="var(--card)"
              stroke="var(--supporting)"
            />
            <path
              d="M89 45c8-8 20-8 28 0M94 52c5-5 13-5 18 0"
              stroke="var(--supporting)"
            />
            <circle cx="103" cy="58" r="2.2" fill="var(--supporting)" />
            <path d="M86 64l34-34" stroke="var(--sla-critical)" />
          </g>
        </>
      )}

      {variant === 'reset-expired' && (
        <>
          <circle cx="100" cy="70" r="52" fill="var(--primary-soft)" />
          <path
            d="M32 118h136"
            stroke="var(--border)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M82 54V42a18 18 0 0 1 36 0v12" stroke="var(--primary)" />
            <rect
              x="64"
              y="54"
              width="72"
              height="56"
              rx="12"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M86 86H75a10 10 0 0 1 0-20h9M114 86h11a10 10 0 0 0 0-20h-9"
              stroke="var(--supporting)"
            />
            <path d="M96 68l8 16" stroke="var(--sla-critical)" />
            <circle
              cx="134"
              cy="52"
              r="11"
              fill="var(--card)"
              stroke="var(--accent-amber)"
            />
            <circle cx="134" cy="52" r="7" fill="var(--accent-amber-soft-2)" />
            <path d="M134 48.5v3.5l2 1.5" stroke="var(--accent-amber)" />
          </g>
        </>
      )}

      {variant === 'generic-error' && (
        <>
          <circle cx="100" cy="70" r="54" fill="var(--primary-soft)" />
          <path
            d="M28 118h144"
            stroke="var(--border)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect
              x="44"
              y="36"
              width="112"
              height="76"
              rx="12"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path d="M44 54h112" stroke="var(--border)" />
            <circle cx="57" cy="45" r="2.5" fill="var(--sla-critical)" />
            <circle cx="66" cy="45" r="2.5" fill="var(--accent-amber)" />
            <circle cx="75" cy="45" r="2.5" fill="var(--supporting)" />
            <path
              d="M100 64l18 32H82l18-32Z"
              fill="var(--accent-amber-soft-2)"
              stroke="var(--accent-amber)"
            />
            <path d="M100 74v8M100 87h.01" stroke="var(--accent-amber)" />
            <circle
              cx="148"
              cy="96"
              r="12"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path d="M144 96a4 4 0 1 1 1.5 3.1" stroke="var(--primary)" />
          </g>
        </>
      )}

      {variant === 'not-found' && (
        <>
          <circle cx="100" cy="70" r="54" fill="var(--supporting-soft)" />
          <path
            d="M28 118h144"
            stroke="var(--border)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path
              d="M52 96l22-36h56l18 36H52Z"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M72 78h60M98 60l-6 36"
              stroke="var(--primary)"
              strokeOpacity="0.35"
              strokeDasharray="4 4"
            />
            <path
              d="M116 32c-10 0-18 8-18 18 0 13 18 28 18 28s18-15 18-28c0-10-8-18-18-18Z"
              fill="var(--primary-soft-2)"
              stroke="var(--primary)"
            />
            <path
              d="M112.5 47a3.5 3.5 0 1 1 5.5 2.9c-1.3.9-2 1.7-2 3.1M116 57h.01"
              stroke="var(--primary)"
            />
            <circle
              cx="66"
              cy="52"
              r="12"
              fill="var(--card)"
              stroke="var(--supporting)"
            />
            <path d="M62 52h8M66 48v8" stroke="var(--supporting)" />
          </g>
        </>
      )}

      {variant === 'invite-invalid' && (
        <>
          <circle cx="100" cy="70" r="54" fill="var(--primary-soft)" />
          <path
            d="M28 118h144"
            stroke="var(--border)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path
              d="M46 56l54-26 54 26v46a10 10 0 0 1-10 10H56a10 10 0 0 1-10-10V56Z"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path d="M46 58l54 32 54-32" stroke="var(--primary)" />
            <circle
              cx="142"
              cy="44"
              r="14"
              fill="var(--card)"
              stroke="var(--sla-critical)"
            />
            <circle
              cx="142"
              cy="44"
              r="9"
              fill="var(--sla-critical)"
              fillOpacity="0.16"
            />
            <path
              d="M137 39l10 10M147 39l-10 10"
              stroke="var(--sla-critical)"
            />
          </g>
        </>
      )}
    </svg>
  );
}
