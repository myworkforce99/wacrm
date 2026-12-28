'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type EmptyIllustrationVariant =
  | 'todays-visits'
  | 'conversations-chart'
  | 'response-time'
  | 'agents-playground'
  | 'api-upgrade'
  | 'pending-invitations'
  | 'audit-logs'
  | 'properties-empty'
  | 'site-visits-empty'
  | 'flows-empty'
  | 'automations-empty'
  | 'broadcasts-empty'
  | 'social-accounts-empty'
  | 'social-posts-empty'
  | 'notifications-empty'
  | 'notifications-unread-empty'
  | 'contacts-empty'
  | 'pipelines-empty'
  | 'team-empty'
  | 'inbox-empty'
  | 'activity-empty'
  | 'lead-source-empty'
  | 'recent-leads-empty'
  | 'tasks-empty'
  | 'kanban-stage-empty'
  | 'logs-empty'
  | 'runs-empty'
  | 'recipients-empty'
  | 'templates-empty'
  | 'quick-replies-empty'
  | 'ai-knowledge-empty'
  | 'routing-rules-empty'
  | 'api-keys-empty'
  | 'tags-empty'
  | 'billing-gate'
  | 'invite-pending'
  | 'super-admin-empty';

const VIEWBOX_BY_VARIANT: Record<EmptyIllustrationVariant, string> = {
  'todays-visits': '0 0 240 180',
  'conversations-chart': '0 0 240 160',
  'response-time': '0 0 240 160',
  'agents-playground': '0 0 240 180',
  'api-upgrade': '0 0 240 160',
  'pending-invitations': '0 0 200 120',
  'audit-logs': '0 0 220 140',
  'properties-empty': '0 0 220 150',
  'site-visits-empty': '0 0 220 150',
  'flows-empty': '0 0 220 150',
  'automations-empty': '0 0 220 150',
  'broadcasts-empty': '0 0 220 150',
  'social-accounts-empty': '0 0 220 150',
  'social-posts-empty': '0 0 220 150',
  'notifications-empty': '0 0 200 140',
  'notifications-unread-empty': '0 0 200 140',
  'contacts-empty': '0 0 220 150',
  'pipelines-empty': '0 0 220 150',
  'team-empty': '0 0 220 150',
  'inbox-empty': '0 0 220 150',
  'activity-empty': '0 0 220 140',
  'lead-source-empty': '0 0 220 140',
  'recent-leads-empty': '0 0 220 140',
  'tasks-empty': '0 0 200 140',
  'kanban-stage-empty': '0 0 200 130',
  'logs-empty': '0 0 220 140',
  'runs-empty': '0 0 220 140',
  'recipients-empty': '0 0 220 140',
  'templates-empty': '0 0 220 140',
  'quick-replies-empty': '0 0 220 140',
  'ai-knowledge-empty': '0 0 220 140',
  'routing-rules-empty': '0 0 220 140',
  'api-keys-empty': '0 0 220 140',
  'tags-empty': '0 0 200 130',
  'billing-gate': '0 0 220 150',
  'invite-pending': '0 0 200 140',
  'super-admin-empty': '0 0 220 140',
};

const EXTERNAL_KEY_BY_VARIANT: Partial<
  Record<EmptyIllustrationVariant, string>
> = {
  'todays-visits': 'dashboard-todays-visits-empty',
  'conversations-chart': 'dashboard-conversations-chart-empty',
  'response-time': 'dashboard-response-time-empty',
  'agents-playground': 'agents-playground-empty',
  'api-upgrade': 'settings-api-upgrade-gate',
  'pending-invitations': 'settings-members-invitations-empty',
  'audit-logs': 'settings-audit-logs-empty',
};

interface EmptyArtworkProps {
  variant: EmptyIllustrationVariant;
  className?: string;
  decorative?: boolean;
  title?: string;
}

/**
 * Inline vector illustrations for empty-state panels. Uses the unified
 * Primary (Royal Blue) + Supporting (Teal/Emerald) + Amber highlight palette
 * in `'chat'` mode, and falls back gracefully when `'external'` lacks a key.
 */
