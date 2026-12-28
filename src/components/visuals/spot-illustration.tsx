'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type SpotIllustrationVariant =
  | 'overdue-alert'
  | 'workspace-unlinked'
  | 'whatsapp-disconnected'
  | 'access-restricted'
  | 'onboarding-complete';

interface SpotIllustrationProps {
  variant?: SpotIllustrationVariant;
  illustration?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: {
    label: React.ReactNode;
    onClick?: () => void;
  };
  className?: string;
}

/**
 * Compact 40-56px spot illustration for alert badges and callout headers.
 * Shrinks gracefully below 768px and optionally wraps title, description, and CTA.
 */
export function SpotIllustration({
  variant = 'overdue-alert',
  illustration,
  title,
  description,
  action,
  className,
}: SpotIllustrationProps) {
  const { visualSet } = useVisualSet();

  const art =
    illustration ??
    (visualSet === 'external' && variant === 'overdue-alert' ? (
      <ExternalSvg
        slotKey="dashboard-overdue-alert"
        decorative
        className="h-9 w-9 shrink-0 select-none motion-reduce:transition-none md:h-12 md:w-12"
      />
    ) : (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 56 56"
        fill="none"
        aria-hidden="true"
        className="h-9 w-9 shrink-0 select-none motion-reduce:transition-none md:h-12 md:w-12"
      >
        {variant === 'overdue-alert' && (
          <g strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <rect
              x="6"
              y="10"
              width="28"
              height="34"
              rx="6"
              fill="var(--primary-soft)"
              stroke="var(--primary)"
              strokeOpacity="0.4"
            />
            <path
              d="M12 20h14M12 26h11M12 32h9"
              stroke="var(--primary)"
              strokeOpacity="0.55"
            />
            <circle
              cx="34"
              cy="33"
              r="14"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M34 33V23a10 10 0 0 1 10 10H34Z"
              fill="var(--accent-amber-soft-2)"
            />
            <path d="M34 26v7l5 3" stroke="var(--accent-amber)" />
            <circle cx="34" cy="33" r="1.5" fill="var(--accent-amber)" />
            <circle
              cx="43"
              cy="15"
              r="7.5"
              fill="var(--card)"
              stroke="var(--sla-critical)"
            />
            <circle
              cx="43"
              cy="15"
              r="4.5"
              fill="var(--sla-critical)"
              fillOpacity="0.2"
            />
            <path d="M43 12.5v2.8M43 17.5h.01" stroke="var(--sla-critical)" />
          </g>
        )}

        {variant === 'workspace-unlinked' && (
          <g strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="28" cy="28" r="22" fill="var(--accent-amber-soft-2)" />
            <rect
              x="10"
              y="16"
              width="16"
              height="24"
              rx="4"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <rect
              x="30"
              y="16"
              width="16"
              height="24"
              rx="4"
              fill="var(--card)"
              stroke="var(--supporting)"
            />
            <path
              d="M24 28h8"
              stroke="var(--accent-amber)"
              strokeDasharray="2 3"
            />
            <circle
              cx="28"
              cy="28"
              r="6"
              fill="var(--card)"
              stroke="var(--accent-amber)"
            />
            <path d="M26 26l4 4M30 26l-4 4" stroke="var(--accent-amber)" />
          </g>
        )}

        {variant === 'whatsapp-disconnected' && (
          <g strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="28" cy="28" r="22" fill="var(--accent-amber-soft-2)" />
            <path
              d="M14 14h28a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6H24l-8 6v-6h-2a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6Z"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <path
              d="M22 25c3.5-3 8.5-3 12 0M25 30c2-1.5 4-1.5 6 0"
              stroke="var(--accent-amber)"
            />
            <path d="M20 33l16-14" stroke="var(--sla-critical)" />
          </g>
        )}

        {variant === 'access-restricted' && (
          <g strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="28" cy="28" r="22" fill="var(--primary-soft)" />
            <path d="M21 24v-4a7 7 0 0 1 14 0v4" stroke="var(--primary)" />
            <rect
              x="16"
              y="24"
              width="24"
              height="18"
              rx="5"
              fill="var(--card)"
              stroke="var(--primary)"
            />
            <circle cx="28" cy="32" r="2.2" fill="var(--accent-amber)" />
            <path d="M28 34.5v3" stroke="var(--accent-amber)" />
          </g>
        )}

        {variant === 'onboarding-complete' && (
          <g strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="28" cy="28" r="22" fill="var(--supporting-soft-2)" />
            <circle
              cx="28"
              cy="28"
              r="15"
              fill="var(--card)"
              stroke="var(--supporting)"
            />
            <path d="M21 28.5l4.5 4.5 9.5-10" stroke="var(--supporting)" />
            <path
              d="M44 10l1.5 3.5L49 15l-3.5 1.5L44 20l-1.5-3.5L39 15l3.5-1.5L44 10Z"
              fill="var(--accent-amber-soft-2)"
              stroke="var(--accent-amber)"
            />
          </g>
        )}
      </svg>
    ));

  if (!title && !description && !action) {
    return art ? (
      <span className={cn('inline-flex shrink-0', className)}>{art}</span>
    ) : null;
  }

  return (
    <div
      className={cn(
        'bg-card border-border flex items-center gap-3 rounded-lg border p-3 motion-reduce:transition-none',
        className
      )}
    >
      {art}
      <div className="min-w-0 flex-1">
        {title ? (
          <p className="text-foreground text-sm font-medium">{title}</p>
        ) : null}
        {description ? (
          <p className="text-muted-foreground text-xs">{description}</p>
        ) : null}
      </div>
      {action ? (
        <Button
          type="button"
          variant="outline"
          onClick={action.onClick}
          className="min-h-[44px] shrink-0"
        >
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}
