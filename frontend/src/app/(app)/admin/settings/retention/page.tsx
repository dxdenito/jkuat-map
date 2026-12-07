"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Notice, PageHeader } from "@/components/admin/kit";
import { Button, Card, Field, Spinner } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const PRESETS: [number, string][] = [
  [90, "3 months"],
  [180, "6 months"],
  [365, "1 year"],
  [730, "2 years"],
  [0, "Forever"],
];

export default function RetentionPage() {
  const { user } = useAuth();
  const allowed = user?.role === "super_admin";
  const [days, setDays] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api<{ audit_days: number }>("/settings/retention")
      .then((data) => {
        if (active) setDays(String(data.audit_days));
      })
      .catch((err) => {
        if (active) {
          setNotice({
            tone: "error",
            text: err instanceof ApiError ? err.message : "Could not load the setting",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [allowed]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/settings/retention", {
        method: "PUT",
        json: { audit_days: Number.parseInt(days ?? "0", 10) || 0 },
      });
      setNotice({ tone: "success", text: "Saved. Older entries are removed automatically every hour." });
    } catch (err) {
      setNotice({
        tone: "error",
        text: err instanceof ApiError ? err.message : "The setting could not be saved",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) {
    return (
      <Card>
        <p className="text-sm text-muted">Only super admins can change data retention.</p>
      </Card>
    );
  }

  if (days === null && !notice) {
    return (
      <div className="grid place-items-center py-20 text-muted">
        <Spinner className="size-6" />
      </div>
    );
  }

  return (
    <div className="max-w-xl space-y-6">
      <PageHeader
        title="Data retention"
        description="The audit log records who did what, including IP addresses, which count as personal data. Choose how long to keep it."
      />

      <Card>
        <form onSubmit={submit} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setDays(String(value))}
                className={`h-9 rounded-xl border px-3 text-sm transition-colors ${
                  days === String(value)
                    ? "border-brand bg-brand-soft text-brand"
                    : "border-line hover:bg-brand-soft"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Field
            label="Keep audit entries for (days)"
            type="number"
            inputMode="numeric"
            min={0}
            max={3650}
            value={days ?? ""}
            onChange={(event) => setDays(event.target.value)}
            hint="Use 0 to keep them forever. Otherwise at least 30 days."
          />
          {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
          <Button type="submit" loading={busy} className="w-full">
            Save
          </Button>
        </form>
      </Card>

      <Card>
        <p className="text-sm font-medium">Also cleaned up automatically</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Expired and old sign-in sessions</li>
          <li>Notifications read more than 90 days ago</li>
          <li>Sent or failed emails older than 30 days</li>
        </ul>
      </Card>
    </div>
  );
}