'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type PageBannerVariant =
  'dashboard-welcome' | 'universal-email' | 'landing-hero';

interface PageBannerIllustrationProps {
  variant: PageBannerVariant;
  className?: string;
  title?: string;
  decorative?: boolean;
}

const VIEWBOX_BY_VARIANT: Record<PageBannerVariant, string> = {
  'dashboard-welcome': '0 0 1200 240',
  'universal-email': '0 0 180 84',
  'landing-hero': '0 0 960 320',
};

const EXTERNAL_KEY_BY_VARIANT: Record<PageBannerVariant, string> = {
  'dashboard-welcome': 'dashboard-welcome-banner',
  'universal-email': 'integrations-universal-email-banner',
  'landing-hero': 'landing-hero-visual',
};

/**
 * Inline vector banner artwork for hero headers and feature banners.
 * Automatically toggles between the chat-generated SVGs and `temp_wacrm_svgs.js`.
 */
export function PageBannerIllustration({
  variant,
  className,
  title,
  decorative = variant !== 'landing-hero',
}: PageBannerIllustrationProps) {
  const { visualSet } = useVisualSet();

  if (visualSet === 'external') {
    return (
      <ExternalSvg
        slotKey={EXTERNAL_KEY_BY_VARIANT[variant]}
        decorative={decorative}
        title={title}
        className={cn(
          'w-full select-none motion-reduce:transition-none',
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
        'w-full select-none motion-reduce:transition-none',
        className
      )}
    >
      {showTitle ? <title>{title}</title> : null}

      {variant === 'dashboard-welcome' && (
        <>
          <g id="skyline-backdrop">
            <circle
              id="ambient-halo"
              cx="980"
              cy="126"
              r="88"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <rect
              id="distant-block-left"
              x="748"
              y="142"
              width="54"
              height="80"
              rx="8"
              fill="var(--muted)"
              fillOpacity="0.65"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect
              id="distant-block-right"
              x="1096"
              y="130"
              width="60"
              height="92"
              rx="8"
              fill="var(--muted)"
              fillOpacity="0.65"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              id="horizon-ground"
              d="M 716 222 H 1184"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g
            id="apartment-towers"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <g id="tower-west">
              <rect
                x="814"
                y="108"
                width="68"
                height="114"
                rx="10"
                fill="var(--card)"
                stroke="var(--border)"
              />
              <path
                d="M 830 130 H 844 M 852 130 H 866 M 830 148 H 844 M 852 148 H 866 M 830 166 H 844 M 852 166 H 866 M 830 184 H 844 M 852 184 H 866"
                stroke="currentColor"
                strokeOpacity="0.22"
              />
              <rect
                x="838"
                y="200"
                width="20"
                height="22"
                rx="4"
                fill="var(--muted)"
                stroke="var(--border)"
              />
            </g>
            <g id="tower-central-hero">
              <rect
                x="920"
                y="34"
                width="52"
                height="16"
                rx="6"
                fill="var(--primary)"
                fillOpacity="0.14"
                stroke="var(--primary)"
                strokeOpacity="0.5"
              />
              <rect
                x="896"
                y="50"
                width="100"
                height="172"
                rx="12"
                fill="var(--card)"
                stroke="var(--primary)"
                strokeOpacity="0.55"
              />
              <rect
                x="896"
                y="50"
                width="100"
                height="172"
                rx="12"
                fill="var(--primary)"
                fillOpacity="0.08"
              />
              <path
                d="M 914 76 H 938 M 954 76 H 978 M 914 96 H 938 M 954 96 H 978 M 914 116 H 938 M 954 116 H 978 M 914 136 H 938 M 954 136 H 978 M 914 156 H 938 M 954 156 H 978 M 914 176 H 938 M 954 176 H 978"
                stroke="var(--primary)"
                strokeOpacity="0.45"
              />
              <rect
                x="932"
                y="194"
                width="28"
                height="28"
                rx="6"
                fill="var(--primary)"
                fillOpacity="0.16"
                stroke="var(--primary)"
                strokeOpacity="0.5"
              />
            </g>
            <g id="tower-east">
              <rect
                x="1010"
                y="84"
                width="76"
                height="138"
                rx="10"
                fill="var(--card)"
                stroke="var(--border)"
              />
              <path
                d="M 1026 108 H 1070 M 1026 128 H 1070 M 1026 148 H 1070 M 1026 168 H 1070 M 1026 188 H 1070"
                stroke="currentColor"
                strokeOpacity="0.22"
              />
              <rect
                x="1038"
                y="202"
                width="20"
                height="20"
                rx="4"
                fill="var(--muted)"
                stroke="var(--border)"
              />
            </g>
            <g id="landscape-foliage">
              <circle
                cx="792"
                cy="204"
                r="14"
                fill="var(--primary)"
                fillOpacity="0.12"
                stroke="var(--border)"
              />
              <path d="M 792 208 V 222" stroke="var(--border)" />
              <circle
                cx="1096"
                cy="206"
                r="12"
                fill="var(--primary)"
                fillOpacity="0.12"
                stroke="var(--border)"
              />
              <path d="M 1096 210 V 222" stroke="var(--border)" />
            </g>
          </g>
          <g
            id="whatsapp-bubble"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 792 40 H 856 A 14 14 0 0 1 870 54 V 80 A 14 14 0 0 1 856 94 H 804 L 784 106 L 789 94 A 14 14 0 0 1 778 80 V 54 A 14 14 0 0 1 792 40 Z"
              fill="var(--card)"
            />
            <path
              d="M 792 40 H 856 A 14 14 0 0 1 870 54 V 80 A 14 14 0 0 1 856 94 H 804 L 784 106 L 789 94 A 14 14 0 0 1 778 80 V 54 A 14 14 0 0 1 792 40 Z"
              fill="var(--primary)"
              fillOpacity="0.12"
              stroke="var(--primary)"
              strokeOpacity="0.7"
            />
            <path
              d="M 800 62 H 848 M 800 74 H 832"
              stroke="var(--primary)"
              strokeOpacity="0.7"
            />
          </g>
          <g
            id="property-key"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="1126" cy="88" r="14" fill="var(--card)" />
            <circle
              cx="1126"
              cy="88"
              r="14"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
              strokeOpacity="0.75"
            />
            <circle
              cx="1126"
              cy="88"
              r="5"
              fill="var(--card)"
              stroke="var(--primary)"
              strokeOpacity="0.65"
            />
            <path
              d="M 1136 98 L 1166 128 M 1152 114 L 1144 122 M 1161 123 L 1153 131"
              stroke="var(--primary)"
              strokeOpacity="0.75"
            />
          </g>
        </>
      )}

      {variant === 'universal-email' && (
        <>
          <g id="email-routing-backdrop">
            <circle
              cx="136"
              cy="42"
              r="34"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
          </g>
          <g
            id="inbound-envelope"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="16"
              y="22"
              width="56"
              height="40"
              rx="8"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 20 27 L 44 45 L 68 27"
              stroke="var(--primary)"
              strokeOpacity="0.8"
            />
            <circle
              cx="66"
              cy="24"
              r="6"
              fill="var(--primary)"
              fillOpacity="0.18"
              stroke="var(--primary)"
            />
          </g>
          <g
            id="routing-paths"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M 76 42 H 106"
              stroke="var(--primary)"
              strokeDasharray="4 4"
            />
            <path d="M 101 37 L 107 42 L 101 47" stroke="var(--primary)" />
          </g>
          <g
            id="crm-property-node"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="112"
              y="16"
              width="52"
              height="52"
              rx="10"
              fill="var(--card)"
              stroke="var(--primary)"
              strokeOpacity="0.6"
            />
            <rect
              x="112"
              y="16"
              width="52"
              height="52"
              rx="10"
              fill="var(--primary)"
              fillOpacity="0.1"
            />
            <path
              d="M 126 39 L 138 28 L 150 39 V 54 H 126 V 39 Z"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path d="M 134 54 V 45 H 142 V 54" stroke="var(--primary)" />
          </g>
        </>
      )}

      {variant === 'landing-hero' && (
        <>
          <g id="backdrop-grid">
            <rect
              x="24"
              y="16"
              width="912"
              height="288"
              rx="20"
              fill="var(--muted)"
              fillOpacity="0.45"
              stroke="var(--border)"
              strokeWidth="2"
            />
            <circle
              cx="196"
              cy="160"
              r="96"
              fill="var(--primary)"
              fillOpacity="0.06"
            />
            <circle
              cx="480"
              cy="160"
              r="96"
              fill="var(--primary)"
              fillOpacity="0.08"
            />
            <circle
              cx="764"
              cy="160"
              r="96"
              fill="var(--primary)"
              fillOpacity="0.06"
            />
          </g>
          <g
            id="connector-paths"
            stroke="var(--primary)"
            strokeOpacity="0.55"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="6 6"
          >
            <path d="M 310 160 H 362" />
            <path d="M 598 160 H 650" />
          </g>
          <g
            id="panel-inventory"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="64"
              y="56"
              width="244"
              height="208"
              rx="14"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <rect
              x="88"
              y="80"
              width="196"
              height="96"
              rx="10"
              fill="var(--primary)"
              fillOpacity="0.08"
              stroke="var(--border)"
            />
            <rect
              x="132"
              y="96"
              width="44"
              height="80"
              rx="6"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <rect
              x="184"
              y="114"
              width="38"
              height="62"
              rx="6"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M 144 114 H 164 M 144 130 H 164 M 144 146 H 164"
              stroke="var(--primary)"
              strokeOpacity="0.7"
            />
            <path
              d="M 88 198 H 188 M 88 218 H 242 M 88 238 H 154"
              stroke="currentColor"
              strokeOpacity="0.28"
            />
            <rect
              x="220"
              y="192"
              width="64"
              height="22"
              rx="11"
              fill="var(--primary)"
              fillOpacity="0.16"
              stroke="var(--primary)"
              strokeOpacity="0.5"
            />
          </g>
          <g
            id="panel-whatsapp-inbox"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="358"
              y="44"
              width="244"
              height="232"
              rx="16"
              fill="var(--card)"
              stroke="var(--primary)"
              strokeOpacity="0.6"
            />
            <rect
              x="358"
              y="44"
              width="244"
              height="232"
              rx="16"
              fill="var(--primary)"
              fillOpacity="0.04"
            />
            <path
              d="M 402 82 H 530 A 14 14 0 0 1 544 96 V 120 A 14 14 0 0 1 530 134 H 416 L 392 146 L 397 134 A 14 14 0 0 1 388 120 V 96 A 14 14 0 0 1 402 82 Z"
              fill="var(--muted)"
              stroke="var(--border)"
            />
            <path
              d="M 412 104 H 512 M 412 118 H 474"
              stroke="currentColor"
              strokeOpacity="0.35"
            />
            <path
              d="M 432 162 H 558 A 14 14 0 0 1 572 176 V 202 A 14 14 0 0 1 558 216 H 552 L 560 228 L 538 216 H 432 A 14 14 0 0 1 418 202 V 176 A 14 14 0 0 1 432 162 Z"
              fill="var(--primary)"
              fillOpacity="0.14"
              stroke="var(--primary)"
            />
            <path d="M 442 184 H 542 M 442 198 H 504" stroke="var(--primary)" />
            <circle
              cx="404"
              cy="244"
              r="10"
              fill="var(--primary)"
              fillOpacity="0.16"
              stroke="var(--primary)"
            />
            <path d="M 424 244 H 556" stroke="var(--border)" />
          </g>
          <g
            id="panel-site-visit"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="652"
              y="56"
              width="244"
              height="208"
              rx="14"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <rect
              x="684"
              y="84"
              width="124"
              height="114"
              rx="10"
              fill="var(--muted)"
              fillOpacity="0.6"
              stroke="var(--border)"
            />
            <path
              d="M 684 114 H 808 M 714 76 V 92 M 778 76 V 92"
              stroke="currentColor"
              strokeOpacity="0.4"
            />
            <circle cx="716" cy="142" r="6" fill="var(--border)" />
            <circle
              cx="746"
              cy="142"
              r="6"
              fill="var(--primary)"
              fillOpacity="0.3"
              stroke="var(--primary)"
            />
            <circle cx="776" cy="142" r="6" fill="var(--border)" />
            <circle cx="716" cy="170" r="6" fill="var(--border)" />
            <circle cx="746" cy="170" r="6" fill="var(--border)" />
            <path
              d="M 842 104 C 826 104 814 116 814 132 C 814 154 842 180 842 180 C 842 180 870 154 870 132 C 870 116 858 104 842 104 Z"
              fill="var(--primary)"
              fillOpacity="0.16"
              stroke="var(--primary)"
            />
            <circle
              cx="842"
              cy="132"
              r="9"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <circle
              cx="826"
              cy="230"
              r="14"
              fill="var(--primary)"
              fillOpacity="0.16"
              stroke="var(--primary)"
            />
            <path d="M 820 230 L 824 234 L 833 225" stroke="var(--primary)" />
            <path
              d="M 684 224 H 790 M 684 240 H 756"
              stroke="currentColor"
              strokeOpacity="0.28"
            />
          </g>
        </>
      )}
    </svg>
  );
}

interface PageBannerProps {
  illustration?: React.ReactNode;
  variant?: PageBannerVariant;
  title: React.ReactNode;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  illustrationClassName?: string;
}

/**
 * Responsive page/section banner hosting an optional right-aligned vector
 * backdrop hidden below `md` (768px) so header copy stays unobstructed on mobile.
 */
export function PageBanner({
  illustration,
  variant,
  title,
  description,
  badge,
  action,
  children,
  className,
  illustrationClassName,
}: PageBannerProps) {
  const art =
    illustration ??
    (variant ? (
      <PageBannerIllustration
        variant={variant}
        className={cn('h-full w-full', illustrationClassName)}
      />
    ) : null);

  return (
    <div
      className={cn(
        'bg-card border-border relative overflow-hidden rounded-xl border p-4 motion-reduce:transition-none sm:p-5',
        className
      )}
    >
      {art ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-full items-center justify-end opacity-90 md:flex"
        >
          {art}
        </div>
      ) : null}
      <div className="relative z-10 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="max-w-2xl min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {title}
            {badge}
          </div>
          {description ? (
            <div className="text-muted-foreground mt-1 text-sm">
              {description}
            </div>
          ) : null}
          {children}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </div>
  );
}
