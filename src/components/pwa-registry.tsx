'use client';

import { useEffect } from 'react';

export function PwaRegistry() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const registerServiceWorker = () => {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((registration) => {
          // Force a background update check on mount so browsers holding an
          // older cached service worker/offline shell upgrade immediately.
          registration.update().catch(() => {});
        })
        .catch((err) => {
          console.log('ServiceWorker registration failed: ', err);
        });
    };

    if (document.readyState === 'complete') {
      registerServiceWorker();
      return;
    }

    window.addEventListener('load', registerServiceWorker, { once: true });
    return () => {
      window.removeEventListener('load', registerServiceWorker);
    };
  }, []);

  return null;
}
