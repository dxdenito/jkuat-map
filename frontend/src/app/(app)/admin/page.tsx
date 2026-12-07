"use client";

import { Bell, Send, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Notice } from "@/components/admin/kit";
import { Card, Spinner, cx } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { PublishResult } from "@/lib/editor/types";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { roleLabel } from "@/lib/types";

type Version = {
  id: number;
  version: number;
  note: string;
  published_at: string;
  stats: Record<string, number>;
};

function PublishCard() {
  const [latest, setLatest] = useState<Version | null | undefined>(undefined);
  const [step, setStep] = useState<"idle" | "confirm" | "busy">("idle");
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string; lines: string[] } | null>(null);

  const load = useCallback(async () => {
    const versions = await api<Version[]>("/map/versions").catch(() => []);
    setLatest(versions[0] ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    api<Version[]>("/map/versions")
      .catch(() => [] as Version[])
      .then((versions) => {
        if (active) setLatest(versions[0] ?? null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (step !== "confirm") return;
    const timer = window.setTimeout(() => setStep("idle"), 4000);
    return () => window.clearTimeout(timer);
  }, [step]);

  async function publish() {
    if (step === "idle") {
      setStep("confirm");
      return;
    }
    setStep("busy");
    setMessage(null);
    try {
      const result = await api<PublishResult>("/map/publish", { method: "POST", json: { note: "" } });
      setMessage({
        tone: "success",
        text: `Published version ${result.version}. Visitors now see the latest map and offices.`,
        lines: result.warnings,
      });
      await load();
    } catch (error) {
      setMessage({
        tone: "error",
        text: error instanceof ApiError ? error.message : "Publishing failed",
        lines: [],
      });
    } finally {
      setStep("idle");
    }
  }

  return (
    <Card className="sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted">Public map</p>
          <p className="text-lg font-semibold">
            {latest === undefined ? "Loading" : latest ? `Version ${latest.version}` : "Not published yet"}
          </p>
          {latest && (
            <p className="text-xs text-muted">
              Published {formatDateTime(latest.published_at)} · {latest.stats.buildings ?? 0} buildings,{" "}
              {latest.stats.destinations ?? 0} offices
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={publish}
          disabled={step === "busy"}
          className={cx(
            "flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-medium transition-colors disabled:opacity-60",
            step === "confirm"
              ? "bg-ink text-surface"
              : "bg-brand text-on-brand hover:bg-brand-strong",
          )}
        >
          {step === "busy" ? <Spinner /> : <Send className="size-4" />}
          {step === "confirm" ? "Confirm publish" : "Publish changes"}
        </button>
      </div>
      {message && (
        <div className="mt-3 space-y-1">
          <Notice tone={message.tone}>{message.text}</Notice>
          {message.lines.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
              {message.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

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
        <PublishCard />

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