'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

interface ContactAvatarFallbackProps {
  className?: string;
}

/**
 * Abstract silhouette glyph for phone-only contacts whose display name
 * starts with digits (avoids showing a numeric '9' initial in avatars).
 */
export function ContactAvatarFallback({
  className,
}: ContactAvatarFallbackProps) {
  const { visualSet } = useVisualSet();

  if (visualSet === 'external') {
    return (
      <ExternalSvg
        slotKey="contacts-avatar-fallback"
        decorative
        className={cn(
          'h-full w-full select-none motion-reduce:transition-none',
          className
        )}
      />
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={cn(
        'h-5 w-5 select-none motion-reduce:transition-none',
        className
      )}
    >
      <circle
        cx="18"
        cy="18"
        r="16"
        fill="var(--primary-soft)"
        stroke="var(--primary)"
        strokeOpacity="0.25"
        strokeWidth="1.5"
      />
      <g
        stroke="var(--primary)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="17.5" cy="13.5" r="4.2" fill="var(--card)" />
        <path d="M10.5 26.5c1-4.6 13-4.6 14 0" />
      </g>
      <circle
        cx="27.5"
        cy="27"
        r="4.5"
        fill="var(--supporting)"
        stroke="var(--card)"
        strokeWidth="1.5"
      />
    </svg>
  );
}
