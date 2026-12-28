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
        stroke="var(--primary)"
        strokeOpacity="0.12"
        strokeWidth="1"
      >
        <path d="M56 36h248M56 74h248M56 112h248M100 32v116M180 32v116M260 32v116" />
      </g>

      {kind === 'apartment' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="180" cy="96" r="58" fill="var(--primary-soft)" />
          <path d="M52 148h256" stroke="var(--border)" />
          <rect
            x="98"
            y="72"
            width="46"
            height="76"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path
            d="M110 90h22M110 106h22M110 122h22"
            stroke="var(--supporting)"
            strokeOpacity="0.65"
          />
          <rect
            x="144"
            y="34"
            width="72"
            height="114"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <rect
            x="144"
            y="34"
            width="72"
            height="114"
            rx="10"
            fill="var(--primary-soft)"
          />
          <path d="M158 34V24h44v10" stroke="var(--primary)" />
          <path
            d="M160 56h40M160 74h40M160 92h40M160 110h40"
            stroke="var(--primary)"
            strokeOpacity="0.7"
          />
          <rect
            x="168"
            y="124"
            width="24"
            height="24"
            rx="4"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <rect
            x="216"
            y="84"
            width="46"
            height="64"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path
            d="M228 102h22M228 118h22"
            stroke="var(--supporting)"
            strokeOpacity="0.65"
          />
          <circle
            cx="248"
            cy="52"
            r="10"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
        </g>
      )}

      {kind === 'penthouse' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="180" cy="96" r="58" fill="var(--primary-soft)" />
          <path d="M52 148h256" stroke="var(--border)" />
          <rect
            x="96"
            y="80"
            width="168"
            height="68"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <rect
            x="124"
            y="44"
            width="112"
            height="36"
            rx="8"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <path d="M110 44h140" stroke="var(--supporting)" />
          <path
            d="M150 44v36M180 44v36M210 44v36"
            stroke="var(--supporting)"
            strokeOpacity="0.6"
          />
          <rect
            x="118"
            y="98"
            width="50"
            height="24"
            rx="4"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <rect
            x="192"
            y="98"
            width="50"
            height="24"
            rx="4"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <circle
            cx="108"
            cy="68"
            r="7"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <circle
            cx="252"
            cy="68"
            r="7"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {kind === 'villa' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="180" cy="96" r="58" fill="var(--supporting-soft)" />
          <path d="M52 148h256" stroke="var(--border)" />
          <rect
            x="104"
            y="82"
            width="152"
            height="66"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M92 84l88-46 88 46H92Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <path
            d="M162 148v-32a18 18 0 0 1 36 0v32h-36Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <rect
            x="120"
            y="102"
            width="28"
            height="24"
            rx="4"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <rect
            x="212"
            y="102"
            width="28"
            height="24"
            rx="4"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <circle
            cx="78"
            cy="120"
            r="13"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M78 133v15" stroke="var(--supporting)" />
          <circle
            cx="282"
            cy="124"
            r="10"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M282 134v14" stroke="var(--supporting)" />
        </g>
      )}

      {kind === 'plot' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="180" cy="96" r="58" fill="var(--supporting-soft)" />
          <path
            d="M84 142l42-48h108l42 48H84Z"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <path
            d="M105 118h150M156 94l-12 48M204 94l12 48"
            stroke="var(--supporting)"
            strokeOpacity="0.45"
            strokeDasharray="4 4"
          />
          <circle cx="126" cy="94" r="4" fill="var(--supporting)" />
          <circle cx="234" cy="94" r="4" fill="var(--supporting)" />
          <circle cx="84" cy="142" r="4" fill="var(--supporting)" />
          <circle cx="276" cy="142" r="4" fill="var(--supporting)" />
          <path
            d="M180 34c-15.5 0-28 12.5-28 28 0 21 28 48 28 48s28-27 28-48c0-15.5-12.5-28-28-28Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <circle
            cx="180"
            cy="62"
            r="9"
            fill="var(--card)"
            stroke="var(--primary)"
          />
        </g>
      )}
    </svg>
  );
}
