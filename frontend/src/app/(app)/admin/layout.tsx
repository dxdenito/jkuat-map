"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AdminShell } from "@/components/admin-shell";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const mustChange = Boolean(user?.must_change_password) && pathname !== "/admin/account";

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login");
    else if (mustChange) router.replace("/admin/account");
  }, [loading, user, mustChange, router]);

  if (loading || !user || mustChange) {
    return (
      <main className="grid min-h-dvh place-items-center text-muted">
        <Spinner className="size-6" />
      </main>
    );
  }

  return <AdminShell user={user}>{children}</AdminShell>;
}