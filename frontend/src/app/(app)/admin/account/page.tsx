"use client";

import { useState, type FormEvent } from "react";
import { Notice, PageHeader } from "@/components/admin/kit";
import { Button, Card, Field } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function AccountPage() {
  const { user } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (next.length < 10) {
      setError("Use at least 10 characters");
      return;
    }
    if (/^\d+$/.test(next)) {
      setError("Use more than digits only");
      return;
    }
    if (next !== confirm) {
      setError("The two new passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await api("/auth/password", {
        method: "POST",
        json: { current_password: current, new_password: next },
      });
      window.location.assign("/admin");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The password could not be changed");
      setBusy(false);
    }
  }

  if (!user) return null;

  return (
    <div className="max-w-md space-y-6">
      <PageHeader title="Account" description={user.email} />

      {user.must_change_password && (
        <Card>
          <p className="text-sm">
            Please choose your own password before you continue. The temporary one you were given
            will stop working.
          </p>
        </Card>
      )}

      <Card>
        <form onSubmit={submit} className="space-y-4">
          <Field
            label="Current password"
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
          />
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            hint="At least 10 characters, and not only digits."
            value={next}
            onChange={(event) => setNext(event.target.value)}
          />
          <Field
            label="Repeat the new password"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" loading={busy} className="w-full">
            Change password
          </Button>
        </form>
      </Card>
    </div>
  );
}