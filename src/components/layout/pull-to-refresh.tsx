'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

function getEffectiveScrollTop(el: HTMLElement | null): number {
  if (typeof window !== 'undefined' && window.scrollY > 0) {
    return window.scrollY;
  }
  let node: HTMLElement | null = el;
  while (node) {
    const style =
      typeof window !== 'undefined' ? window.getComputedStyle(node) : null;
    const isScrollable =
      node.scrollHeight > node.clientHeight &&
      (style?.overflowY === 'auto' || style?.overflowY === 'scroll');
    if (isScrollable && node.scrollTop > 0) {
      return node.scrollTop;
    }
    if (node.scrollTop > 0) {
      return node.scrollTop;
    }
    node = node.parentElement;
  }
  return 0;
}

export function PullToRefresh({
  children,
  onRefresh,
}: {
  children: ReactNode;
  onRefresh?: () => Promise<void> | void;
}) {
  const router = useRouter();
  const [isPulling, setIsPulling] = useState(false);
  const [pullProgress, setPullProgress] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let startY = 0;
    let startX = 0;
    const el = containerRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role="dialog"]')) {
        startY = 0;
        return;
      }
      // Check actual scrollable ancestor (<main>) as well as window.scrollY
      if (getEffectiveScrollTop(el) <= 0) {
        startY = e.touches[0].clientY;
        startX = e.touches[0].clientX;
      } else {
        startY = 0;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (startY === 0) return;
      const dy = e.touches[0].clientY - startY;
      const dx = Math.abs(e.touches[0].clientX - startX);

      // Pulling down while at scroll top (ignore horizontal swipes & micro-taps)
      if (dy > 8 && dy > dx && getEffectiveScrollTop(el) <= 0) {
        if (e.cancelable) e.preventDefault();

        setPullProgress(Math.min(dy / 2.5, 60));
        setIsPulling(true);
      } else if (dy < 0 || getEffectiveScrollTop(el) > 0) {
        startY = 0;
      }
    };

    const onTouchEnd = async () => {
      if (pullProgress >= 50) {
        // Trigger haptic feedback if supported
        if ('vibrate' in navigator) {
          navigator.vibrate(50);
        }
        if (onRefresh) {
          await onRefresh();
        } else {
          // Refresh the current route
          router.refresh();
        }
      }
      setIsPulling(false);
      setPullProgress(0);
      startY = 0;
    };

    // passive: false is required to call e.preventDefault() in touchmove
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [pullProgress, router, onRefresh]);

  return (
    <div ref={containerRef} className="relative min-h-full w-full bg-inherit">
      {isPulling && (
        <div
          className="text-muted-foreground pointer-events-none absolute top-0 left-0 z-50 flex w-full items-center justify-center"
          style={{ height: `${pullProgress}px`, opacity: pullProgress / 60 }}
        >
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      )}
      <div
        style={
          isPulling ? { transform: `translateY(${pullProgress}px)` } : undefined
        }
        className={isPulling ? '' : 'transition-transform duration-300'}
      >
        {children}
      </div>
    </div>
  );
}
