'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import { APP_NAME } from '@/lib/brand';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <title>{APP_NAME}</title>
      </head>
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
          fontFamily:
            'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          backgroundColor: '#f9fafb',
          color: '#111827',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '28rem',
            borderRadius: '1rem',
            border: '1px solid #e5e7eb',
            backgroundColor: '#ffffff',
            padding: '2rem 1.5rem',
            textAlign: 'center',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
          }}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 200 140"
            fill="none"
            aria-hidden="true"
            style={{ width: '9rem', height: 'auto', margin: '0 auto 0.75rem' }}
          >
            <circle cx="100" cy="70" r="54" fill="rgba(37, 99, 235, 0.1)" />
            <path
              d="M28 118h144"
              stroke="#e5e7eb"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <rect
              x="44"
              y="36"
              width="112"
              height="76"
              rx="12"
              fill="#ffffff"
              stroke="#e5e7eb"
              strokeWidth="2"
            />
            <path d="M44 54h112" stroke="#e5e7eb" strokeWidth="2" />
            <circle cx="57" cy="45" r="2.5" fill="#ef4444" />
            <circle cx="66" cy="45" r="2.5" fill="#f59e0b" />
            <circle cx="75" cy="45" r="2.5" fill="#0d9488" />
            <path
              d="M100 64l18 32H82l18-32Z"
              fill="rgba(245, 158, 11, 0.18)"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M100 74v8M100 87h.01"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <h1 style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            Something went wrong
          </h1>
          <p
            style={{
              marginTop: '0.5rem',
              fontSize: '0.875rem',
              lineHeight: 1.5,
              color: '#6b7280',
            }}
          >
            An unexpected error occurred. Please try again or return to the
            dashboard.
          </p>
          {error.digest ? (
            <p
              style={{
                marginTop: '0.75rem',
                fontSize: '0.75rem',
                fontFamily: 'monospace',
                color: '#6b7280',
              }}
            >
              Error ID: {error.digest}
            </p>
          ) : null}
          <div
            style={{
              marginTop: '1.5rem',
              display: 'flex',
              justifyContent: 'center',
              gap: '0.625rem',
              flexWrap: 'wrap',
            }}
          >
            {reset ? (
              <button
                type="button"
                onClick={() => reset()}
                style={{
                  border: 'none',
                  borderRadius: '0.5rem',
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  padding: '0.5rem 1rem',
                  fontSize: '0.875rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Try again
              </button>
            ) : null}
            <a
              href="/dashboard"
              style={{
                border: '1px solid #e5e7eb',
                borderRadius: '0.5rem',
                backgroundColor: '#ffffff',
                color: '#111827',
                padding: '0.5rem 1rem',
                fontSize: '0.875rem',
                fontWeight: 500,
                textDecoration: 'none',
              }}
            >
              Back to dashboard
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
