'use client';

import * as React from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { useVisualSet } from '@/hooks/use-visual-set';
import { ExternalSvg } from './external-svgs';

interface AuthSidePanelProps {
  className?: string;
  alt?: string;
  decorative?: boolean;
}

/**
 * Split-screen architectural illustration for desktop `(auth)` views.
 * Uses `next/image` (lazy-loaded) for the chat WebP pair and swaps to the
 * external architectural SVG when `visualSet === 'external'`.
 */
export function AuthSidePanel({
  className,
  alt = '',
  decorative = true,
}: AuthSidePanelProps) {
  const { visualSet } = useVisualSet();

  if (visualSet === 'external') {
    return (
      <div
        className={cn(
          'bg-card border-border relative hidden h-full w-full items-center justify-center overflow-hidden rounded-2xl border p-6 motion-reduce:transition-none lg:flex',
          className
        )}
      >
        <ExternalSvg
          slotKey="auth-login-signup-panel"
          decorative={decorative}
          title={decorative ? undefined : alt}
          className="h-full max-h-[680px] w-full"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'bg-muted/40 border-border relative hidden h-full w-full overflow-hidden rounded-2xl border motion-reduce:transition-none lg:block',
        className
      )}
    >
      <Image
        src="/visuals/auth/login-side-light.webp"
        alt={decorative ? '' : alt}
        aria-hidden={decorative ? true : undefined}
        width={640}
        height={900}
        loading="eager"
        className="h-full w-full object-cover object-bottom [[data-mode='dark']_&]:hidden"
      />
      <Image
        src="/visuals/auth/login-side-dark.webp"
        alt={decorative ? '' : alt}
        aria-hidden={decorative ? true : undefined}
        width={640}
        height={900}
        loading="eager"
        className="hidden h-full w-full object-cover object-bottom [[data-mode='dark']_&]:block"
      />
    </div>
  );
}

/**
 * Centered split-screen wrapper for auth pages (`/login`, `/signup`,
 * `/forgot-password`). Renders single-column on `< lg` and 2-column with
 * `AuthSidePanel` on `lg+`.
 */
export function AuthSplitLayout({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'bg-background flex min-h-screen items-center justify-center px-4 py-8',
        className
      )}
    >
      <div className="grid w-full max-w-md items-stretch gap-8 lg:max-w-5xl lg:grid-cols-2">
        <div className="flex items-center justify-center">{children}</div>
        <AuthSidePanel className="min-h-[540px]" />
      </div>
    </div>
  );
}
