'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type CardBackdropMotif =
  | 'active-leads'
  | 'site-visits'
  | 'action-items'
  | 'new-contacts'
  | 'open-deals'
  | 'messages-sent'
  | 'win-rate'
  | 'response-sla'
  | 'scheduled-posts'
  | 'team-capacity';

const EXTERNAL_KEY_BY_MOTIF: Partial<Record<CardBackdropMotif, string>> = {
  'active-leads': 'dashboard-kpi-backdrops:active-leads',
  'site-visits': 'dashboard-kpi-backdrops:site-visits-today',
  'action-items': 'dashboard-kpi-backdrops:action-items',
  'new-contacts': 'dashboard-kpi-backdrops:new-contacts',
  'open-deals': 'dashboard-kpi-backdrops:open-deals-value',
  'messages-sent': 'dashboard-kpi-backdrops:messages-sent',
};

interface CardBackdropProps {
  motif?: CardBackdropMotif;
  illustration?: React.ReactNode;
  className?: string;
}

/**
 * Low-opacity corner watermark rendered inside KPI cards (`pointer-events-none`).
 * Hidden under `768px` (`hidden md:block`) so compact mobile cards never cramp.
 */
export function CardBackdrop({
  motif,
  illustration,
  className,
}: CardBackdropProps) {
  const { visualSet } = useVisualSet();

  if (illustration) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute top-1/2 right-3 hidden h-16 w-20 -translate-y-1/2 opacity-75 select-none motion-reduce:transition-none sm:h-[72px] sm:w-[88px] md:block',
          className
        )}
      >
        {illustration}
      </div>
    );
  }

  if (!motif) return null;

  const externalKey = EXTERNAL_KEY_BY_MOTIF[motif];
  if (visualSet === 'external' && externalKey) {
    return (
      <ExternalSvg
        slotKey={externalKey}
        decorative
        className={cn(
          'pointer-events-none absolute top-1/2 right-3 hidden h-16 w-20 -translate-y-1/2 opacity-75 select-none motion-reduce:transition-none sm:h-[72px] sm:w-[88px] md:block',
          className
        )}
      />
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 96"
      fill="none"
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute top-1/2 right-3 hidden h-16 w-20 -translate-y-1/2 opacity-95 select-none motion-reduce:transition-none sm:h-[72px] sm:w-[88px] md:block',
        className
      )}
    >
      {motif === 'active-leads' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M36 22h52a10 10 0 0 1 10 10v24a10 10 0 0 1-10 10H56L40 76V66h-4a10 10 0 0 1-10-10V32a10 10 0 0 1 10-10Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <path
            d="M62 40h42a8 8 0 0 1 8 8v22a8 8 0 0 1-8 8h-6v9l-12-9H62a8 8 0 0 1-8-8V48a8 8 0 0 1 8-8Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
            strokeOpacity="0.75"
          />
          <path
            d="M68 55h28M68 65h18"
            stroke="var(--supporting)"
            strokeOpacity="0.8"
          />
        </g>
      )}

      {motif === 'site-visits' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="32"
            y="24"
            width="64"
            height="58"
            rx="10"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <path
            d="M32 42h64M48 18v10M80 18v10"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <path
            d="M86 44c-8 0-14 6-14 13.5 0 10 14 22.5 14 22.5s14-12.5 14-22.5C100 50 94 44 86 44Z"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
            strokeOpacity="0.8"
          />
          <circle
            cx="86"
            cy="57"
            r="4"
            fill="var(--card)"
            stroke="var(--accent-amber)"
            strokeOpacity="0.85"
          />
        </g>
      )}

      {motif === 'action-items' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="72"
            cy="54"
            r="28"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
            strokeOpacity="0.62"
          />
          <path
            d="M72 54V32a22 22 0 0 1 22 22H72Z"
            fill="var(--accent-amber-soft-2)"
          />
          <path
            d="M72 37v17l13 7"
            stroke="var(--primary)"
            strokeOpacity="0.75"
          />
          <circle
            cx="98"
            cy="28"
            r="8"
            fill="var(--sla-critical)"
            fillOpacity="0.28"
            stroke="var(--sla-critical)"
            strokeOpacity="0.75"
          />
        </g>
      )}

      {motif === 'new-contacts' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="30"
            y="24"
            width="74"
            height="56"
            rx="10"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <circle
            cx="56"
            cy="46"
            r="8.5"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
            strokeOpacity="0.75"
          />
          <path
            d="M42 68c2-8 26-8 28 0"
            stroke="var(--supporting)"
            strokeOpacity="0.75"
          />
          <path
            d="M78 44h16M78 55h14M78 66h10"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
        </g>
      )}

      {motif === 'open-deals' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="34"
            y="22"
            width="38"
            height="62"
            rx="8"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
            strokeOpacity="0.62"
          />
          <path
            d="M44 36h18M44 48h18M44 60h18"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <circle
            cx="84"
            cy="58"
            r="20"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
            strokeOpacity="0.75"
          />
          <path
            d="M77 50h14M77 55.5h14M80 50c5.5 0 6.5 9 0 9l9.5 9"
            stroke="var(--supporting)"
            strokeOpacity="0.85"
          />
        </g>
      )}

      {motif === 'messages-sent' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M28 72c8-18 24-30 44-34"
            stroke="var(--primary)"
            strokeOpacity="0.6"
            strokeDasharray="4 5"
          />
          <path
            d="M48 48l54-22-14 48-18-16-22-10Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
            strokeOpacity="0.78"
          />
          <path
            d="M102 26L70 58v12l9-9"
            stroke="var(--primary)"
            strokeOpacity="0.7"
          />
        </g>
      )}

      {motif === 'win-rate' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M44 26h44v16a22 22 0 0 1-44 0V26Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
            strokeOpacity="0.75"
          />
          <path
            d="M66 64v14M52 78h28"
            stroke="var(--supporting)"
            strokeOpacity="0.75"
          />
          <path
            d="M44 32H34a6 6 0 0 0 0 12h10M88 32h10a6 6 0 0 1 0 12H88"
            stroke="var(--accent-amber)"
            strokeOpacity="0.8"
          />
        </g>
      )}

      {motif === 'response-sla' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="72"
            cy="52"
            r="26"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <path
            d="M72 36v16l12 8"
            stroke="var(--supporting)"
            strokeOpacity="0.85"
          />
          <path
            d="M34 52h10M28 64h14"
            stroke="var(--primary)"
            strokeOpacity="0.6"
          />
        </g>
      )}

      {motif === 'scheduled-posts' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="34"
            y="24"
            width="64"
            height="56"
            rx="10"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <rect
            x="44"
            y="36"
            width="20"
            height="18"
            rx="4"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
            strokeOpacity="0.75"
          />
          <path
            d="M70 40h18M70 50h14M44 64h44"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
        </g>
      )}

      {motif === 'team-capacity' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle
            cx="54"
            cy="44"
            r="10"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
            strokeOpacity="0.68"
          />
          <path
            d="M38 72c2-10 30-10 32 0"
            stroke="var(--primary)"
            strokeOpacity="0.68"
          />
          <circle
            cx="84"
            cy="48"
            r="8"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
            strokeOpacity="0.75"
          />
          <path
            d="M72 72c2-8 22-8 24 0"
            stroke="var(--supporting)"
            strokeOpacity="0.75"
          />
        </g>
      )}
    </svg>
  );
}
