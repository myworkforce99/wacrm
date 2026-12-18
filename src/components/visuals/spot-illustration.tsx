'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

export type SpotIllustrationVariant = 'overdue-alert';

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
    (visualSet === 'external' ? (
      <ExternalSvg
        slotKey="dashboard-overdue-alert"
        decorative
        className="h-9 w-9 shrink-0 select-none motion-reduce:transition-none md:h-12 md:w-12"
      />
    ) : variant === 'overdue-alert' ? (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 56 56"
        fill="none"
        aria-hidden="true"
        className="h-9 w-9 shrink-0 select-none motion-reduce:transition-none md:h-12 md:w-12"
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
    ) : null);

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
