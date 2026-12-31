'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type PageBannerVariant =
  | 'dashboard-welcome'
  | 'universal-email'
  | 'landing-hero'
  | 'agents-hub'
  | 'broadcasts-hub'
  | 'automations-hub'
  | 'flows-hub'
  | 'social-hub';

interface PageBannerIllustrationProps {
  variant: PageBannerVariant;
  className?: string;
  title?: string;
  decorative?: boolean;
}

const VIEWBOX_BY_VARIANT: Record<PageBannerVariant, string> = {
  'dashboard-welcome': '720 20 470 218',
  'universal-email': '0 0 180 84',
  'landing-hero': '0 0 960 320',
  'agents-hub': '828 14 334 172',
  'broadcasts-hub': '820 14 330 172',
  'automations-hub': '822 14 322 172',
  'flows-hub': '798 14 332 172',
  'social-hub': '830 14 310 172',
};

const EXTERNAL_KEY_BY_VARIANT: Partial<Record<PageBannerVariant, string>> = {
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
  const externalKey = EXTERNAL_KEY_BY_VARIANT[variant];

  if (visualSet === 'external' && externalKey) {
    return (
      <ExternalSvg
        slotKey={externalKey}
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
            <ellipse
              cx="972"
              cy="220"
              rx="212"
              ry="14"
              fill="var(--primary-soft)"
            />
            <circle cx="972" cy="126" r="88" fill="var(--supporting-soft)" />
            <path
              d="M724 220h460"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect
              x="772"
              y="122"
              width="66"
              height="98"
              rx="10"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M790 144h30M790 162h30M790 180h30M790 198h30"
              stroke="var(--border)"
            />
            <rect
              x="852"
              y="74"
              width="94"
              height="146"
              rx="10"
              fill="var(--primary-soft)"
              stroke="var(--primary)"
              strokeOpacity="0.65"
            />
            <path
              d="M876 74V60a6 6 0 0 1 6-6h34a6 6 0 0 1 6 6v14"
              stroke="var(--primary)"
              strokeOpacity="0.65"
            />
            <path
              d="M870 98h58M870 118h58M870 138h58M870 158h58M870 178h58"
              stroke="var(--primary)"
              strokeOpacity="0.4"
            />
            <rect
              x="889"
              y="194"
              width="20"
              height="26"
              rx="4"
              fill="var(--primary-soft-2)"
              stroke="var(--primary)"
            />
            <rect
              x="958"
              y="46"
              width="96"
              height="174"
              rx="10"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M982 46V32a6 6 0 0 1 6-6h36a6 6 0 0 1 6 6v14"
              stroke="var(--primary)"
            />
            <path
              d="M976 74h22M1014 74h22M976 98h22M1014 98h22M976 122h22M1014 122h22M976 146h22M1014 146h22M976 170h22M1014 170h22"
              stroke="var(--primary)"
              strokeOpacity="0.45"
            />
            <rect
              x="996"
              y="194"
              width="20"
              height="26"
              rx="4"
              fill="var(--supporting-soft)"
              stroke="var(--supporting)"
            />
            <rect
              x="1066"
              y="102"
              width="76"
              height="118"
              rx="10"
              fill="var(--card)"
              stroke="var(--border)"
            />
            <path
              d="M1082 124h44M1082 146h44M1082 168h44M1082 190h44"
              stroke="var(--border)"
            />
            {/* Supporting WhatsApp / CRM chat bubble */}
            <path
              d="M768 40h74a12 12 0 0 1 12 12v32a12 12 0 0 1-12 12h-50l-18 12V96h-6a12 12 0 0 1-12-12V52a12 12 0 0 1 12-12Z"
              fill="var(--supporting-soft-2)"
              stroke="var(--supporting)"
            />
            <path
              d="M776 62h56M776 76h38M824 76l4 4 8-8"
              stroke="var(--supporting)"
            />
            {/* Warm Amber property handover key */}
            <circle
              cx="1104"
              cy="54"
              r="14"
              fill="var(--accent-amber-soft-2)"
              stroke="var(--accent-amber)"
            />
            <circle
              cx="1104"
              cy="54"
              r="5"
              fill="var(--card)"
              stroke="var(--accent-amber)"
            />
            <path
              d="M1118 54h46M1148 54v10M1158 54v7"
              stroke="var(--accent-amber)"
            />
          </g>
        </>
      )}

      {variant === 'universal-email' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="12"
            y="22"
            width="50"
            height="38"
            rx="7"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <path d="M14 26l23 18 23-18" stroke="var(--primary)" />
          <path
            d="M68 35c14 0 16-9 32-9m-5-5 5 5-5 5"
            stroke="var(--supporting)"
          />
          <path
            d="M68 47c14 0 16 9 32 9m-5-5 5 5-5 5"
            stroke="var(--supporting)"
            strokeOpacity="0.55"
          />
          <rect
            x="108"
            y="12"
            width="60"
            height="60"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M138 22a13 13 0 0 0-13 13c0 10 13 21 13 21s13-11 13-21a13 13 0 0 0-13-13Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <path
            d="M133 36l5-5 5 5v5h-10v-5Z"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M122 62h32" stroke="var(--border)" />
          <circle cx="162" cy="18" r="5" fill="var(--supporting)" />
        </g>
      )}

      {variant === 'landing-hero' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M300 160h60"
            stroke="var(--supporting)"
            strokeDasharray="6 6"
          />
          <path d="M352 153l8 7-8 7" stroke="var(--supporting)" />
          <circle
            cx="330"
            cy="160"
            r="5"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M600 160h60"
            stroke="var(--supporting)"
            strokeDasharray="6 6"
          />
          <path d="M652 153l8 7-8 7" stroke="var(--supporting)" />
          <circle
            cx="630"
            cy="160"
            r="5"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          {/* Left card: Property Listings */}
          <rect
            x="36"
            y="34"
            width="264"
            height="252"
            rx="14"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <path d="M60 184h216" stroke="var(--border)" />
          <rect
            x="74"
            y="106"
            width="44"
            height="78"
            rx="6"
            fill="var(--primary-soft)"
            stroke="var(--border)"
          />
          <rect
            x="118"
            y="58"
            width="88"
            height="126"
            rx="8"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <path
            d="M136 80h52M136 100h52M136 120h52M136 140h52"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <rect
            x="206"
            y="94"
            width="52"
            height="90"
            rx="6"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <rect
            x="60"
            y="200"
            width="216"
            height="62"
            rx="10"
            fill="var(--card-2)"
            stroke="var(--border)"
          />
          <path
            d="M244 214l14 6v12c0 8-6 14-14 17-8-3-14-9-14-17v-12l14-6Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M239 232l3.5 3.5 6.5-6.5" stroke="var(--supporting)" />
          {/* Middle card: WhatsApp Inquiry */}
          <rect
            x="360"
            y="22"
            width="240"
            height="276"
            rx="14"
            fill="var(--card)"
            stroke="var(--primary)"
            strokeOpacity="0.65"
          />
          <path
            d="M392 48h112a10 10 0 0 1 10 10v26a10 10 0 0 1-10 10h-92l-18 10V94h-2a10 10 0 0 1-10-10V58a10 10 0 0 1 10-10Z"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <path d="M402 66h86M402 78h60" stroke="var(--primary)" />
          <path
            d="M454 114h114a10 10 0 0 1 10 10v28a10 10 0 0 1-10 10h-4v12l-18-12h-92a10 10 0 0 1-10-10v-28a10 10 0 0 1 10-10Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M464 134h90M464 146h62M542 146l4 4 8-8"
            stroke="var(--supporting)"
          />
          <rect
            x="394"
            y="198"
            width="172"
            height="70"
            rx="12"
            fill="var(--card-2)"
            stroke="var(--supporting)"
          />
          <circle
            cx="428"
            cy="233"
            r="18"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M422 225h12M422 230h12M424 225h3.5c4 0 4 9-3.5 9l8.5 8"
            stroke="var(--supporting)"
          />
          <path
            d="M458 224h86M458 238h60"
            stroke="var(--muted-foreground)"
            strokeOpacity="0.55"
          />
          {/* Right card: Site Visit Booked */}
          <rect
            x="660"
            y="34"
            width="264"
            height="252"
            rx="14"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <rect
            x="684"
            y="62"
            width="146"
            height="122"
            rx="12"
            fill="var(--card-2)"
            stroke="var(--primary)"
          />
          <path
            d="M684 74a12 12 0 0 1 12-12h122a12 12 0 0 1 12 12v18H684V74Z"
            fill="var(--accent-amber-soft-2)"
          />
          <path d="M684 92h146M714 52v16M800 52v16" stroke="var(--primary)" />
          <rect
            x="786"
            y="106"
            width="22"
            height="18"
            rx="4"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path
            d="M858 58a32 32 0 0 0-32 32c0 24 32 54 32 54s32-30 32-54a32 32 0 0 0-32-32Z"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path
            d="M846 92l12-11 12 11v12h-24V92Z"
            fill="var(--card)"
            stroke="var(--accent-amber)"
          />
          <rect
            x="684"
            y="202"
            width="216"
            height="60"
            rx="10"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <circle
            cx="716"
            cy="232"
            r="16"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M708 232l6 6 11-12" stroke="var(--supporting)" />
          <path d="M746 224h110M746 239h78" stroke="var(--supporting)" />
        </g>
      )}

      {variant === 'agents-hub' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="1010" cy="100" r="82" fill="var(--primary-soft)" />
          <rect
            x="840"
            y="42"
            width="92"
            height="116"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <rect
            x="856"
            y="58"
            width="60"
            height="46"
            rx="6"
            fill="var(--primary-soft)"
            stroke="var(--primary)"
          />
          <path d="M856 122h56M856 136h38" stroke="var(--border)" />
          <path
            d="M936 96h42"
            stroke="var(--supporting)"
            strokeDasharray="4 4"
          />
          <path
            d="M986 38h140a12 12 0 0 1 12 12v62a12 12 0 0 1-12 12h-92l-26 16v-16h-22a12 12 0 0 1-12-12V50a12 12 0 0 1 12-12Z"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path
            d="M1018 58l4 12 12 4-12 4-4 12-4-12-12-4 12-4 4-12Z"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
          <path d="M1048 70h64M1048 86h46" stroke="var(--supporting)" />
          <circle
            cx="1136"
            cy="144"
            r="14"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
        </g>
      )}

      {variant === 'broadcasts-hub' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="1010" cy="100" r="82" fill="var(--supporting-soft)" />
          <path
            d="M838 92h34l48-28v76l-48-28h-34a8 8 0 0 1-8-8v-4a8 8 0 0 1 8-8Z"
            fill="var(--primary-soft-2)"
            stroke="var(--primary)"
          />
          <path
            d="M936 78c12 10 12 34 0 44M952 64c20 18 20 54 0 72"
            stroke="var(--supporting)"
          />
          <rect
            x="994"
            y="36"
            width="146"
            height="54"
            rx="10"
            fill="var(--card)"
            stroke="var(--supporting)"
          />
          <path d="M1012 58h86M1012 72h58" stroke="var(--supporting)" />
          <rect
            x="994"
            y="108"
            width="146"
            height="54"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M1012 130h96M1012 144h66" stroke="var(--primary)" />
        </g>
      )}

      {variant === 'automations-hub' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="1010" cy="100" r="82" fill="var(--primary-soft)" />
          <rect
            x="832"
            y="46"
            width="92"
            height="108"
            rx="12"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path
            d="M880 68l-16 28h16l-6 28 20-34h-16l2-22Z"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path
            d="M928 100h56"
            stroke="var(--supporting)"
            strokeDasharray="4 4"
          />
          <rect
            x="988"
            y="50"
            width="146"
            height="100"
            rx="12"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <path
            d="M1018 86l12 12 24-24M1018 118h84"
            stroke="var(--supporting)"
          />
        </g>
      )}

      {variant === 'flows-hub' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="1010" cy="100" r="82" fill="var(--primary-soft)" />
          <path
            d="M884 74h48c10 0 14 8 14 20v12c0 12 4 20 14 20h44"
            stroke="var(--primary)"
            strokeDasharray="5 5"
          />
          <rect
            x="808"
            y="46"
            width="76"
            height="54"
            rx="10"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <path d="M826 73h40" stroke="var(--primary)" />
          <rect
            x="914"
            y="74"
            width="86"
            height="54"
            rx="10"
            fill="var(--supporting-soft-2)"
            stroke="var(--supporting)"
          />
          <path d="M934 101h46" stroke="var(--supporting)" />
          <rect
            x="1028"
            y="98"
            width="92"
            height="56"
            rx="10"
            fill="var(--card)"
            stroke="var(--accent-amber)"
          />
          <circle
            cx="1074"
            cy="126"
            r="10"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
        </g>
      )}

      {variant === 'social-hub' && (
        <g strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="1010" cy="100" r="82" fill="var(--supporting-soft)" />
          <rect
            x="840"
            y="38"
            width="136"
            height="124"
            rx="12"
            fill="var(--card)"
            stroke="var(--primary)"
          />
          <rect
            x="858"
            y="56"
            width="100"
            height="62"
            rx="8"
            fill="var(--supporting-soft)"
            stroke="var(--supporting)"
          />
          <path
            d="M874 104l22-24 18 18 12-12 16 18"
            stroke="var(--supporting)"
          />
          <path d="M858 136h68" stroke="var(--primary)" strokeOpacity="0.6" />
          <rect
            x="998"
            y="52"
            width="132"
            height="96"
            rx="12"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <circle
            cx="1032"
            cy="86"
            r="14"
            fill="var(--accent-amber-soft-2)"
            stroke="var(--accent-amber)"
          />
          <path
            d="M1058 82h50M1058 96h36M1020 122h86"
            stroke="var(--primary)"
            strokeOpacity="0.55"
          />
        </g>
      )}
    </svg>
  );
}

