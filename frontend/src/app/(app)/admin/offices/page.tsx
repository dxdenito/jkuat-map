"use client";

import { Plus, Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ConfirmButton,
  Drawer,
  Notice,
  PageHeader,
  TextArea,
  useDebounced,
} from "@/components/admin/kit";
import { Badge, Button, Card, Field, SelectField, Spinner, Switch } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { AdminBuilding } from "@/lib/editor/types";

type Office = {
  id: number;
  building_id: number;
  building_name: string;
  building_code: string;
  kind: string;
  name: string;
  aliases: string[];
  description: string;
  floor: string | null;
  is_active: boolean;
};

const KINDS: [string, string][] = [
  ["office", "Office"],
  ["department", "Department"],
  ["school", "School"],
  ["faculty", "Faculty"],
  ["lecture_hall", "Lecture hall"],
  ["laboratory", "Laboratory"],
  ["library", "Library"],
  ["hostel", "Hostel"],
  ["other", "Other"],
];

const PAGE = 50;

type Drafting = { mode: "create" } | { mode: "edit"; office: Office } | null;

function kindLabel(kind: string): string {
  return KINDS.find(([value]) => value === kind)?.[1] ?? kind;
}

function OfficeForm({
  office,
  buildings,
  defaultBuildingId,
  onDone,
}: {
  office: Office | null;
  buildings: AdminBuilding[];
  defaultBuildingId: string;
  onDone: () => void;
}) {
  const [buildingId, setBuildingId] = useState(
    office ? String(office.building_id) : defaultBuildingId,
  );
  const [kind, setKind] = useState(office?.kind ?? "office");
  const [name, setName] = useState(office?.name ?? "");
  const [aliases, setAliases] = useState(office?.aliases.join(", ") ?? "");
  const [floor, setFloor] = useState(office?.floor ?? "");
  const [description, setDescription] = useState(office?.description ?? "");
  const [active, setActive] = useState(office?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!office && !buildingId) {
      setError("Choose the building this office is in");
      return;
    }
    setBusy(true);
    const body = {
      kind,
      name: name.trim(),
      aliases: aliases
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      floor: floor.trim() === "" ? null : floor.trim(),
      description: description.trim(),
      is_active: active,
    };
    try {
      if (office) await api(`/destinations/${office.id}`, { method: "PATCH", json: body });
      else await api(`/buildings/${buildingId}/destinations`, { method: "POST", json: body });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The office could not be saved");
      setBusy(false);
    }
  }

  async function remove() {
    if (!office) return;
    setBusy(true);
    try {
      await api(`/destinations/${office.id}`, { method: "DELETE" });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The office could not be deleted");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <SelectField
        label="Building"
        value={buildingId}
        disabled={office !== null}
        onChange={(event) => setBuildingId(event.target.value)}
      >
        <option value="">Choose a building</option>
        {buildings.map((building) => (
          <option key={building.id} value={building.id}>
            {building.name}
          </option>
        ))}
      </SelectField>
      <Field
        label="Name"
        value={name}
        required
        maxLength={200}
        placeholder="Human Resource Office"
        onChange={(event) => setName(event.target.value)}
      />
      <SelectField label="Type" value={kind} onChange={(event) => setKind(event.target.value)}>
        {KINDS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <Field
        label="Floor or room"
        value={floor}
        maxLength={40}
        placeholder="Ground floor, Room 12"
        onChange={(event) => setFloor(event.target.value)}
      />
      <Field
        label="Other names (separate with commas)"
        value={aliases}
        placeholder="HR, Personnel"
        hint="Visitors can find the office by any of these."
        onChange={(event) => setAliases(event.target.value)}
      />
      <TextArea
        label="Description"
        value={description}
        maxLength={4000}
        onChange={(event) => setDescription(event.target.value)}
      />
      <Switch
        checked={active}
        onChange={setActive}
        label="Visible to visitors"
        description="Turn off to hide it without deleting it."
      />
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" loading={busy} className="w-full">
        {office ? "Save changes" : "Add office"}
      </Button>
      {office && <ConfirmButton label="Delete office" confirmLabel="Tap again to delete" onConfirm={remove} disabled={busy} />}
    </form>
  );
}

function OfficesView() {
  const params = useSearchParams();
  const [query, setQuery] = useState("");
  const [buildingId, setBuildingId] = useState(params.get("building") ?? "");
  const [buildings, setBuildings] = useState<AdminBuilding[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [drafting, setDrafting] = useState<Drafting>(null);
  const [result, setResult] = useState<{
    key: string;
    items: Office[];
    hasMore: boolean;
    error: string | null;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const debounced = useDebounced(query);
  const key = `${debounced}|${buildingId}|${refresh}`;

  const buildUrl = useCallback(
    (afterId?: number) => {
      const search = new URLSearchParams({ limit: String(PAGE) });
      if (debounced.trim()) search.set("q", debounced.trim());
      if (buildingId) search.set("building_id", buildingId);
      if (afterId) search.set("after_id", String(afterId));
      return `/destinations?${search.toString()}`;
    },
    [debounced, buildingId],
  );

  useEffect(() => {
    let active = true;
    api<AdminBuilding[]>("/buildings?limit=500")
      .then((list) => {
        if (active) setBuildings(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api<Office[]>(buildUrl())
      .then((items) => {
        if (active) setResult({ key, items, hasMore: items.length === PAGE, error: null });
      })
      .catch((err) => {
        if (active) {
          setResult({
            key,
            items: [],
            hasMore: false,
            error: err instanceof ApiError ? err.message : "Could not load offices",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [key, buildUrl]);

  const current = result && result.key === key ? result : null;

  async function loadMore() {
    const last = current?.items[current.items.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const next = await api<Office[]>(buildUrl(last.id));
      setResult((previous) =>
        previous && previous.key === key
          ? { ...previous, items: [...previous.items, ...next], hasMore: next.length === PAGE }
          : previous,
      );
    } finally {
      setLoadingMore(false);
    }
  }

  const close = useCallback(() => setDrafting(null), []);
  const done = useCallback(() => {
    setDrafting(null);
    setRefresh((value) => value + 1);
  }, []);

  const formKey = useMemo(
    () => (drafting?.mode === "edit" ? `edit-${drafting.office.id}` : "create"),
    [drafting],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Offices and departments"
        description="Everything visitors can search for inside a building. Changes reach the public map when you publish."
        action={
          <Button onClick={() => setDrafting({ mode: "create" })}>
            <Plus className="size-4" />
            Add office
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-[1fr_16rem]">
        <div className="flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3">
          <Search className="size-4 shrink-0 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search offices"
            aria-label="Search offices"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
        </div>
        <select
          value={buildingId}
          onChange={(event) => setBuildingId(event.target.value)}
          aria-label="Filter by building"
          className="h-11 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
        >
          <option value="">All buildings</option>
          {buildings.map((building) => (
            <option key={building.id} value={building.id}>
              {building.name}
            </option>
          ))}
        </select>
      </div>

      {current?.error && <Notice tone="error">{current.error}</Notice>}

      {!current && (
        <div className="grid place-items-center py-16 text-muted">
          <Spinner className="size-6" />
        </div>
      )}

      {current && current.items.length === 0 && !current.error && (
        <Card>
          <p className="text-sm text-muted">
            No offices found. Use "Add office" to create the first one.
          </p>
        </Card>
      )}

      {current && current.items.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {current.items.map((office) => (
            <li key={office.id}>
              <button
                type="button"
                onClick={() => setDrafting({ mode: "edit", office })}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-brand-soft/60"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{office.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {office.building_name}
                    {office.floor ? ` · ${office.floor}` : ""}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {!office.is_active && <Badge tone="warning">Hidden</Badge>}
                  <Badge>{kindLabel(office.kind)}</Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {current?.hasMore && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={loadMore} loading={loadingMore}>
            Load more
          </Button>
        </div>
      )}

      <Drawer
        open={drafting !== null}
        title={drafting?.mode === "edit" ? "Edit office" : "Add office"}
        onClose={close}
      >
        {drafting && (
          <OfficeForm
            key={formKey}
            office={drafting.mode === "edit" ? drafting.office : null}
            buildings={buildings}
            defaultBuildingId={buildingId}
            onDone={done}
          />
        )}
      </Drawer>
    </div>
  );
}

export default function OfficesPage() {
  return (
    <Suspense
      fallback={
        <div className="grid place-items-center py-16 text-muted">
          <Spinner className="size-6" />
        </div>
      }
    >
      <OfficesView />
    </Suspense>
  );
}