export function EmptyIllustration({
  variant,
  className,
  decorative = true,
  title,
}: EmptyArtworkProps) {
  const { visualSet } = useVisualSet();
  const externalKey = EXTERNAL_KEY_BY_VARIANT[variant];

  if (visualSet === 'external' && externalKey) {
    return (
      <ExternalSvg
        slotKey={externalKey}
        decorative={decorative}
        title={title}
        className={cn(
          'h-24 w-auto select-none motion-reduce:transition-none md:h-36',
          className
        )}
      />
    );
  }

  const showTitle = !decorative && Boolean(title);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={VIEWBOX_BY_VARIANT[variant]}
      fill="none"
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : 'img'}
      className={cn(
        'mx-auto h-24 w-auto select-none motion-reduce:transition-none md:h-36',
        className
      )}
    >
      {showTitle ? <title>{title}</title> : null}

      {variant === 'todays-visits' && (
        <>
          <ellipse
            cx="120"
            cy="154"
            rx="88"
            ry="10"
            fill="var(--primary-soft)"
          />
          <path
            d="M32 150h176"
            stroke="var(--border)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect
              x="54"
              y="42"
              width="114"
              height="104"
              rx="12"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M54 54a12 12 0 0 1 12-12h90a12 12 0 0 1 12 12v14H54V54Z"
              fill="var(--primary-soft)"
            />
            <path d="M54 68h114M82 32v16M140 32v16" stroke="var(--primary)" />
            <rect
              x="70"
              y="82"
              width="16"
              height="14"
              rx="4"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <rect
              x="103"
              y="82"
              width="16"
              height="14"
              rx="4"
              fill="var(--supporting-soft-2)"
              stroke="var(--supporting)"
            />
            <rect
              x="136"
              y="82"
              width="16"
              height="14"
              rx="4"
              fill="var(--accent-amber-soft-2)"
              stroke="var(--accent-amber)"
            />
            <rect
              x="70"
              y="110"
              width="16"
              height="14"
              rx="4"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <rect
              x="103"
              y="110"
              width="16"
              height="14"
              rx="4"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <path
              d="M168 24c-13.3 0-24 10.7-24 24 0 18 24 38 24 38s24-20 24-38c0-13.3-10.7-24-24-24Z"
              fill="var(--supporting-soft-2)"
              stroke="var(--supporting)"
            />
            <path
              d="M159 49l9-8 9 8v9h-18v-9Z"
              fill="var(--card)"
              stroke="var(--supporting)"
            />
            <circle
              cx="170"
              cy="142"
              r="10"
              fill="var(--accent-amber-soft-2)"
              stroke="var(--accent-amber)"
            />
            <path
              d="M180 142h28M196 142v7M204 142v5"
              stroke="var(--accent-amber)"
            />
          </g>
        </>
      )}

      {variant === 'conversations-chart' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M30 92h180M30 116h180"
            stroke="var(--border)"
            strokeDasharray="4 5"
          />
          <path d="M26 140h188" stroke="var(--border)" />
          <rect
            x="46"
            y="108"
            width="22"
            height="32"
            rx="5"
            fill="var(--muted)"
            stroke="var(--border)"
          />
          <rect
            x="86"
            y="96"
            width="22"
            height="44"
            rx="5"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <rect
            x="126"
            y="102"
            width="22"
            height="38"
            rx="5"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <rect
            x="166"
            y="86"
            width="22"
            height="54"
            rx="5"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <path
            d="M52 30h68a10 10 0 0 1 10 10v24a10 10 0 0 1-10 10H72L56 84V74h-4a10 10 0 0 1-10-10V40a10 10 0 0 1 10-10Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <path d="M60 48h48M60 59h34" stroke="var(--primary)" />
          <path
            d="M122 18h64a10 10 0 0 1 10 10v24a10 10 0 0 1-10 10h-6v10l-14-10h-44a10 10 0 0 1-10-10V28a10 10 0 0 1 10-10Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M128 36h48M128 47h30M168 47l4 4 8-8"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {variant === 'response-time' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <ellipse
            cx="118"
            cy="142"
            rx="84"
            ry="8"
            fill="var(--primary-soft)"
          />
          <path
            d="M38 94c0-36 28-64 64-64"
            stroke="var(--border)"
            strokeDasharray="4 5"
          />
          <path
            d="M132 126c30 0 54-18 62-42"
            stroke="var(--supporting)"
            strokeDasharray="4 4"
          />
          <path d="M84 28h24M96 28v12M126 48l8-8" stroke="var(--primary)" />
          <circle
            cx="96"
            cy="86"
            r="44"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M96 86V48a38 38 0 0 1 38 38H96Z"
            fill="var(--accent-amber-soft-2)"
          />
          <path d="M96 86l20-20" stroke="var(--accent-amber)" />
          <circle cx="96" cy="86" r="4" fill="var(--accent-amber)" />
          <path
            d="M148 34h54a10 10 0 0 1 10 10v24a10 10 0 0 1-10 10h-36l-16 10V78h-2a10 10 0 0 1-10-10V44a10 10 0 0 1 10-10Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M156 56l8 8 16-16M186 52h14M186 62h10"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {variant === 'agents-playground' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M36 52V30a6 6 0 0 1 6-6h32a6 6 0 0 1 6 6v22"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <rect
            x="24"
            y="50"
            width="76"
            height="96"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <rect
            x="36"
            y="64"
            width="52"
            height="46"
            rx="5"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <path d="M62 64v24h26M36 90h16" stroke="var(--primary)" />
          <path d="M36 124h46M36 134h32" stroke="var(--border)" />
          <path
            d="M104 86c12-12 20-14 30-12"
            stroke="var(--supporting)"
            strokeDasharray="4 4"
          />
          <circle cx="118" cy="76" r="3.5" fill="var(--supporting)" />
          <path
            d="M144 30h62a10 10 0 0 1 10 10v40a10 10 0 0 1-10 10h-42l-18 12V90h-2a10 10 0 0 1-10-10V40a10 10 0 0 1 10-10Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M160 44l3 10 10 3-10 3-3 10-3-10-10-3 10-3 3-10Z"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
          <path d="M180 52h22M180 63h18M154 76h36" stroke="var(--supporting)" />
          <rect
            x="122"
            y="122"
            width="90"
            height="28"
            rx="14"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <circle cx="140" cy="136" r="4" fill="var(--accent-amber)" />
          <path d="M152 136h44" stroke="var(--border)" />
        </g>
      )}

      {variant === 'api-upgrade' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M68 80h22M150 80h18"
            stroke="var(--supporting)"
            strokeDasharray="4 4"
          />
          <rect
            x="24"
            y="54"
            width="46"
            height="52"
            rx="10"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <path d="M41 72l-7 8 7 8M53 72l7 8-7 8" stroke="var(--supporting)" />
          <rect
            x="170"
            y="48"
            width="48"
            height="64"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M184 72l10-8 10 8v10h-20V72Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <path d="M182 92h24M182 100h16" stroke="var(--border)" />
          <path
            d="M120 32l32 13v33c0 21-14 37-32 46-18-9-32-25-32-46V45l32-13Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <circle
            cx="110"
            cy="78"
            r="9"
            fill="var(--card)"
            stroke="var(--accent-amber)"
          />
          <circle cx="110" cy="78" r="2.5" fill="var(--accent-amber)" />
          <path d="M119 78h20M130 78v7M136 78v5" stroke="var(--accent-amber)" />
        </g>
      )}

      {variant === 'pending-invitations' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M26 52l34-24 34 24v40a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V52Z"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <rect
            x="40"
            y="38"
            width="40"
            height="32"
            rx="5"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M48 49h24M48 57h16" stroke="var(--primary)" />
          <path d="M26 54l34 22 34-22" stroke="var(--primary)" />
          <rect
            x="86"
            y="20"
            width="46"
            height="24"
            rx="12"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path d="M104 32h10" stroke="var(--accent-amber)" />
          <circle
            cx="150"
            cy="68"
            r="26"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <circle
            cx="150"
            cy="60"
            r="8"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
          <path d="M135 84c3-10 27-10 30 0" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'audit-logs' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="66"
            y="20"
            width="124"
            height="100"
            rx="12"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path d="M90 42v56" stroke="var(--primary)" strokeOpacity="0.4" />
          <circle
            cx="90"
            cy="44"
            r="6"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M106 44h64"
            stroke="var(--foreground)"
            strokeOpacity="0.55"
          />
          <circle
            cx="90"
            cy="70"
            r="6"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M106 70h56" stroke="var(--border)" />
          <circle
            cx="90"
            cy="96"
            r="6"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M106 96h46" stroke="var(--border)" />
          <path
            d="M58 40l26 10v26c0 18-11 31-26 38-15-7-26-20-26-38V50l26-10Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <path d="M48 76l7 7 14-15" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'properties-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--primary-soft)" />
          <path d="M32 128h156" stroke="var(--border)" />
          <rect
            x="54"
            y="64"
            width="42"
            height="64"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path d="M66 80h18M66 96h18M66 112h18" stroke="var(--border)" />
          <path
            d="M90 128V48l36-20 36 20v80H90Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <rect
            x="106"
            y="62"
            width="14"
            height="14"
            rx="3"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <rect
            x="132"
            y="62"
            width="14"
            height="14"
            rx="3"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M118 128v-22a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v22"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M166 44c-9 0-16 7-16 16 0 12 16 26 16 26s16-14 16-26c0-9-7-16-16-16Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <circle
            cx="166"
            cy="60"
            r="5"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {variant === 'site-visits-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--supporting-soft)" />
          <path d="M32 128h156" stroke="var(--border)" />
          <rect
            x="48"
            y="42"
            width="92"
            height="86"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M48 52a10 10 0 0 1 10-10h72a10 10 0 0 1 10 10v14H48V52Z"
            fill="var(--primary-soft)"
          />
          <path d="M48 66h92M72 34v14M116 34v14" stroke="var(--primary)" />
          <path
            d="M68 106c14-18 32 4 48-16"
            stroke="var(--supporting)"
            strokeDasharray="4 4"
          />
          <circle cx="68" cy="106" r="4" fill="var(--primary)" />
          <path
            d="M154 44c-11 0-20 9-20 20 0 15 20 34 20 34s20-19 20-34c0-11-9-20-20-20Z"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path
            d="M146 65l8-7 8 7v7h-16v-7Z"
            fill="var(--card)"
            stroke="var(--accent-amber)"
          />
        </g>
      )}

      {variant === 'flows-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--primary-soft)" />
          <path
            d="M72 56h32c8 0 12 6 12 14v12c0 8 4 14 12 14h24"
            stroke="var(--primary)"
            strokeDasharray="4 4"
          />
          <rect
            x="28"
            y="38"
            width="48"
            height="34"
            rx="8"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M40 55h24" stroke="var(--primary)" />
          <rect
            x="86"
            y="60"
            width="48"
            height="34"
            rx="8"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M98 77h24" stroke="var(--supporting)" />
          <rect
            x="146"
            y="80"
            width="48"
            height="34"
            rx="8"
            fill="var(--card)"
            stroke="var(--accent-amber)"
          />
          <circle
            cx="170"
            cy="97"
            r="6"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
        </g>
      )}

      {variant === 'automations-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--primary-soft)" />
          <rect
            x="38"
            y="38"
            width="64"
            height="72"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M72 52l-12 20h12l-4 20 14-24H70l2-16Z"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path
            d="M104 74h22"
            stroke="var(--supporting)"
            strokeDasharray="4 4"
          />
          <rect
            x="128"
            y="46"
            width="58"
            height="56"
            rx="10"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <path d="M144 68l8 8 18-18M144 86h28" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'broadcasts-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--supporting-soft)" />
          <path
            d="M44 66h24l32-20v58L68 84H44a6 6 0 0 1-6-6V72a6 6 0 0 1 6-6Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <path
            d="M54 84l6 20h10l-4-16"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M114 62c8 6 8 20 0 26M126 52c14 12 14 34 0 46"
            stroke="var(--supporting)"
          />
          <rect
            x="144"
            y="40"
            width="44"
            height="28"
            rx="7"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
          <path d="M154 54h24" stroke="var(--supporting)" />
          <rect
            x="144"
            y="82"
            width="44"
            height="28"
            rx="7"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path
            d="M154 96h20"
            stroke="var(--muted-foreground)"
            strokeOpacity="0.45"
          />
        </g>
      )}

      {variant === 'social-accounts-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--primary-soft)" />
          <rect
            x="40"
            y="42"
            width="52"
            height="52"
            rx="14"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <circle
            cx="66"
            cy="68"
            r="12"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <circle cx="80" cy="54" r="2.5" fill="var(--accent-amber)" />
          <path
            d="M96 68h28"
            stroke="var(--supporting)"
            strokeDasharray="4 4"
          />
          <rect
            x="128"
            y="42"
            width="52"
            height="52"
            rx="14"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M144 68l8 8 14-16" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'social-posts-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--primary-soft)" />
          <rect
            x="48"
            y="34"
            width="124"
            height="86"
            rx="12"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <rect
            x="62"
            y="48"
            width="44"
            height="40"
            rx="6"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <path d="M70 80l12-14 10 10 6-6 8 10" stroke="var(--supporting)" />
          <path
            d="M118 56h40M118 70h32M118 84h24"
            stroke="var(--primary)"
            strokeOpacity="0.6"
          />
          <path d="M62 104h96" stroke="var(--border)" />
        </g>
      )}

      {variant === 'notifications-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="100" cy="70" r="52" fill="var(--primary-soft)" />
          <path
            d="M100 32a24 24 0 0 0-24 24v18l-8 12h64l-8-12V56a24 24 0 0 0-24-24Z"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M92 94a8 8 0 0 0 16 0" stroke="var(--primary)" />
          <circle
            cx="132"
            cy="42"
            r="10"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M128 42h8" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'notifications-unread-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="100" cy="70" r="52" fill="var(--supporting-soft)" />
          <rect
            x="48"
            y="38"
            width="104"
            height="68"
            rx="12"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M48 76h32l8 10h24l8-10h32" stroke="var(--primary)" />
          <circle
            cx="100"
            cy="56"
            r="14"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M94 56l4 4 9-9" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'contacts-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--primary-soft)" />
          <rect
            x="46"
            y="36"
            width="128"
            height="48"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <circle
            cx="72"
            cy="60"
            r="11"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M92 54h64M92 66h46"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <rect
            x="56"
            y="94"
            width="108"
            height="32"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path d="M74 110h68" stroke="var(--border)" />
        </g>
      )}

      {variant === 'pipelines-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--primary-soft)" />
          <rect
            x="34"
            y="36"
            width="44"
            height="84"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <rect
            x="42"
            y="48"
            width="28"
            height="20"
            rx="4"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <rect
            x="88"
            y="36"
            width="44"
            height="84"
            rx="8"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <rect
            x="96"
            y="48"
            width="28"
            height="22"
            rx="4"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <rect
            x="142"
            y="36"
            width="44"
            height="84"
            rx="8"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
          <rect
            x="150"
            y="48"
            width="28"
            height="22"
            rx="4"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {variant === 'team-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--primary-soft)" />
          <circle
            cx="84"
            cy="64"
            r="24"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <circle
            cx="84"
            cy="58"
            r="7"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <path d="M70 78c3-8 25-8 28 0" stroke="var(--primary)" />
          <circle
            cx="134"
            cy="68"
            r="22"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <circle
            cx="134"
            cy="62"
            r="6.5"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
          <path d="M122 80c2.5-7 21.5-7 24 0" stroke="var(--supporting)" />
          <circle
            cx="154"
            cy="104"
            r="14"
            fill="var(--card)"
            stroke="var(--accent-amber)"
          />
          <path d="M164 114l10 10" stroke="var(--accent-amber)" />
        </g>
      )}

      {variant === 'inbox-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="78" r="56" fill="var(--supporting-soft)" />
          <path
            d="M42 40h84a10 10 0 0 1 10 10v28a10 10 0 0 1-10 10H64L46 100V88h-4a10 10 0 0 1-10-10V50a10 10 0 0 1 10-10Z"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M54 58h56M54 70h40" stroke="var(--primary)" />
          <path
            d="M98 68h80a10 10 0 0 1 10 10v26a10 10 0 0 1-10 10h-6v12l-16-12H98a10 10 0 0 1-10-10V78a10 10 0 0 1 10-10Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M106 86h56M106 98h36M156 98l4 4 8-8"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {variant === 'activity-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--primary-soft)" />
          <rect
            x="48"
            y="28"
            width="124"
            height="84"
            rx="12"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path d="M74 46v48" stroke="var(--primary)" strokeOpacity="0.35" />
          <circle
            cx="74"
            cy="48"
            r="5"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <path d="M90 48h62" stroke="var(--primary)" strokeOpacity="0.6" />
          <circle
            cx="74"
            cy="70"
            r="5"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M90 70h52" stroke="var(--supporting)" strokeOpacity="0.6" />
          <circle
            cx="74"
            cy="92"
            r="5"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path d="M90 92h40" stroke="var(--border)" />
        </g>
      )}

      {variant === 'lead-source-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--supporting-soft)" />
          <path d="M40 112h140" stroke="var(--border)" />
          <rect
            x="58"
            y="78"
            width="20"
            height="34"
            rx="4"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <rect
            x="90"
            y="58"
            width="20"
            height="54"
            rx="4"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <rect
            x="122"
            y="44"
            width="20"
            height="68"
            rx="4"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <rect
            x="154"
            y="68"
            width="20"
            height="44"
            rx="4"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path
            d="M58 64l34-20 32-14 40 20"
            stroke="var(--supporting)"
            strokeDasharray="4 4"
          />
        </g>
      )}

      {variant === 'recent-leads-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--primary-soft)" />
          <rect
            x="44"
            y="30"
            width="132"
            height="42"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <circle
            cx="68"
            cy="51"
            r="9"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M86 46h68M86 56h44" stroke="var(--primary)" />
          <rect
            x="54"
            y="82"
            width="112"
            height="34"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path d="M72 99h72" stroke="var(--border)" />
        </g>
      )}

      {variant === 'tasks-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="100" cy="70" r="48" fill="var(--supporting-soft)" />
          <rect
            x="54"
            y="26"
            width="92"
            height="88"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M82 26v-6h36v6" stroke="var(--primary)" />
          <circle
            cx="76"
            cy="54"
            r="7"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M73 54l2 2 4-4M92 54h38" stroke="var(--supporting)" />
          <circle
            cx="76"
            cy="80"
            r="7"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M73 80l2 2 4-4M92 80h32" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'kanban-stage-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="44"
            y="20"
            width="112"
            height="90"
            rx="12"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
            strokeDasharray="5 5"
          />
          <rect
            x="62"
            y="42"
            width="76"
            height="46"
            rx="8"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
          <path d="M76 60h48M76 72h32" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'logs-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--primary-soft)" />
          <rect
            x="48"
            y="26"
            width="124"
            height="88"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M72 46h76M72 64h64M72 82h52M72 98h40"
            stroke="var(--border)"
          />
          <circle
            cx="154"
            cy="88"
            r="14"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M154 81v7l4 3" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'runs-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--supporting-soft)" />
          <rect
            x="44"
            y="34"
            width="132"
            height="72"
            rx="12"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <polygon
            points="100,54 100,86 126,70"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {variant === 'recipients-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--primary-soft)" />
          <circle
            cx="84"
            cy="66"
            r="18"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <circle
            cx="136"
            cy="66"
            r="18"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M98 76h24"
            stroke="var(--accent-amber)"
            strokeDasharray="3 3"
          />
        </g>
      )}

      {variant === 'templates-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--primary-soft)" />
          <rect
            x="52"
            y="26"
            width="116"
            height="88"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <rect
            x="66"
            y="40"
            width="88"
            height="20"
            rx="5"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <path d="M66 74h76M66 90h56" stroke="var(--border)" />
        </g>
      )}

      {variant === 'quick-replies-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--supporting-soft)" />
          <path
            d="M46 38h104a10 10 0 0 1 10 10v34a10 10 0 0 1-10 10H82L62 104V92H46a10 10 0 0 1-10-10V48a10 10 0 0 1 10-10Z"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M104 50l-10 16h10l-3 14 12-18h-10l1-12Z"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
        </g>
      )}

      {variant === 'ai-knowledge-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--primary-soft)" />
          <rect
            x="50"
            y="28"
            width="84"
            height="84"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M68 50h48M68 68h42M68 86h30" stroke="var(--primary)" />
          <circle
            cx="154"
            cy="84"
            r="22"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M154 72l2.5 7.5 7.5 2.5-7.5 2.5-2.5 7.5-2.5-7.5-7.5-2.5 7.5-2.5 2.5-7.5Z"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {variant === 'routing-rules-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--primary-soft)" />
          <circle
            cx="54"
            cy="70"
            r="14"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M68 70c22 0 22-24 44-24h24M68 70c22 0 22 24 44 24h24"
            stroke="var(--supporting)"
          />
          <circle
            cx="152"
            cy="46"
            r="12"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <circle
            cx="152"
            cy="94"
            r="12"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
        </g>
      )}

      {variant === 'api-keys-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--primary-soft)" />
          <rect
            x="44"
            y="40"
            width="132"
            height="60"
            rx="12"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <circle
            cx="82"
            cy="70"
            r="13"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <circle cx="82" cy="70" r="4" fill="var(--accent-amber)" />
          <path d="M95 70h48M128 70v10M138 70v7" stroke="var(--accent-amber)" />
        </g>
      )}

      {variant === 'tags-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="100" cy="65" r="46" fill="var(--supporting-soft)" />
          <path
            d="M54 62l34-30h44v44l-30 34-48-48Z"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <circle
            cx="114"
            cy="50"
            r="6"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {variant === 'billing-gate' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="75" r="54" fill="var(--primary-soft)" />
          <rect
            x="42"
            y="42"
            width="136"
            height="82"
            rx="12"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M42 66h136" stroke="var(--primary)" />
          <rect
            x="58"
            y="84"
            width="36"
            height="14"
            rx="4"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <circle
            cx="154"
            cy="44"
            r="14"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path
            d="M154 37l2.5 5 5.5.8-4 3.8 1 5.4-5-2.6-5 2.6 1-5.4-4-3.8 5.5-.8 2.5-5Z"
            fill="var(--card)"
            stroke="var(--accent-amber)"
          />
        </g>
      )}

      {variant === 'invite-pending' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="100" cy="70" r="50" fill="var(--supporting-soft)" />
          <path
            d="M44 54l56-26 56 26v48a10 10 0 0 1-10 10H54a10 10 0 0 1-10-10V54Z"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M44 56l56 32 56-32" stroke="var(--primary)" />
          <circle
            cx="144"
            cy="44"
            r="13"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M138 44l4 4 8-8" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'super-admin-empty' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="110" cy="70" r="50" fill="var(--primary-soft)" />
          <path
            d="M110 26l40 16v32c0 24-17 42-40 50-23-8-40-26-40-50V42l40-16Z"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M92 72h36M110 54v36" stroke="var(--supporting)" />
        </g>
      )}
    </svg>
  );
}

