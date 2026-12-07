"use client";

import { Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ConfirmButton, Drawer, Notice, PageHeader } from "@/components/admin/kit";
import { Button, Card, Field, Spinner, cx } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { SnapshotCategory } from "@/lib/map/types";

type Scope = "building" | "feature";
type Drafting = { mode: "create"; scope: Scope } | { mode: "edit"; category: SnapshotCategory } | null;

const SCOPES: [Scope, string][] = [
  ["building", "Buildings"],
  ["feature", "Facilities"],
];

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length >= 2 ? slug : `type-${Date.now().toString(36)}`;
}

function colorOf(style: Record<string, unknown>, key: "fill" | "stroke", fallback: string): string {
  const value = style[key];
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function CategoryForm({
  scope,
  category,
  onDone,
}: {
  scope: Scope;
  category: SnapshotCategory | null;
  onDone: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [fill, setFill] = useState(colorOf(category?.style ?? {}, "fill", "#ececec"));
  const [stroke, setStroke] = useState(colorOf(category?.style ?? {}, "stroke", "#9a9a9a"));
  const [order, setOrder] = useState(String(category?.sort_order ?? 100));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const style = { ...(category?.style ?? {}), fill, stroke };
    const sortOrder = Number.parseInt(order, 10);
    const sort_order = Number.isFinite(sortOrder) ? sortOrder : 100;
    try {
      if (category) {
        await api(`/categories/${category.id}`, {
          method: "PATCH",
          json: { name: name.trim(), style, sort_order },
        });
      } else {
        await api("/categories", {
          method: "POST",
          json: { scope, slug: slugify(name), name: name.trim(), style, sort_order },
        });
      }
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The category could not be saved");
      setBusy(false);
    }
  }

  async function remove() {
    if (!category) return;
    setBusy(true);
    try {
      await api(`/categories/${category.id}`, { method: "DELETE" });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The category could not be deleted");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Name" value={name} required maxLength={120} onChange={(event) => setName(event.target.value)} />
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Fill colour</span>
          <input
            type="color"
            value={fill}
            onChange={(event) => setFill(event.target.value)}
            className="h-11 w-full cursor-pointer rounded-xl border border-line bg-surface p-1"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Outline colour</span>
          <input
            type="color"
            value={stroke}
            onChange={(event) => setStroke(event.target.value)}
            className="h-11 w-full cursor-pointer rounded-xl border border-line bg-surface p-1"
          />
        </label>
      </div>
      <div
        className="grid h-16 place-items-center rounded-xl border-[3px] text-sm font-medium"
        style={{ background: fill, borderColor: stroke }}
      >
        Preview
      </div>
      <Field
        label="Order in lists"
        type="number"
        inputMode="numeric"
        value={order}
        onChange={(event) => setOrder(event.target.value)}
        hint="Smaller numbers appear first."
      />
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" loading={busy} className="w-full">
        {category ? "Save changes" : "Add category"}
      </Button>
      {category && (
        <>
          <ConfirmButton label="Delete category" confirmLabel="Tap again to delete" onConfirm={remove} disabled={busy} />
          <p className="text-xs text-muted">
            Items using a deleted category stay on the map, they just lose their type.
          </p>
        </>
      )}
    </form>
  );
}

export default function CategoriesPage() {
  const [scope, setScope] = useState<Scope>("building");
  const [items, setItems] = useState<SnapshotCategory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [drafting, setDrafting] = useState<Drafting>(null);

  useEffect(() => {
    let active = true;
    api<SnapshotCategory[]>("/categories")
      .then((list) => {
        if (active) setItems(list);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : "Could not load categories");
      });
    return () => {
      active = false;
    };
  }, [refresh]);

  const visible = useMemo(
    () => (items ?? []).filter((item) => item.scope === scope),
    [items, scope],
  );

  const close = useCallback(() => setDrafting(null), []);
  const done = useCallback(() => {
    setDrafting(null);
    setRefresh((value) => value + 1);
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories"
        description="The types of buildings and facilities, and the colours they use on the map."
        action={
          <Button onClick={() => setDrafting({ mode: "create", scope })}>
            <Plus className="size-4" />
            Add category
          </Button>
        }
      />

      <div className="grid max-w-xs grid-cols-2 rounded-xl border border-line p-1 text-sm font-medium">
        {SCOPES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setScope(value)}
            className={cx(
              "h-9 rounded-lg transition-colors",
              scope === value ? "bg-brand text-on-brand" : "text-muted hover:bg-brand-soft",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      {!items && !error && (
        <div className="grid place-items-center py-16 text-muted">
          <Spinner className="size-6" />
        </div>
      )}

      {items && visible.length === 0 && (
        <Card>
          <p className="text-sm text-muted">No categories yet.</p>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {visible.map((category) => (
          <button
            key={category.id}
            type="button"
            onClick={() => setDrafting({ mode: "edit", category })}
            className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-left transition-colors hover:bg-brand-soft/60"
          >
            <span
              className="size-10 shrink-0 rounded-lg border-[3px]"
              style={{
                background: colorOf(category.style, "fill", "#ececec"),
                borderColor: colorOf(category.style, "stroke", "#9a9a9a"),
              }}
            />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{category.name}</span>
              <span className="block truncate text-xs text-muted">{category.slug}</span>
            </span>
          </button>
        ))}
      </div>

      <Drawer
        open={drafting !== null}
        title={drafting?.mode === "edit" ? "Edit category" : "Add category"}
        onClose={close}
      >
        {drafting && (
          <CategoryForm
            key={drafting.mode === "edit" ? `edit-${drafting.category.id}` : `create-${drafting.scope}`}
            scope={drafting.mode === "edit" ? (drafting.category.scope as Scope) : drafting.scope}
            category={drafting.mode === "edit" ? drafting.category : null}
            onDone={done}
          />
        )}
      </Drawer>
    </div>
  );
}