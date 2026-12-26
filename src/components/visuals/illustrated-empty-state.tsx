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
  | 'audit-logs';

const VIEWBOX_BY_VARIANT: Record<EmptyIllustrationVariant, string> = {
  'todays-visits': '0 0 240 180',
  'conversations-chart': '0 0 240 160',
  'response-time': '0 0 240 160',
  'agents-playground': '0 0 240 180',
  'api-upgrade': '0 0 240 160',
  'pending-invitations': '0 0 200 120',
  'audit-logs': '0 0 220 140',
};

const EXTERNAL_KEY_BY_VARIANT: Record<EmptyIllustrationVariant, string> = {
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
 * Inline vector illustrations for empty-state panels. Automatically switches
 * between the in-chat SVG set and the external `temp_wacrm_svgs.js` library.
 */
export function EmptyIllustration({
  variant,
  className,
  decorative = true,
  title,
}: EmptyArtworkProps) {
  const { visualSet } = useVisualSet();

  if (visualSet === 'external') {
    return (
      <ExternalSvg
        slotKey={EXTERNAL_KEY_BY_VARIANT[variant]}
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
        'h-24 w-auto select-none motion-reduce:transition-none md:h-36',
        className
      )}
    >
      {showTitle ? <title>{title}</title> : null}

      {variant === 'todays-visits' && (
        <>
          <g id="backdrop-shape">
            <circle
              cx="120"
              cy="94"
              r="66"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 36 146 H 204"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="calendar-sheet"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="46"
              y="42"
              width="112"
              height="104"
              rx="12"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 46 72 H 158 M 78 32 V 50 M 126 32 V 50"
              stroke="var(--border)"
            />
            <rect
              x="64"
              y="88"
              width="18"
              height="16"
              rx="4"
              fill="var(--muted)"
            />
            <rect
              x="93"
              y="88"
              width="18"
              height="16"
              rx="4"
              fill="var(--primary)"
              fillOpacity="0.16"
              stroke="var(--primary)"
            />
            <rect
              x="122"
              y="88"
              width="18"
              height="16"
              rx="4"
              fill="var(--muted)"
            />
            <rect
              x="64"
              y="114"
              width="18"
              height="16"
              rx="4"
              fill="var(--muted)"
            />
            <rect
              x="93"
              y="114"
              width="18"
              height="16"
              rx="4"
              fill="var(--muted)"
            />
          </g>
          <g
            id="site-visit-pin"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 164 46 C 147 46 134 59 134 76 C 134 99 164 128 164 128 C 164 128 194 99 194 76 C 194 59 181 46 164 46 Z"
              fill="var(--card)"
            />
            <path
              d="M 164 46 C 147 46 134 59 134 76 C 134 99 164 128 164 128 C 164 128 194 99 194 76 C 194 59 181 46 164 46 Z"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
            <path
              d="M 154 78 L 164 69 L 174 78 V 89 H 154 V 78 Z"
              fill="var(--card)"
              stroke="var(--primary)"
            />
          </g>
          <g
            id="property-key-accent"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle
              cx="176"
              cy="146"
              r="8"
              fill="var(--card)"
              stroke="var(--primary)"
              strokeOpacity="0.7"
            />
            <path
              d="M 184 146 H 204 M 196 146 V 153 M 202 146 V 153"
              stroke="var(--primary)"
              strokeOpacity="0.7"
            />
          </g>
        </>
      )}

      {variant === 'conversations-chart' && (
        <>
          <g id="chart-backdrop">
            <circle
              cx="120"
              cy="82"
              r="58"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 40 132 H 200"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="placeholder-bars"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="58"
              y="102"
              width="22"
              height="30"
              rx="5"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <rect
              x="92"
              y="88"
              width="22"
              height="44"
              rx="5"
              fill="var(--primary)"
              fillOpacity="0.12"
              stroke="var(--primary)"
              strokeOpacity="0.45"
            />
            <rect
              x="126"
              y="96"
              width="22"
              height="36"
              rx="5"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <rect
              x="160"
              y="78"
              width="22"
              height="54"
              rx="5"
              fill="var(--primary)"
              fillOpacity="0.12"
              stroke="var(--primary)"
              strokeOpacity="0.45"
            />
          </g>
          <g
            id="speech-bubbles"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 68 30 H 124 A 10 10 0 0 1 134 40 V 60 A 10 10 0 0 1 124 70 H 80 L 66 79 L 69 70 A 10 10 0 0 1 58 60 V 40 A 10 10 0 0 1 68 30 Z"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 76 46 H 116 M 76 56 H 102"
              stroke="currentColor"
              strokeOpacity="0.28"
            />
            <path
              d="M 118 42 H 170 A 10 10 0 0 1 180 52 V 72 A 10 10 0 0 1 170 82 H 166 L 172 91 L 154 82 H 118 A 10 10 0 0 1 108 72 V 52 A 10 10 0 0 1 118 42 Z"
              fill="var(--card)"
            />
            <path
              d="M 118 42 H 170 A 10 10 0 0 1 180 52 V 72 A 10 10 0 0 1 170 82 H 166 L 172 91 L 154 82 H 118 A 10 10 0 0 1 108 72 V 52 A 10 10 0 0 1 118 42 Z"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
            <path d="M 124 58 H 164 M 124 68 H 150" stroke="var(--primary)" />
          </g>
        </>
      )}

      {variant === 'response-time' && (
        <>
          <g id="sla-backdrop">
            <circle
              cx="120"
              cy="84"
              r="58"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 44 136 H 196"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="sla-stopwatch"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M 96 24 H 116 M 106 24 V 36" stroke="var(--border)" />
            <circle
              cx="106"
              cy="84"
              r="46"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 106 46 A 38 38 0 0 1 144 84 H 106 Z"
              fill="var(--primary)"
              fillOpacity="0.16"
            />
            <path d="M 106 56 V 84 L 128 84" stroke="var(--primary)" />
            <circle cx="106" cy="84" r="4" fill="var(--primary)" />
          </g>
          <g
            id="reply-bubble"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 142 74 H 190 A 10 10 0 0 1 200 84 V 106 A 10 10 0 0 1 190 116 H 154 L 140 125 L 143 116 A 10 10 0 0 1 132 106 V 84 A 10 10 0 0 1 142 74 Z"
              fill="var(--card)"
            />
            <path
              d="M 142 74 H 190 A 10 10 0 0 1 200 84 V 106 A 10 10 0 0 1 190 116 H 154 L 140 125 L 143 116 A 10 10 0 0 1 132 106 V 84 A 10 10 0 0 1 142 74 Z"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
            <path
              d="M 154 96 L 164 88 L 164 93 C 174 93 180 97 183 104 C 178 100 172 99 164 99 V 104 L 154 96 Z"
              fill="var(--primary)"
              fillOpacity="0.35"
              stroke="var(--primary)"
            />
          </g>
        </>
      )}

      {variant === 'agents-playground' && (
        <>
          <g id="playground-backdrop">
            <circle
              cx="120"
              cy="92"
              r="64"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 38 148 H 202"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="property-brochure-card"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="44"
              y="48"
              width="84"
              height="100"
              rx="10"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <rect
              x="56"
              y="60"
              width="60"
              height="44"
              rx="6"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <path
              d="M 74 96 V 76 L 86 68 L 98 76 V 96"
              stroke="var(--primary)"
              strokeOpacity="0.7"
            />
            <path
              d="M 56 118 H 104 M 56 130 H 92"
              stroke="currentColor"
              strokeOpacity="0.28"
            />
          </g>
          <g
            id="knowledge-arc"
            stroke="var(--primary)"
            strokeOpacity="0.6"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="4 4"
          >
            <path d="M 108 60 C 126 40 144 40 156 54" />
          </g>
          <g
            id="ai-copilot-bubble"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 118 62 H 184 A 12 12 0 0 1 196 74 V 104 A 12 12 0 0 1 184 116 H 176 L 184 128 L 160 116 H 118 A 12 12 0 0 1 106 104 V 74 A 12 12 0 0 1 118 62 Z"
              fill="var(--card)"
            />
            <path
              d="M 118 62 H 184 A 12 12 0 0 1 196 74 V 104 A 12 12 0 0 1 184 116 H 176 L 184 128 L 160 116 H 118 A 12 12 0 0 1 106 104 V 74 A 12 12 0 0 1 118 62 Z"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
            <path
              d="M 128 78 L 131 85 L 138 88 L 131 91 L 128 98 L 125 91 L 118 88 L 125 85 Z"
              fill="var(--primary)"
              fillOpacity="0.35"
              stroke="var(--primary)"
            />
            <path d="M 146 84 H 180 M 146 96 H 172" stroke="var(--primary)" />
          </g>
        </>
      )}

      {variant === 'api-upgrade' && (
        <>
          <g id="api-backdrop">
            <circle
              cx="120"
              cy="82"
              r="56"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 42 132 H 198"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="endpoint-nodes"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 88 82 H 152"
              stroke="var(--primary)"
              strokeDasharray="4 4"
            />
            <rect
              x="44"
              y="58"
              width="44"
              height="48"
              rx="10"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 60 76 L 54 82 L 60 88 M 72 76 L 78 82 L 72 88"
              stroke="currentColor"
              strokeOpacity="0.5"
            />
            <rect
              x="152"
              y="58"
              width="44"
              height="48"
              rx="10"
              fill="var(--card)"
              stroke="var(--primary)"
              strokeOpacity="0.6"
            />
            <path
              d="M 164 82 L 174 72 L 184 82 V 92 H 164 V 82 Z"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
          </g>
          <g
            id="api-key-shield"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 120 34 L 146 44 V 74 C 146 94 120 110 120 110 C 120 110 94 94 94 74 V 44 L 120 34 Z"
              fill="var(--card)"
            />
            <path
              d="M 120 34 L 146 44 V 74 C 146 94 120 110 120 110 C 120 110 94 94 94 74 V 44 L 120 34 Z"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
            <circle
              cx="114"
              cy="68"
              r="7"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M 121 68 H 134 M 129 68 V 74 M 134 68 V 74"
              stroke="var(--primary)"
            />
          </g>
        </>
      )}

      {variant === 'pending-invitations' && (
        <>
          <g id="invites-backdrop">
            <circle
              cx="100"
              cy="60"
              r="46"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 32 102 H 168"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="invite-envelope"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="46"
              y="40"
              width="76"
              height="54"
              rx="10"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 52 46 L 84 68 L 116 46"
              stroke="var(--primary)"
              strokeOpacity="0.7"
            />
          </g>
          <g
            id="teammate-badge"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="130" cy="46" r="20" fill="var(--card)" />
            <circle
              cx="130"
              cy="46"
              r="20"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
            <circle cx="130" cy="40" r="5" stroke="var(--primary)" />
            <path d="M 120 55 C 122 50 138 50 140 55" stroke="var(--primary)" />
          </g>
          <g
            id="link-pill"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="114"
              y="76"
              width="42"
              height="18"
              rx="9"
              fill="var(--card)"
              stroke="var(--primary)"
              strokeOpacity="0.7"
            />
            <path d="M 126 85 H 144" stroke="var(--primary)" />
          </g>
        </>
      )}

      {variant === 'audit-logs' && (
        <>
          <g id="audit-backdrop">
            <circle
              cx="110"
              cy="70"
              r="52"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <path
              d="M 36 122 H 184"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="ledger-card"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="74"
              y="28"
              width="98"
              height="86"
              rx="10"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <circle
              cx="92"
              cy="50"
              r="4"
              fill="var(--primary)"
              fillOpacity="0.25"
              stroke="var(--primary)"
            />
            <path
              d="M 104 50 H 154"
              stroke="currentColor"
              strokeOpacity="0.35"
            />
            <circle
              cx="92"
              cy="72"
              r="4"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <path
              d="M 104 72 H 148"
              stroke="currentColor"
              strokeOpacity="0.25"
            />
            <circle
              cx="92"
              cy="94"
              r="4"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <path
              d="M 104 94 H 140"
              stroke="currentColor"
              strokeOpacity="0.25"
            />
          </g>
          <g
            id="security-shield"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 68 42 L 90 50 V 72 C 90 88 68 100 68 100 C 68 100 46 88 46 72 V 50 L 68 42 Z"
              fill="var(--card)"
            />
            <path
              d="M 68 42 L 90 50 V 72 C 90 88 68 100 68 100 C 68 100 46 88 46 72 V 50 L 68 42 Z"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
            <path d="M 61 70 L 66 75 L 76 64" stroke="var(--primary)" />
          </g>
        </>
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