interface PageBannerProps {
  illustration?: React.ReactNode;
  variant?: PageBannerVariant;
  title?: React.ReactNode;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  illustrationClassName?: string;
}

/**
 * Responsive page/section banner hosting an optional vector illustration
 * centered between the left title/description block and right action controls
 * on `lg+` (1024px+), hidden on smaller screens so copy never cramps.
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
        className={cn(
          'h-20 w-auto max-w-full xl:h-24 [&>svg]:h-full [&>svg]:w-auto',
          illustrationClassName
        )}
      />
    ) : null);

  return (
    <div
      className={cn(
        'bg-card border-border relative overflow-hidden rounded-xl border p-4 motion-reduce:transition-none sm:p-5',
        className
      )}
    >
      <div className="relative z-10 flex flex-col justify-between gap-3 sm:flex-row sm:items-center lg:gap-6">
        <div
          className={cn('min-w-0', art ? 'lg:max-w-md xl:max-w-lg' : 'flex-1')}
        >
          {(title || badge) && (
            <div className="flex flex-wrap items-center gap-2">
              {title}
              {badge}
            </div>
          )}
          {description ? (
            <div
              className={cn(
                'text-muted-foreground text-sm',
                title || badge ? 'mt-1' : ''
              )}
            >
              {description}
            </div>
          ) : null}
          {children}
        </div>
        {art ? (
          <div
            aria-hidden="true"
            className="pointer-events-none hidden min-w-0 flex-1 items-center justify-center px-2 opacity-90 select-none lg:flex"
          >
            {art}
          </div>
        ) : null}
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </div>
  );
}
