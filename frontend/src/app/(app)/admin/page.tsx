"use client";

import { useEffect, useState } from "react";
import { Bell, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { roleLabel } from "@/lib/types";

export default function DashboardPage() {
  const { user } = useAuth();
  const [unread, setUnread] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    api<{ count: number }>("/notifications/unread-count")
      .then((data) => {
        if (active) setUnread(data.count);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!user) return null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="mt-1 text-sm text-muted">{user.email}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="flex items-center gap-4">
          <span className="flex size-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <ShieldCheck className="size-5" />
          </span>
          <div>
            <p className="text-sm text-muted">Your role</p>
            <p className="text-lg font-semibold">{roleLabel(user.role)}</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <span className="flex size-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Bell className="size-5" />
          </span>
          <div>
            <p className="text-sm text-muted">Unread notifications</p>
            <p className="text-lg font-semibold">{unread ?? "–"}</p>
          </div>
        </Card>
      </div>
    </div>
  );
}