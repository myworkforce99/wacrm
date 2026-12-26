'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Sparkles, EyeOff, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useVisualSet, type VisualSet } from '@/hooks/use-visual-set';

/**
 * Segmented switch for toggling between the in-chat generated SVG/WebP set
 * and the external `temp_wacrm_svgs.js` SVG library.
 */
export function VisualSetToggle({ className }: { className?: string }) {
  const { visualSet, setVisualSet } = useVisualSet();
  const t = useTranslations('Visuals.switcher');

  const options: Array<{ id: VisualSet; label: string }> = [
    { id: 'chat', label: t('chatLabel') },
    { id: 'external', label: t('externalLabel') },
  ];

  return (
    <div
      role="radiogroup"
      aria-label={t('ariaLabel')}
      className={cn(
        'bg-muted/60 border-border inline-flex items-center gap-1 rounded-lg border p-1',
        className
      )}
    >
      {options.map((opt) => {
        const active = visualSet === opt.id;
        return (
          <Button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            variant={active ? 'default' : 'ghost'}
            onClick={() => setVisualSet(opt.id)}
            className="min-h-[44px] px-3 text-xs font-medium motion-reduce:transition-none"
          >
            {opt.label}
          </Button>
        );
      })}
    </div>
  );
}

/**
 * Compact floating switcher pill for live side-by-side testing on any page.
 * Positioned safely above the mobile BottomNav and collapsible when not needed.
 */
export function VisualSetFloatingToggle() {
  const { visualSet, toggleVisualSet } = useVisualSet();
  const t = useTranslations('Visuals.switcher');
  const [collapsed, setCollapsed] = React.useState(false);

  if (collapsed) {
    return (
      <div className="fixed right-3 bottom-20 z-50 md:right-4 md:bottom-4 print:hidden">
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          onClick={() => setCollapsed(false)}
          aria-label={t('expandAria')}
          title={t('expandAria')}
          className="bg-card/95 border-border min-h-[44px] min-w-[44px] rounded-full shadow-md backdrop-blur"
        >
          <Eye className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <div
      data-testid="visual-set-floating-toggle"
      className="bg-card/95 border-border fixed right-3 bottom-20 z-50 flex items-center gap-1.5 rounded-full border p-1 pl-3 shadow-md backdrop-blur md:right-4 md:bottom-4 print:hidden"
    >
      <Sparkles
        className="text-primary h-3.5 w-3.5 shrink-0"
        aria-hidden="true"
      />
      <span className="text-muted-foreground hidden text-xs font-medium sm:inline">
        {t('prefix')}
      </span>
      <Button
        type="button"
        variant="secondary"
        onClick={toggleVisualSet}
        aria-label={t('toggleAria', {
          current: visualSet === 'chat' ? t('chatLabel') : t('externalLabel'),
        })}
        className="min-h-[44px] rounded-full px-3 text-xs font-semibold motion-reduce:transition-none"
      >
        {visualSet === 'chat' ? t('chatLabel') : t('externalLabel')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        onClick={() => setCollapsed(true)}
        aria-label={t('collapseAria')}
        title={t('collapseAria')}
        className="min-h-[44px] min-w-[44px] rounded-full"
      >
        <EyeOff className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