export interface EmptyStateActionConfig {
  label: React.ReactNode;
  onClick?: () => void;
  href?: string;
  variant?: 'default' | 'outline' | 'secondary' | 'ghost';
  icon?: React.ReactNode;
}

interface IllustratedEmptyStateProps {
  /** Custom illustration node (takes precedence over `variant`). */
  illustration?: React.ReactNode;
  /** Built-in SVG variant from `audit/slots.json` (toggles between chat & external sets). */
  variant?: EmptyIllustrationVariant;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Optional localized hint alias for `description`. */
  hint?: React.ReactNode;
  action?: EmptyStateActionConfig | React.ReactNode;
  className?: string;
  illustrationClassName?: string;
}

function isActionConfig(
  value: EmptyStateActionConfig | React.ReactNode
): value is EmptyStateActionConfig {
  return (
    typeof value === 'object' &&
    value !== null &&
    !React.isValidElement(value) &&
    'label' in value
  );
}

/**
 * Shared illustrated empty-state container using theme tokens (`bg-card`,
 * `border-border`, `text-muted-foreground`), responsive art sizing under 768px,
 * and a `@base-ui/react` Button CTA with a 44px minimum touch target.
 */
export function IllustratedEmptyState({
  illustration,
  variant,
  title,
  description,
  hint,
  action,
  className,
  illustrationClassName,
}: IllustratedEmptyStateProps) {
  const router = useRouter();
  const bodyText = description ?? hint;
  const art =
    illustration ??
    (variant ? (
      <EmptyIllustration
        variant={variant}
        className={cn('h-24 md:h-32', illustrationClassName)}
      />
    ) : null);

  return (
    <div
      className={cn(
        'border-border bg-card/50 flex h-full min-h-44 flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center motion-reduce:transition-none',
        className
      )}
    >
      {art ? <div className="mb-1 shrink-0">{art}</div> : null}
      <p className="text-foreground text-sm font-medium">{title}</p>
      {bodyText ? (
        <p className="text-muted-foreground max-w-sm text-xs">{bodyText}</p>
      ) : null}
      {action ? (
        <div className="mt-2">
          {isActionConfig(action) ? (
            <Button
              type="button"
              variant={action.variant ?? 'outline'}
              onClick={() => {
                if (action.onClick) action.onClick();
                else if (action.href) router.push(action.href);
              }}
              className="min-h-[44px] px-4"
            >
              {action.icon}
              {action.label}
            </Button>
          ) : (
            action
          )}
        </div>
      ) : null}
    </div>
  );
}
