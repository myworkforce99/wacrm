import React from 'react';

interface PageHeaderProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode; // "+ Add Lead" button etc.
}

export function PageHeader({ title, subtitle, action }: PageHeaderProps) {
  if (!title && !subtitle && !action) return null;

  return (
    <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
      {(title || subtitle) && (
        <div className="min-w-0 flex-1">
          {title && (
            <div className="text-foreground text-xl font-semibold">{title}</div>
          )}
          {subtitle && (
            <p className="text-muted-foreground text-sm">{subtitle}</p>
          )}
        </div>
      )}
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
