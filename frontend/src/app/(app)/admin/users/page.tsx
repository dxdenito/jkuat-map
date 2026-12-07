"use client";

import { Plus } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ConfirmButton, Drawer, Notice, PageHeader } from "@/components/admin/kit";
import { Badge, Button, Card, Field, SelectField, Spinner, Switch } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { roleLabel, type Role } from "@/lib/types";

type AdminUser = {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
};

type Drafting = { mode: "create" } | { mode: "edit"; user: AdminUser } | null;

const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generatePassword(): string {
  for (;;) {
    const bytes = new Uint32Array(14);
    crypto.getRandomValues(bytes);
    const value = Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
    if (/[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value)) return value;
  }
}

function PasswordField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <Field
        label={label}
        value={value}
        autoComplete="off"
        hint="At least 10 characters. They will be asked to choose their own when they first sign in."
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onChange(generatePassword())}
          className="h-9 flex-1 rounded-xl border border-line text-sm transition-colors hover:bg-brand-soft"
        >
          Generate one
        </button>
        <button
          type="button"
          disabled={!value}
          onClick={async () => {
            await navigator.clipboard.writeText(value).catch(() => undefined);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
          className="h-9 flex-1 rounded-xl border border-line text-sm transition-colors hover:bg-brand-soft disabled:opacity-50"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("admin");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/users", {
        method: "POST",
        json: { email: email.trim(), full_name: name.trim(), role, password },
      });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The account could not be created");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email" type="email" value={email} required onChange={(event) => setEmail(event.target.value)} />
      <Field label="Full name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
      <SelectField label="Role" value={role} onChange={(event) => setRole(event.target.value as Role)}>
        <option value="admin">Admin: edits the map and offices</option>
        <option value="super_admin">Super admin: also manages users and settings</option>
      </SelectField>
      <PasswordField label="Temporary password" value={password} onChange={setPassword} />
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" loading={busy} className="w-full">
        Create account
      </Button>
      <p className="text-xs text-muted">
        Share the password securely, in person or by phone. It is shown only here.
      </p>
    </form>
  );
}

function EditForm({
  target,
  isSelf,
  onDone,
}: {
  target: AdminUser;
  isSelf: boolean;
  onDone: () => void;
}) {
  const [name, setName] = useState(target.full_name);
  const [role, setRole] = useState<Role>(target.role);
  const [active, setActive] = useState(target.is_active);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = { full_name: name.trim() };
    if (!isSelf) {
      body.role = role;
      body.is_active = active;
    }
    try {
      await api(`/users/${target.id}`, { method: "PATCH", json: body });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The account could not be saved");
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await api(`/users/${target.id}/password`, { method: "POST", json: { password } });
      setPassword("");
      setNote("Password reset. They are signed out and must choose a new one at their next sign-in.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The password could not be reset");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await api(`/users/${target.id}/logout`, { method: "POST" });
      setNote("Signed out on every device.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign them out");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-muted">{target.email}</p>
        <Field label="Full name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
        <SelectField
          label="Role"
          value={role}
          disabled={isSelf}
          onChange={(event) => setRole(event.target.value as Role)}
        >
          <option value="admin">Admin</option>
          <option value="super_admin">Super admin</option>
        </SelectField>
        <Switch
          checked={active}
          onChange={setActive}
          label="Account is active"
          description={isSelf ? "You cannot deactivate your own account." : "Turn off to block sign-in."}
        />
        <Button type="submit" loading={busy} className="w-full">
          Save changes
        </Button>
      </form>

      {!isSelf && (
        <div className="space-y-3 rounded-2xl border border-line p-4">
          <p className="text-sm font-medium">Reset password</p>
          <PasswordField label="New temporary password" value={password} onChange={setPassword} />
          <Button type="button" variant="outline" onClick={reset} disabled={!password || busy} className="w-full">
            Reset password
          </Button>
        </div>
      )}

      <ConfirmButton
        label="Sign out on every device"
        confirmLabel="Tap again to sign them out"
        onConfirm={signOut}
        disabled={busy}
      />

      {error && <Notice tone="error">{error}</Notice>}
      {note && <Notice tone="success">{note}</Notice>}
    </div>
  );
}

export default function UsersPage() {
  const { user: current } = useAuth();
  const allowed = current?.role === "super_admin";
  const [items, setItems] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [drafting, setDrafting] = useState<Drafting>(null);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api<AdminUser[]>("/users")
      .then((list) => {
        if (active) setItems(list);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : "Could not load users");
      });
    return () => {
      active = false;
    };
  }, [allowed, refresh]);

  const close = useCallback(() => setDrafting(null), []);
  const done = useCallback(() => {
    setDrafting(null);
    setRefresh((value) => value + 1);
  }, []);

  if (!allowed) {
    return (
      <Card>
        <p className="text-sm text-muted">Only super admins can manage users.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Everyone who can sign in to the admin area."
        action={
          <Button onClick={() => setDrafting({ mode: "create" })}>
            <Plus className="size-4" />
            Add user
          </Button>
        }
      />

      {error && <Notice tone="error">{error}</Notice>}

      {!items && !error && (
        <div className="grid place-items-center py-16 text-muted">
          <Spinner className="size-6" />
        </div>
      )}

      {items && (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setDrafting({ mode: "edit", user: item })}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-brand-soft/60"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {item.full_name || item.email}
                    {item.id === current?.id && <span className="text-muted"> (you)</span>}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {item.email} ·{" "}
                    {item.last_login_at ? `last sign-in ${formatDateTime(item.last_login_at)}` : "never signed in"}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {!item.is_active && <Badge tone="danger">Inactive</Badge>}
                  {item.must_change_password && <Badge tone="warning">Password pending</Badge>}
                  <Badge tone={item.role === "super_admin" ? "success" : "neutral"}>
                    {roleLabel(item.role)}
                  </Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Drawer
        open={drafting !== null}
        title={drafting?.mode === "edit" ? "Edit user" : "Add user"}
        onClose={close}
      >
        {drafting?.mode === "create" && <CreateForm key="create" onDone={done} />}
        {drafting?.mode === "edit" && (
          <EditForm
            key={drafting.user.id}
            target={drafting.user}
            isSelf={drafting.user.id === current?.id}
            onDone={done}
          />
        )}
      </Drawer>
    </div>
  );
}