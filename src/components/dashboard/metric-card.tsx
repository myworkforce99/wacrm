import Link from 'next/link';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import type { ComponentType } from 'react';
import { cn } from '@/lib/utils';
import { CardBackdrop, type CardBackdropMotif } from '@/components/visuals';

interface MetricCardProps {
  title: string;
  /** Pre-formatted value for display (e.g. "42" or "$1,250"). */
  value: string;
  icon?: ComponentType<{ className?: string }>;
  iconClassName?: string;
  iconBgClassName?: string;
  href?: string;
  onClick?: () => void;
  isActive?: boolean;
  /**
   * Delta-mode secondary row: arrow + delta text. Omit when the metric
   * doesn't have a sensible comparison (e.g. total pipeline value).
   */
  delta?: {
    /** Positive / negative / zero drives arrow + color. */
    sign: number;
    /** Pre-formatted delta, e.g. "+3 vs yesterday". */
    label: string;
  };
  /** Used instead of `delta` when the metric has a static subtitle. */
  subtitle?: string;
  /** Optional class name to override subtitle color. */
  subtitleClassName?: string;
  /** Low-opacity decorative corner motif hidden under 768px. */
  backdropMotif?: CardBackdropMotif;
  /** Optional compact spot illustration shown beside the metric. */
  spotIllustration?: React.ReactNode;
}

export function MetricCard({
  title,
  value,
  icon: Icon,
  iconClassName,
  iconBgClassName,
  href,
  onClick,
  isActive,
  delta,
  subtitle,
  subtitleClassName,
  backdropMotif,
  spotIllustration,
}: MetricCardProps) {
  const interactive = Boolean(href || onClick);
  const content = (
    <div
      className={cn(
        'border-border/80 bg-card relative overflow-hidden rounded-xl border p-4 shadow-xs transition-all motion-reduce:transition-none',
        interactive && 'hover:border-primary/40 cursor-pointer hover:shadow-md',
        isActive && 'border-primary ring-primary/30 ring-2'
      )}
    >
      {backdropMotif ? <CardBackdrop motif={backdropMotif} /> : null}
      <div
        className={cn(
          'relative z-10 flex items-center justify-between gap-2',
          backdropMotif && 'md:pr-20'
        )}
      >
        <p className="text-muted-foreground truncate text-xs font-medium tracking-wide uppercase">
          {title}
        </p>
        {spotIllustration ? (
          spotIllustration
        ) : !backdropMotif && Icon ? (
          <div
            className={cn(
              'bg-muted text-muted-foreground flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
              iconBgClassName
            )}
          >
            <Icon className={cn('h-4 w-4', iconClassName)} />
          </div>
        ) : null}
      </div>
      <div
        className={cn(
          'relative z-10 mt-2.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1',
          backdropMotif && 'md:pr-22'
        )}
      >
        <p className="text-foreground shrink-0 text-2xl leading-none font-bold tracking-tight whitespace-nowrap tabular-nums">
          {value}
        </p>
        {delta ? (
          <DeltaRow sign={delta.sign} label={delta.label} />
        ) : subtitle ? (
          <p
            className={cn(
              'min-w-0 truncate text-xs',
              subtitleClassName || 'text-muted-foreground'
            )}
          >
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block">
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={isActive}
        className="block w-full text-left"
      >
        {content}
      </button>
    );
  }

  return content;
}

function DeltaRow({ sign, label }: { sign: number; label: string }) {
  const tone =
    sign > 0
      ? 'text-primary'
      : sign < 0
        ? 'text-red-400'
        : 'text-muted-foreground';
  const Arrow = sign > 0 ? ArrowUp : sign < 0 ? ArrowDown : Minus;
  return (
    <div className={cn('flex min-w-0 items-center gap-1 text-xs', tone)}>
      <Arrow className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="truncate tabular-nums">{label}</span>
    </div>
  );
}
