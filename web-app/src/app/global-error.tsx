'use client';

import React from 'react';

/**
 * Global Error Boundary for Next.js App Router.
 *
 * CRITICAL: This file MUST have 'use client' at the top because:
 * 1. It uses React hooks (useState via error boundary)
 * 2. It replaces the ENTIRE root layout including <html> and <body>
 * 3. Next.js prerenders this page at build time — without 'use client',
 *    hooks like useContext resolve to null and crash the build.
 *
 * This file is required by Next.js 16+ for production builds.
 * Without it, the default global-error handler crashes during prerendering
 * with: TypeError: Cannot read properties of null (reading 'useContext')
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#09090b',
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        }}
      >
        <div
          style={{
            maxWidth: '28rem',
            padding: '2rem',
            borderRadius: '1rem',
            border: '1px solid #27272a',
            backgroundColor: 'rgba(24, 24, 27, 0.5)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            textAlign: 'center',
          }}
        >
          <p
            style={{
              fontSize: '0.875rem',
              fontWeight: 600,
              color: '#ef4444',
              margin: '0 0 1rem 0',
            }}
          >
            Something went wrong
          </p>
          <h1
            style={{
              fontSize: '1.875rem',
              fontWeight: 700,
              color: '#ffffff',
              margin: '0 0 1.5rem 0',
              lineHeight: 1.2,
            }}
          >
            Application Error
          </h1>
          <p
            style={{
              fontSize: '0.875rem',
              color: '#a1a1aa',
              margin: '0 0 2rem 0',
              lineHeight: 1.6,
            }}
          >
            An unexpected error occurred. Our team has been notified and is
            working on a fix. Please try again.
          </p>
          {error?.digest && (
            <p
              style={{
                fontSize: '0.75rem',
                color: '#52525b',
                margin: '0 0 1.5rem 0',
                fontFamily: 'monospace',
              }}
            >
              Error ID: {error.digest}
            </p>
          )}
          <button
            onClick={() => reset()}
            style={{
              backgroundColor: '#4f46e5',
              color: '#ffffff',
              border: 'none',
              borderRadius: '0.375rem',
              padding: '0.625rem 1.5rem',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'background-color 0.2s',
            }}
            onMouseOver={(e) =>
              ((e.target as HTMLButtonElement).style.backgroundColor = '#4338ca')
            }
            onMouseOut={(e) =>
              ((e.target as HTMLButtonElement).style.backgroundColor = '#4f46e5')
            }
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
