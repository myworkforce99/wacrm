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
      <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="18" cy="13" r="5" stroke="currentColor" />
        <path d="M 9 27 C 10.5 21.5 25.5 21.5 27 27" stroke="currentColor" />
      </g>
    </svg>
  );
}
