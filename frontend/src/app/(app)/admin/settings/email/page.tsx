"use client";

import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { useNotifications } from "@/components/notification-bell";
import { Badge, Button, Card, Field, SelectField, Spinner, Switch, cx } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { EmailSecurity, EmailSettings } from "@/lib/types";

type Form = {
  enabled: boolean;
  host: string;
  port: string;
  security: EmailSecurity;
  username: string;
  password: string;
  clearPassword: boolean;
  from_address: string;
  from_name: string;
};

type Notice = { tone: "success" | "danger"; text: string } | null;

function toForm(settings: EmailSettings): Form {
  return {
    enabled: settings.enabled,
    host: settings.host,
    port: String(settings.port),
    security: settings.security,
    username: settings.username,
    password: "",
    clearPassword: false,
    from_address: settings.from_address,
    from_name: settings.from_name,
  };
}

function isDirty(form: Form, saved: EmailSettings): boolean {
  return (
    form.enabled !== saved.enabled ||
    form.host !== saved.host ||
    Number(form.port) !== saved.port ||
    form.security !== saved.security ||
    form.username !== saved.username ||
    form.from_address !== saved.from_address ||
    form.from_name !== saved.from_name ||
    form.password !== "" ||
    form.clearPassword
  );
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function NoticeText({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <p
      role="status"
      className={cx("text-sm", notice.tone === "success" ? "text-brand" : "text-danger")}
    >
      {notice.text}
    </p>
  );
}

export default function EmailSettingsPage() {
  const { user } = useAuth();
  const { refresh } = useNotifications();
  const allowed = user?.role === "super_admin";
  const [saved, setSaved] = useState<EmailSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState<Notice>(null);
  const [pinging, setPinging] = useState(false);
  const [pingNotice, setPingNotice] = useState<Notice>(null);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api<EmailSettings>("/settings/email")
      .then((data) => {
        if (!active) return;
        setSaved(data);
        setForm(toForm(data));
      })
      .catch((err) => {
        if (active) setLoadError(messageOf(err, "Could not load settings"));
      });
    return () => {
      active = false;
    };
  }, [allowed]);

  function update<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((previous) => (previous ? { ...previous, [key]: value } : previous));
  }

  async function save() {
    if (!form) return;
    setSaving(true);
    setNotice(null);
    try {
      const data = await api<EmailSettings>("/settings/email", {
        method: "PUT",
        json: {
          enabled: form.enabled,
          host: form.host,
          port: Number(form.port) || 587,
          security: form.security,
          username: form.username,
          password: form.password || null,
          clear_password: form.clearPassword,
          from_address: form.from_address,
          from_name: form.from_name,
        },
      });
      setSaved(data);
      setForm(toForm(data));
      setNotice({ tone: "success", text: "Settings saved." });
    } catch (err) {
      setNotice({ tone: "danger", text: messageOf(err, "Could not save settings") });
    } finally {
      setSaving(false);
    }
  }

  async function sendTestEmail() {
    setTesting(true);
    setTestNotice(null);
    try {
      await api("/settings/email/test", { method: "POST", json: { to: testTo.trim() } });
      setTestNotice({ tone: "success", text: "Test email sent. Check the inbox." });
    } catch (err) {
      setTestNotice({ tone: "danger", text: messageOf(err, "Could not send the test email") });
    } finally {
      setTesting(false);
    }
  }

  async function sendTestNotification() {
    if (!saved) return;
    setPinging(true);
    setPingNotice(null);
    try {
      await api("/notifications/test", { method: "POST", json: { email: saved.enabled } });
      await refresh();
      setPingNotice({
        tone: "success",
        text: saved.enabled
          ? "Notification sent. An email is queued for delivery."
          : "Notification sent. Email is off, so it stays in-app.",
      });
    } catch (err) {
      setPingNotice({ tone: "danger", text: messageOf(err, "Could not send the notification") });
    } finally {
      setPinging(false);
    }
  }

  if (!allowed) {
    return (
      <Card>
        <p className="text-sm text-muted">Only super admins can change email settings.</p>
      </Card>
    );
  }

  if (loadError) {
    return (
      <p role="alert" className="text-sm text-danger">
        {loadError}
      </p>
    );
  }

  if (!form || !saved) {
    return (
      <div className="grid place-items-center py-20 text-muted">
        <Spinner className="size-6" />
      </div>
    );
  }

  const dirty = isDirty(form, saved);

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Email settings</h1>
          <p className="mt-1 text-sm text-muted">
            Configure the SMTP server used for email notifications.
          </p>
        </div>
        <Badge tone={saved.enabled ? "success" : "neutral"}>
          {saved.enabled ? "Email is on" : "Email is off"}
        </Badge>
      </div>

      <Card className="space-y-5">
        <Switch
          checked={form.enabled}
          onChange={(value) => update("enabled", value)}
          label="Send email notifications"
          description="Turn this on only after a test email works. In-app notifications always work."
        />

        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <Field
            label="SMTP host"
            value={form.host}
            onChange={(event) => update("host", event.target.value)}
            placeholder="smtp.example.com"
            autoComplete="off"
          />
          <Field
            label="Port"
            type="number"
            inputMode="numeric"
            min={1}
            max={65535}
            value={form.port}
            onChange={(event) => update("port", event.target.value)}
          />
        </div>

        <SelectField
          label="Connection security"
          value={form.security}
          onChange={(event) => update("security", event.target.value as EmailSecurity)}
        >
          <option value="starttls">STARTTLS (usually port 587)</option>
          <option value="ssl">SSL/TLS (usually port 465)</option>
          <option value="none">None (local testing only)</option>
        </SelectField>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Username"
            value={form.username}
            onChange={(event) => update("username", event.target.value)}
            autoComplete="off"
          />
          <Field
            label="Password"
            type="password"
            value={form.password}
            disabled={form.clearPassword}
            onChange={(event) => update("password", event.target.value)}
            placeholder={saved.password_set ? "Saved. Leave blank to keep" : ""}
            autoComplete="new-password"
          />
        </div>

        {saved.password_set && (
          <label className="flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              className="size-4 accent-brand"
              checked={form.clearPassword}
              onChange={(event) => update("clearPassword", event.target.checked)}
            />
            Remove the saved password
          </label>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Sender address"
            type="email"
            value={form.from_address}
            onChange={(event) => update("from_address", event.target.value)}
            placeholder="noreply@jkuat.ac.ke"
          />
          <Field
            label="Sender name"
            value={form.from_name}
            onChange={(event) => update("from_name", event.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Button onClick={save} loading={saving} disabled={!dirty}>
            Save changes
          </Button>
          <NoticeText notice={notice} />
        </div>
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">Test delivery</h2>
          <p className="mt-1 text-sm text-muted">
            Tests use the saved settings, so save your changes first.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Field
              label="Send a test email to"
              type="email"
              value={testTo}
              onChange={(event) => setTestTo(event.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <Button
            variant="outline"
            onClick={sendTestEmail}
            loading={testing}
            disabled={dirty || !testTo.trim() || !saved.host}
          >
            <Send className="size-4" />
            Send test email
          </Button>
        </div>
        <NoticeText notice={testNotice} />

        <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4">
          <Button variant="outline" onClick={sendTestNotification} loading={pinging}>
            Send test notification to me
          </Button>
          <NoticeText notice={pingNotice} />
        </div>
      </Card>
    </div>
  );
}