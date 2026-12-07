"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/admin/kit";
import { Badge, Card, Spinner } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { AdminBuilding } from "@/lib/editor/types";
import type { SnapshotCategory } from "@/lib/map/types";

export default function BuildingsPage() {
  const [items, setItems] = useState<AdminBuilding[] | null>(null);
  const [categories, setCategories] = useState<SnapshotCategory[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      api<AdminBuilding[]>("/buildings?limit=500"),
      api<SnapshotCategory[]>("/categories?scope=building"),
    ])
      .then(([buildings, list]) => {
        if (!active) return;
        setItems(buildings);
        setCategories(list);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : "Could not load buildings");
      });
    return () => {
      active = false;
    };
  }, []);

  const byId = useMemo(() => new Map(categories.map((item) => [item.id, item])), [categories]);

  const visible = useMemo(() => {
    if (!items) return [];
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(needle) ||
        item.code.toLowerCase().includes(needle) ||
        item.aliases.some((alias) => alias.toLowerCase().includes(needle)),
    );
  }, [items, query]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Buildings"
        description="Every building on the map. Draw and move buildings in the map editor, and manage the offices inside them here."
        action={
          <Link
            href="/admin/map"
            className="inline-flex h-11 items-center rounded-xl bg-brand px-4 text-sm font-medium text-on-brand transition-colors hover:bg-brand-strong"
          >
            Open the map editor
          </Link>
        }
      />

      <div className="flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3">
        <Search className="size-4 shrink-0 text-muted" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search buildings"
          aria-label="Search buildings"
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {!items && !error && (
        <div className="grid place-items-center py-16 text-muted">
          <Spinner className="size-6" />
        </div>
      )}

      {items && visible.length === 0 && (
        <Card>
          <p className="text-sm text-muted">
            {items.length === 0
              ? "No buildings yet. Open the map editor and drag a building onto the map."
              : "No buildings match that search."}
          </p>
        </Card>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((building) => {
          const category = building.category_id ? byId.get(building.category_id) : undefined;
          const fill = typeof category?.style.fill === "string" ? category.style.fill : "#ececec";
          const stroke = typeof category?.style.stroke === "string" ? category.style.stroke : "#9a9a9a";
          return (
            <Card key={building.id} className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold">{building.name}</p>
                  <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                    <span
                      className="inline-block size-3 shrink-0 rounded-sm border"
                      style={{ background: fill, borderColor: stroke }}
                    />
                    {category?.name ?? "No type"} · {building.code}
                  </p>
                </div>
                <Badge tone={building.entrance_node_id !== null ? "success" : "warning"}>
                  {building.entrance_node_id !== null ? "Entrance set" : "No entrance"}
                </Badge>
              </div>
              <p className="text-sm text-muted">
                {building.destination_count} office{building.destination_count === 1 ? "" : "s"} and
                departments
              </p>
              <div className="flex gap-2">
                <Link
                  href={`/admin/offices?building=${building.id}`}
                  className="flex h-10 flex-1 items-center justify-center rounded-xl border border-line text-sm font-medium transition-colors hover:bg-brand-soft"
                >
                  Manage offices
                </Link>
                <Link
                  href="/admin/map"
                  className="flex h-10 flex-1 items-center justify-center rounded-xl border border-line text-sm transition-colors hover:bg-brand-soft"
                >
                  Edit on map
                </Link>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}