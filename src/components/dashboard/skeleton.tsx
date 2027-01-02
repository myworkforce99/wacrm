import { cn } from '@/lib/utils';

/**
 * Shared skeleton primitive — a pulsing slate block sized to whatever
 * container it's dropped into. Used by every dashboard widget while
 * its data fetches.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('bg-muted animate-pulse rounded-md', className)} />;
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'border-border/80 bg-card rounded-xl border p-4 shadow-xs',
        className
      )}
    >
      <Skeleton className="h-3.5 w-28" />
      <Skeleton className="mt-3 h-7 w-24" />
    </div>
  );
}
