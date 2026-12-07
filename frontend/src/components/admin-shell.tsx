"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Briefcase,
  Building2,
  Clock,
  Crosshair,
  LayoutDashboard,
  LogOut,
  Mail,
  Map,
  Menu,
  ScrollText,
  Tags,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { NotificationBell, NotificationsProvider } from "@/components/notification-bell";
import { Logo, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { roleLabel, type Role, type User } from "@/lib/types";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  ready: boolean;
  roles?: Role[];
};

const NAV: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, ready: true },
  { href: "/admin/map", label: "Map editor", icon: Map, ready: true },
  { href: "/admin/buildings", label: "Buildings", icon: Building2, ready: true },
  { href: "/admin/offices", label: "Offices", icon: Briefcase, ready: true },
  { href: "/admin/categories", label: "Categories", icon: Tags, ready: true },
  { href: "/admin/users", label: "Users", icon: Users, ready: true, roles: ["super_admin"] },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText, ready: true, roles: ["super_admin"] },
  { href: "/admin/settings/email", label: "Email settings", icon: Mail, ready: true, roles: ["super_admin"] },
  { href: "/admin/settings/calibration", label: "GPS calibration", icon: Crosshair, ready: true, roles: ["super_admin"] },
  { href: "/admin/settings/retention", label: "Data retention", icon: Clock, ready: true, roles: ["super_admin"] },
];

function NavList({ user, onNavigate }: { user: User; onNavigate?: () => void }) {
  const pathname = usePathname();
  const items = NAV.filter((item) => !item.roles || item.roles.includes(user.role));

  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active =
          pathname === item.href || (item.href !== "/admin" && pathname.startsWith(item.href));

        if (!item.ready) {
          return (
            <div
              key={item.href}
              className="flex h-11 items-center gap-3 rounded-xl px-3 text-sm text-muted/70"
            >
              <Icon className="size-[18px]" />
              <span className="flex-1">{item.label}</span>
              <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
                Soon
              </span>
            </div>
          );
        }

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cx(
              "flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
              active ? "bg-brand-soft text-brand" : "hover:bg-brand-soft",
            )}
          >
            <Icon className="size-[18px]" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function UserCard({ user }: { user: User }) {
  const { logout } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const name = user.full_name || user.email;

  async function signOut() {
    setBusy(true);
    await logout();
    router.replace("/login");
  }

  return (
    <div className="rounded-2xl border border-line p-3">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-muted">{roleLabel(user.role)}</p>
        </div>
      </div>
      <Link
        href="/admin/account"
        className="mt-3 flex h-10 w-full items-center justify-center rounded-xl border border-line text-sm transition-colors hover:bg-brand-soft"
      >
        Account and password
      </Link>
      <button
        type="button"
        onClick={signOut}
        disabled={busy}
        className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line text-sm transition-colors hover:bg-brand-soft disabled:opacity-60"
      >
        <LogOut className="size-4" />
        Sign out
      </button>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <Logo size={34} />
      <div className="leading-tight">
        <p className="text-sm font-semibold">JKUAT Campus Map</p>
        <p className="text-xs text-muted">Administration</p>
      </div>
    </div>
  );
}

export function AdminShell({ user, children }: { user: User; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <NotificationsProvider>
      <div className="min-h-dvh md:grid md:grid-cols-[17rem_1fr]">
        <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-line bg-surface p-4 md:flex">
          <div className="flex items-center justify-between gap-2">
            <Brand />
            <NotificationBell />
          </div>
          <div className="flex-1 overflow-y-auto">
            <NavList user={user} />
          </div>
          <UserCard user={user} />
        </aside>

        <div className="min-w-0">
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/90 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] backdrop-blur md:hidden">
            <Brand />
            <div className="flex items-center gap-2">
              <NotificationBell />
              <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label="Open menu"
                className="flex size-10 items-center justify-center rounded-xl border border-line"
              >
                <Menu className="size-5" />
              </button>
            </div>
          </header>

          <main
            className={
              pathname.startsWith("/admin/map")
                ? "relative h-[calc(100dvh-4.6rem)] w-full md:h-dvh"
                : "mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-10"
            }
          >
            {children}
          </main>
        </div>

        {open && (
          <div className="fixed inset-0 z-40 md:hidden">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-black/40"
            />
            <div className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col gap-6 bg-surface p-4 pt-[calc(env(safe-area-inset-top)+1rem)] shadow-xl">
              <div className="flex items-center justify-between">
                <Brand />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close menu"
                  className="flex size-9 items-center justify-center rounded-xl hover:bg-brand-soft"
                >
                  <X className="size-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                <NavList user={user} onNavigate={() => setOpen(false)} />
              </div>
              <UserCard user={user} />
            </div>
          </div>
        )}
      </div>
    </NotificationsProvider>
  );
}