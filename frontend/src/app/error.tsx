"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-sm">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted">
          The page ran into an unexpected problem. Please try again. If it keeps happening, let an
          administrator know.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-brand px-5 text-sm font-medium text-on-brand transition-colors hover:bg-brand-strong"
        >
          Try again
        </button>
      </div>
    </main>
  );
}