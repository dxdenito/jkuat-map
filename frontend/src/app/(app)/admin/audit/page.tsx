"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Badge, Button, Card, SelectField, Spinner, cx } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import type { AuditLog } from "@/lib/types";

const PAGE_SIZE = 30;

const ACTIONS = [
  "auth.login",
  "auth.logout",
  "auth.refresh",
  "auth.permission_denied",
  "settings.email.update",
  "settings.email.test",
  "notifications.test",
];

const OUTCOMES = ["success", "failure", "denied", "blocked"];

type Filters = { action: string; outcome: string };

function buildQuery(filters: Filters, beforeId?: number): string {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (filters.action) params.set("action", filters.action);
  if (filters.outcome) params.set("outcome", filters.outcome);
  if (beforeId) params.set("before_id", String(beforeId));
  return `/audit-logs?${params.toString()}`;
}

function tone(outcome: string): "success" | "danger" | "warning" | "neutral" {
  if (outcome === "success") return "success";
  if (outcome === "failure") return "danger";
  if (outcome === "denied" || outcome === "blocked") return "warning";
  return "neutral";
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted">{label}</dt>
      <dd className="break-words text-sm">{value || "–"}</dd>
    </div>
  );
}

function JsonBlock({ label, value }: { label: string; value: Record<string, unknown> | null }) {
  if (!value || Object.keys(value).length === 0) return null;
  return (
    <div>
      <p className="mb-1 text-[11px] uppercase tracking-wide text-muted">{label}</p>
      <pre className="overflow-x-auto rounded-xl bg-bg p-3 text-xs leading-relaxed">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function Details({ row }: { row: AuditLog }) {
  return (
    <div className="space-y-4 bg-bg/60 px-4 pb-4 pt-1">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Detail label="Request" value={`${row.method} ${row.path}`} />
        <Detail label="Request ID" value={row.request_id} />
        <Detail label="IP address" value={row.ip} />
        <Detail label="Actor role" value={row.actor_role} />
        <Detail
          label="Entity"
          value={row.entity_type ? `${row.entity_type} ${row.entity_id ?? ""}`.trim() : null}
        />
        <Detail label="User agent" value={row.user_agent} />
      </dl>
      <JsonBlock label="Details" value={row.meta} />
      <JsonBlock label="Before" value={row.before} />
      <JsonBlock label="After" value={row.after} />
    </div>
  );
}

export default function AuditPage() {
  const { user } = useAuth();
  const allowed = user?.role === "super_admin";
  const [filters, setFilters] = useState<Filters>({ action: "", outcome: "" });
  const [rows, setRows] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api<AuditLog[]>(buildQuery(filters))
      .then((data) => {
        if (!active) return;
        setRows(data);
        setHasMore(data.length === PAGE_SIZE);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : "Could not load the audit log");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, allowed]);

  function changeFilters(next: Filters) {
    setFilters(next);
    setRows([]);
    setHasMore(false);
    setError(null);
    setExpanded(null);
    setLoading(true);
  }

  async function loadMore() {
    const last = rows[rows.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const data = await api<AuditLog[]>(buildQuery(filters, last.id));
      setRows((previous) => [...previous, ...data]);
      setHasMore(data.length === PAGE_SIZE);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load more entries");
    } finally {
      setLoadingMore(false);
    }
  }

  if (!allowed) {
    return (
      <Card>
        <p className="text-sm text-muted">Only super admins can view the audit log.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="mt-1 text-sm text-muted">
          A permanent record of sign-ins, changes and denied actions. Times are in Nairobi time.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label="Action"
          value={filters.action}
          onChange={(event) => changeFilters({ ...filters, action: event.target.value })}
        >
          <option value="">All actions</option>
          {ACTIONS.map((action) => (
            <option key={action} value={action}>
              {action}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Outcome"
          value={filters.outcome}
          onChange={(event) => changeFilters({ ...filters, outcome: event.target.value })}
        >
          <option value="">All outcomes</option>
          {OUTCOMES.map((outcome) => (
            <option key={outcome} value={outcome}>
              {outcome}
            </option>
          ))}
        </SelectField>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {loading && (
          <div className="grid place-items-center py-14 text-muted">
            <Spinner className="size-5" />
          </div>
        )}
        {!loading && rows.length === 0 && !error && (
          <p className="px-4 py-14 text-center text-sm text-muted">No entries match these filters.</p>
        )}
        {rows.length > 0 && (
          <ul className="divide-y divide-line">
            {rows.map((row) => {
              const isOpen = expanded === row.id;
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : row.id)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-brand-soft/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[13px] font-medium">{row.action}</span>
                        <Badge tone={tone(row.outcome)}>{row.outcome}</Badge>
                      </div>
                      <p className="mt-1 truncate text-xs text-muted">
                        {row.actor_email ?? "anonymous"} · {row.ip ?? "no ip"} ·{" "}
                        {formatDateTime(row.created_at)}
                      </p>
                    </div>
                    <ChevronDown
                      className={cx(
                        "mt-1 size-4 shrink-0 text-muted transition-transform",
                        isOpen && "rotate-180",
                      )}
                    />
                  </button>
                  {isOpen && <Details row={row} />}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {hasMore && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={loadMore} loading={loadingMore}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}