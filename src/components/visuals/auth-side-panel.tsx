import * as React from 'react';
import { cn } from '@/lib/utils';

interface AuthSidePanelProps {
  className?: string;
  alt?: string;
  decorative?: boolean;
}

/**
 * Split-screen architectural illustration for desktop `(auth)` views.
 * Renders light and dark WebP variants controlled via `html[data-mode]` / `.dark`.
 */
export function AuthSidePanel({
  className,
  alt = '',
  decorative = true,
}: AuthSidePanelProps) {
  return (
    <div
      className={cn(
        'bg-muted/40 border-border relative hidden h-full w-full overflow-hidden rounded-2xl border lg:block',
        className
      )}
    >
      {/* Light mode variant */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/visuals/auth/login-side-light.webp"
        alt={decorative ? '' : alt}
        aria-hidden={decorative ? true : undefined}
        className="h-full w-full object-cover object-bottom [[data-mode='dark']_&]:hidden"
      />
      {/* Dark mode variant */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/visuals/auth/login-side-dark.webp"
        alt={decorative ? '' : alt}
        aria-hidden={decorative ? true : undefined}
        className="hidden h-full w-full object-cover object-bottom [[data-mode='dark']_&]:block"
      />
    </div>
  );
}
