import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-sm">
        <h1 className="text-xl font-semibold">That page does not exist</h1>
        <p className="mt-2 text-sm text-muted">
          The link may be old or mistyped. You can head back to the campus map.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-11 items-center rounded-xl border border-line bg-surface px-5 text-sm font-medium transition-colors hover:bg-brand-soft"
        >
          Back to the map
        </Link>
      </div>
    </main>
  );
}