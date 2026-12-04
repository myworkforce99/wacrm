import { META_WHATSAPP_GRAPH_VERSION } from '@/lib/meta/constants';

declare global {
  interface Window {
    fbAsyncInit?: () => void;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    FB?: any;
  }
}

let fbSdkPromise: Promise<void> | null = null;

export function loadFacebookSdk(appId: string): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }

  if (window.FB) {
    try {
      window.FB.init({
        appId,
        cookie: true,
        xfbml: false,
        version: META_WHATSAPP_GRAPH_VERSION,
      });
    } catch (err) {
      console.warn('[fb-sdk] FB.init re-initialization warning:', err);
    }
    return Promise.resolve();
  }

  if (fbSdkPromise) {
    return fbSdkPromise;
  }

  fbSdkPromise = new Promise<void>((resolve, reject) => {
    window.fbAsyncInit = function () {
      try {
        window.FB.init({
          appId,
          cookie: true,
          xfbml: false,
          version: META_WHATSAPP_GRAPH_VERSION,
        });
        resolve();
      } catch (err) {
        reject(err);
      }
    };

    const existingScript = document.getElementById('facebook-jssdk');
    if (existingScript) {
      if (window.FB) resolve();
      return;
    }

    const script = document.createElement('script');
    script.id = 'facebook-jssdk';
    script.src = 'https://connect.facebook.net/en_US/sdk.js';
    script.async = true;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => {
      fbSdkPromise = null;
      script.remove();
      reject(new Error('Failed to load Facebook SDK'));
    };
    document.body.appendChild(script);
  });

  return fbSdkPromise;
}
