'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type PropertyPlaceholderType =
  'apartment' | 'penthouse' | 'villa' | 'plot';

interface PropertyPlaceholderProps {
  propertyType?: string | null;
  className?: string;
}

function normalizePropertyType(raw?: string | null): PropertyPlaceholderType {
  const val = (raw ?? '').toLowerCase();
  if (val.includes('penthouse')) return 'penthouse';
  if (val.includes('villa') || val.includes('bungalow')) return 'villa';
  if (val.includes('plot') || val.includes('land')) return 'plot';
  return 'apartment';
}

/**
 * Architectural vector placeholder for PropertyCard media slots when a
 * listing has no uploaded photo. Keeps top corners open for status & price pills.
 */
export function PropertyPlaceholder({
  propertyType,
  className,
}: PropertyPlaceholderProps) {
  const { visualSet } = useVisualSet();
  const kind = normalizePropertyType(propertyType);

  if (visualSet === 'external') {
    return (
      <ExternalSvg
        slotKey={`properties-card-placeholder:${kind}`}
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
      viewBox="0 0 360 170"
      fill="none"
      aria-hidden="true"
      className={cn(
        'h-full w-full select-none motion-reduce:transition-none',
        className
      )}
    >
      <g
        id="blueprint-grid"
        stroke="var(--border)"
        strokeOpacity="0.45"
        strokeWidth="1"
      >
        <path d="M 30 0 V 170 M 90 0 V 170 M 150 0 V 170 M 210 0 V 170 M 270 0 V 170 M 330 0 V 170" />
        <path d="M 0 34 H 360 M 0 85 H 360 M 0 136 H 360" />
      </g>

      {kind === 'apartment' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="180"
            cy="96"
            r="56"
            fill="var(--primary)"
            fillOpacity="0.08"
          />
          <path d="M 74 148 H 286" stroke="var(--border)" />
          <rect
            x="108"
            y="64"
            width="48"
            height="84"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path
            d="M 120 82 H 144 M 120 98 H 144 M 120 114 H 144"
            stroke="currentColor"
            strokeOpacity="0.25"
          />
          <rect
            x="148"
            y="34"
            width="66"
            height="114"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
            strokeOpacity="0.7"
          />
          <rect
            x="148"
            y="34"
            width="66"
            height="114"
            rx="10"
            fill="var(--primary)"
            fillOpacity="0.08"
          />
          <path
            d="M 164 56 H 198 M 164 74 H 198 M 164 92 H 198 M 164 110 H 198"
            stroke="var(--primary)"
            strokeOpacity="0.6"
          />
          <rect
            x="171"
            y="124"
            width="20"
            height="24"
            rx="4"
            fill="var(--primary)"
            fillOpacity="0.16"
            stroke="var(--primary)"
          />
          <rect
            x="208"
            y="78"
            width="44"
            height="70"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path
            d="M 220 96 H 240 M 220 112 H 240"
            stroke="currentColor"
            strokeOpacity="0.25"
          />
        </g>
      )}

      {kind === 'penthouse' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="180"
            cy="96"
            r="56"
            fill="var(--primary)"
            fillOpacity="0.08"
          />
          <path d="M 74 148 H 286" stroke="var(--border)" />
          <rect
            x="108"
            y="68"
            width="144"
            height="80"
            rx="10"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <rect
            x="132"
            y="32"
            width="96"
            height="36"
            rx="8"
            fill="var(--card)"
            stroke="var(--primary)"
            strokeOpacity="0.75"
          />
          <rect
            x="132"
            y="32"
            width="96"
            height="36"
            rx="8"
            fill="var(--primary)"
            fillOpacity="0.1"
          />
          <path d="M 102 68 H 258 M 126 32 H 234" stroke="var(--primary)" />
          <rect
            x="148"
            y="42"
            width="64"
            height="18"
            rx="4"
            fill="var(--card)"
            stroke="var(--primary)"
            strokeOpacity="0.55"
          />
          <path
            d="M 126 92 H 168 M 192 92 H 234 M 126 112 H 168 M 192 112 H 234"
            stroke="currentColor"
            strokeOpacity="0.25"
          />
          <circle
            cx="242"
            cy="48"
            r="8"
            fill="var(--primary)"
            fillOpacity="0.18"
            stroke="var(--primary)"
            strokeOpacity="0.6"
          />
        </g>
      )}

      {kind === 'villa' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="180"
            cy="96"
            r="56"
            fill="var(--primary)"
            fillOpacity="0.08"
          />
          <path d="M 68 148 H 292" stroke="var(--border)" />
          <rect
            x="106"
            y="76"
            width="148"
            height="72"
            rx="10"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path
            d="M 96 78 L 154 42 L 212 78"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M 96 78 L 154 42 L 212 78 Z"
            fill="var(--primary)"
            fillOpacity="0.12"
          />
          <rect
            x="136"
            y="102"
            width="36"
            height="46"
            rx="6"
            fill="var(--primary)"
            fillOpacity="0.14"
            stroke="var(--primary)"
          />
          <rect
            x="196"
            y="96"
            width="38"
            height="28"
            rx="6"
            fill="var(--muted)"
            stroke="var(--border)"
          />
          <circle
            cx="268"
            cy="120"
            r="14"
            fill="var(--primary)"
            fillOpacity="0.14"
            stroke="var(--border)"
          />
          <path d="M 268 124 V 148" stroke="var(--border)" />
        </g>
      )}

      {kind === 'plot' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="180"
            cy="96"
            r="56"
            fill="var(--primary)"
            fillOpacity="0.08"
          />
          <path
            d="M 92 136 L 136 86 H 244 L 268 136 H 92 Z"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path
            d="M 92 136 L 136 86 H 244 L 268 136 H 92 Z"
            fill="var(--primary)"
            fillOpacity="0.08"
          />
          <path
            d="M 114 111 H 256 M 180 86 V 136"
            stroke="var(--border)"
            strokeDasharray="4 4"
          />
          <path
            d="M 180 40 C 165 40 153 52 153 67 C 153 88 180 112 180 112 C 180 112 207 88 207 67 C 207 52 195 40 180 40 Z"
            fill="var(--card)"
          />
          <path
            d="M 180 40 C 165 40 153 52 153 67 C 153 88 180 112 180 112 C 180 112 207 88 207 67 C 207 52 195 40 180 40 Z"
            fill="var(--primary)"
            fillOpacity="0.16"
            stroke="var(--primary)"
          />
          <circle
            cx="180"
            cy="67"
            r="8"
            fill="var(--card)"
            stroke="var(--primary)"
          />
        </g>
      )}
    </svg>
  );
}
