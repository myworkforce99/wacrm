import * as React from 'react';
import { cn } from '@/lib/utils';

export type CardBackdropMotif =
  | 'active-leads'
  | 'site-visits'
  | 'action-items'
  | 'new-contacts'
  | 'open-deals'
  | 'messages-sent';

interface CardBackdropProps {
  motif: CardBackdropMotif;
  className?: string;
}

/**
 * Low-opacity corner watermark rendered inside KPI cards (`pointer-events-none`).
 * Always stays bottom-right and muted so primary metrics remain crisp.
 */
export function CardBackdrop({ motif, className }: CardBackdropProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 96"
      fill="none"
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute right-2 bottom-1 hidden h-16 w-20 select-none sm:block',
        className
      )}
    >
      {motif === 'active-leads' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M 30 22 H 84 A 12 12 0 0 1 96 34 V 58 A 12 12 0 0 1 84 70 H 46 L 26 82 L 31 70 A 12 12 0 0 1 18 58 V 34 A 12 12 0 0 1 30 22 Z"
            fill="var(--primary)"
            fillOpacity="0.1"
            stroke="var(--primary)"
            strokeOpacity="0.28"
          />
          <path
            d="M 38 42 H 76 M 38 54 H 62"
            stroke="var(--primary)"
            strokeOpacity="0.32"
          />
        </g>
      )}

      {motif === 'site-visits' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="26"
            y="24"
            width="68"
            height="58"
            rx="10"
            fill="var(--primary)"
            fillOpacity="0.08"
            stroke="var(--primary)"
            strokeOpacity="0.26"
          />
          <path
            d="M 26 42 H 94 M 44 16 V 28 M 76 16 V 28"
            stroke="var(--primary)"
            strokeOpacity="0.28"
          />
          <path
            d="M 60 48 C 52 48 46 54 46 61 C 46 70 60 80 60 80 C 60 80 74 70 74 61 C 74 54 68 48 60 48 Z"
            fill="var(--primary)"
            fillOpacity="0.14"
            stroke="var(--primary)"
            strokeOpacity="0.32"
          />
          <circle
            cx="60"
            cy="61"
            r="4"
            fill="var(--primary)"
            fillOpacity="0.35"
          />
        </g>
      )}

      {motif === 'action-items' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="62"
            cy="52"
            r="32"
            fill="var(--primary)"
            fillOpacity="0.08"
            stroke="var(--primary)"
            strokeOpacity="0.26"
          />
          <path
            d="M 62 34 V 52 L 76 60"
            stroke="var(--primary)"
            strokeOpacity="0.34"
          />
          <circle
            cx="88"
            cy="28"
            r="7"
            fill="var(--sla-warning)"
            fillOpacity="0.22"
            stroke="var(--sla-warning)"
            strokeOpacity="0.4"
          />
        </g>
      )}

      {motif === 'new-contacts' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="24"
            y="22"
            width="72"
            height="58"
            rx="10"
            fill="var(--primary)"
            fillOpacity="0.08"
            stroke="var(--primary)"
            strokeOpacity="0.26"
          />
          <circle
            cx="54"
            cy="44"
            r="9"
            stroke="var(--primary)"
            strokeOpacity="0.32"
          />
          <path
            d="M 40 68 C 42 59 66 59 68 68"
            stroke="var(--primary)"
            strokeOpacity="0.32"
          />
          <path
            d="M 78 36 V 50 M 71 43 H 85"
            stroke="var(--primary)"
            strokeOpacity="0.36"
          />
        </g>
      )}

      {motif === 'open-deals' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="28"
            y="20"
            width="38"
            height="62"
            rx="8"
            fill="var(--primary)"
            fillOpacity="0.08"
            stroke="var(--primary)"
            strokeOpacity="0.26"
          />
          <path
            d="M 38 36 H 56 M 38 48 H 56 M 38 60 H 56"
            stroke="var(--primary)"
            strokeOpacity="0.28"
          />
          <circle
            cx="76"
            cy="58"
            r="20"
            fill="var(--primary)"
            fillOpacity="0.12"
            stroke="var(--primary)"
            strokeOpacity="0.32"
          />
          <path
            d="M 69 49 H 83 M 69 55 H 83 M 72 49 C 78 49 79 58 72 58 L 82 68"
            stroke="var(--primary)"
            strokeOpacity="0.4"
          />
        </g>
      )}

      {motif === 'messages-sent' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M 24 52 L 94 24 L 74 78 L 58 60 L 24 52 Z"
            fill="var(--primary)"
            fillOpacity="0.1"
            stroke="var(--primary)"
            strokeOpacity="0.3"
          />
          <path
            d="M 94 24 L 58 60"
            stroke="var(--primary)"
            strokeOpacity="0.3"
          />
        </g>
      )}
    </svg>
  );
}
