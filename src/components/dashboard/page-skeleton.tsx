import { cn } from '@/lib/utils';
import { Skeleton, SkeletonCard } from './skeleton';

/**
 * Shared route-transition loading placeholder rendered both by Next.js
 * `(dashboard)/loading.tsx` during async RSC streaming and inside
 * `DashboardShell` during client `useTransition` navigations so stale
 * content never lingers behind a closing mobile sheet.
 */
export function DashboardPageSkeleton({
  label = 'Loading',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn('flex w-full flex-col gap-6', className)}
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <div className="border-border/70 bg-card rounded-xl border p-5 shadow-xs">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="mt-2.5 h-4 w-72 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
      <div className="border-border/70 bg-card space-y-3 rounded-xl border p-4 shadow-xs">
        <Skeleton className="h-10 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
      </div>
    </div>
  );
}
