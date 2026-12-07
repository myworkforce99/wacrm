import * as React from 'react';
import { cn } from '@/lib/utils';

export type SpotIllustrationVariant = 'overdue-alert';

interface SpotIllustrationProps {
  variant: SpotIllustrationVariant;
  className?: string;
}

/**
 * Compact 48-56px spot illustration for alert badges and callout headers.
 */
export function SpotIllustration({
  variant,
  className,
}: SpotIllustrationProps) {
  if (variant !== 'overdue-alert') return null;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 56 56"
      fill="none"
      aria-hidden="true"
      className={cn(
        'h-12 w-12 shrink-0 select-none sm:h-14 sm:w-14',
        className
      )}
    >
      <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle
          cx="28"
          cy="28"
          r="24"
          fill="var(--sla-warning)"
          fillOpacity="0.12"
        />
        <circle
          cx="26"
          cy="30"
          r="16"
          fill="var(--card)"
          stroke="var(--border)"
        />
        <path d="M 26 21 V 30 L 32 34" stroke="var(--sla-critical)" />
        <circle
          cx="42"
          cy="16"
          r="7"
          fill="var(--sla-critical)"
          fillOpacity="0.18"
          stroke="var(--sla-critical)"
        />
        <path d="M 42 13 V 16 M 42 19 H 42.01" stroke="var(--sla-critical)" />
      </g>
    </svg>
  );
}
