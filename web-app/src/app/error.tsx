'use client';

import React from 'react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-6 py-24 text-center">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-8 shadow-2xl backdrop-blur-md max-w-md">
        <p className="text-base font-semibold text-red-500">Error</p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-5xl">
          Something went wrong
        </h1>
        <p className="mt-6 text-base leading-7 text-zinc-400">
          An unexpected error occurred. Our team has been notified.
        </p>
        {error?.digest && (
          <p className="mt-4 text-xs text-zinc-600 font-mono">
            Error ID: {error.digest}
          </p>
        )}
        <div className="mt-10 flex items-center justify-center gap-x-6">
          <button
            onClick={() => reset()}
            className="rounded-md bg-indigo-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 transition-all duration-200"
          >
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
