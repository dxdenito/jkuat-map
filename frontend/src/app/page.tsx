import Link from "next/link";
import { Logo } from "@/components/ui";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center px-6 text-center">
      <Logo size={56} />
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">JKUAT Campus Map</h1>
      <p className="mt-3 text-muted">
        Find any office, building or facility on campus and get walking directions.
        The interactive map is on its way.
      </p>
      <Link
        href="/login"
        className="mt-8 inline-flex h-11 items-center rounded-xl border border-line bg-surface px-5 text-sm font-medium transition-colors hover:bg-brand-soft"
      >
        Admin sign in
      </Link>
    </main>
  );
}