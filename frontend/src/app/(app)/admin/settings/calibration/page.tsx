"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Notice, PageHeader } from "@/components/admin/kit";
import { Badge, Button, Card, Field, SelectField, Spinner } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { AdminCampus } from "@/lib/editor/types";
import { useAuth } from "@/lib/auth";
import type { Pt } from "@/lib/map/types";

type GateNode = { id: number; name: string | null; point: { coordinates: Pt } };

type Row = { key: number; source: string; x: string; y: string; coords: string };

type SavedPoint = { lat: number; lng: number; x: number; y: number };

const COORDS = /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/;

function parseCoords(text: string): [number, number] | null {
  const match = COORDS.exec(text);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lat, lng];
}

function quality(rmse: number): { label: string; tone: "success" | "warning" | "danger" } {
  if (rmse <= 5) return { label: "Excellent", tone: "success" };
  if (rmse <= 15) return { label: "Good", tone: "warning" };
  return { label: "Check your points", tone: "danger" };
}

export default function CalibrationPage() {
  const { user } = useAuth();
  const allowed = user?.role === "super_admin";
  const [campus, setCampus] = useState<AdminCampus | null>(null);
  const [gates, setGates] = useState<GateNode[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counter, setCounter] = useState(10);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    (async () => {
      try {
        const list = await api<AdminCampus[]>("/campuses");
        const target = list.find((item) => item.is_default) ?? list[0];
        if (!target) return;
        const nodes = await api<GateNode[]>(`/nodes?kind=gate&campus_id=${target.id}&limit=500`);
        const named = nodes.filter((node) => node.name);
        const saved = (target.georef?.control_points as SavedPoint[] | undefined) ?? [];
        const initial: Row[] = saved.map((point, index) => {
          const gate = named.find(
            (node) =>
              Math.hypot(node.point.coordinates[0] - point.x, node.point.coordinates[1] - point.y) < 0.5,
          );
          return {
            key: index,
            source: gate ? String(gate.id) : "custom",
            x: String(point.x),
            y: String(point.y),
            coords: `${point.lat}, ${point.lng}`,
          };
        });
        while (initial.length < 3) {
          initial.push({ key: 100 + initial.length, source: "", x: "", y: "", coords: "" });
        }
        if (!active) return;
        setCampus(target);
        setGates(named);
        setRows(initial);
      } catch (err) {
        if (active) {
          setNotice({
            tone: "error",
            text: err instanceof ApiError ? err.message : "Could not load the campus",
          });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [allowed]);

  function update(key: number, patch: Partial<Row>) {
    setRows((previous) =>
      previous ? previous.map((row) => (row.key === key ? { ...row, ...patch } : row)) : previous,
    );
  }

  async function save() {
    if (!campus || !rows) return;
    setNotice(null);
    const points: SavedPoint[] = [];
    for (const row of rows) {
      const coords = parseCoords(row.coords);
      if (!coords) {
        setNotice({
          tone: "error",
          text: "Every row needs coordinates like -1.0912, 37.0123 (latitude, then longitude).",
        });
        return;
      }
      let x: number;
      let y: number;
      if (row.source === "custom") {
        x = Number(row.x);
        y = Number(row.y);
      } else {
        const gate = gates.find((node) => String(node.id) === row.source);
        if (!gate) {
          setNotice({ tone: "error", text: "Choose a gate or a custom spot for every row." });
          return;
        }
        [x, y] = gate.point.coordinates;
      }
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        setNotice({ tone: "error", text: "Custom spots need a number for X and Y." });
        return;
      }
      points.push({ lat: coords[0], lng: coords[1], x, y });
    }
    if (points.length < 3) {
      setNotice({ tone: "error", text: "Add at least three points." });
      return;
    }
    setBusy(true);
    try {
      const updated = await api<AdminCampus>(`/campuses/${campus.id}/calibration`, {
        method: "PUT",
        json: { control_points: points },
      });
      setCampus(updated);
      setNotice({
        tone: "success",
        text: "Calibration saved. Publish the map so visitors' phones use it.",
      });
    } catch (err) {
      setNotice({
        tone: "error",
        text: err instanceof ApiError ? err.message : "The calibration could not be saved",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) {
    return (
      <Card>
        <p className="text-sm text-muted">Only super admins can calibrate GPS.</p>
      </Card>
    );
  }

  if (!rows || !campus) {
    return (
      <div className="max-w-2xl space-y-4">
        {notice ? (
          <Notice tone={notice.tone}>{notice.text}</Notice>
        ) : (
          <div className="grid place-items-center py-20 text-muted">
            <Spinner className="size-6" />
          </div>
        )}
      </div>
    );
  }

  const georef = campus.georef as { meters_per_unit?: number; rmse_m?: number; points?: number } | null;
  const rating = georef?.rmse_m !== undefined ? quality(georef.rmse_m) : null;

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="GPS calibration"
        description="Teach the map where it sits on the real earth, so phones can show visitors' live location."
      />

      <Card>
        <p className="text-sm font-medium">How to do it</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Place gates (or other clear landmarks) on roads in the map editor.</li>
          <li>
            Open the same spots in Google Maps, right-click each one, and click the coordinates at the
            top of the menu to copy them.
          </li>
          <li>Pick the gate below and paste the coordinates. Use three or more points spread far apart.</li>
        </ol>
      </Card>

      {georef?.points && rating && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Current calibration</p>
            <p className="text-sm">
              {georef.points} points · 1 map unit ≈ {georef.meters_per_unit} m · average error{" "}
              {georef.rmse_m} m
            </p>
          </div>
          <Badge tone={rating.tone}>{rating.label}</Badge>
        </Card>
      )}

      <div className="space-y-3">
        {rows.map((row, index) => (
          <Card key={row.key} className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Point {index + 1}</p>
              {rows.length > 3 && (
                <button
                  type="button"
                  onClick={() => setRows((previous) => previous?.filter((item) => item.key !== row.key) ?? previous)}
                  aria-label="Remove this point"
                  className="text-muted transition-colors hover:text-danger"
                >
                  <Trash2 className="size-4" />
                </button>
              )}
            </div>
            <SelectField
              label="Place on the map"
              value={row.source}
              onChange={(event) => update(row.key, { source: event.target.value })}
            >
              <option value="">Choose a gate</option>
              {gates.map((gate) => (
                <option key={gate.id} value={gate.id}>
                  {gate.name}
                </option>
              ))}
              <option value="custom">A custom spot (enter map X and Y)</option>
            </SelectField>
            {row.source === "custom" && (
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Map X"
                  inputMode="decimal"
                  value={row.x}
                  onChange={(event) => update(row.key, { x: event.target.value })}
                />
                <Field
                  label="Map Y"
                  inputMode="decimal"
                  value={row.y}
                  onChange={(event) => update(row.key, { y: event.target.value })}
                />
              </div>
            )}
            <Field
              label="Coordinates from Google Maps"
              value={row.coords}
              placeholder="-1.0912, 37.0123"
              hint="Latitude, then longitude."
              onChange={(event) => update(row.key, { coords: event.target.value })}
            />
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          onClick={() => {
            setRows((previous) =>
              previous
                ? [...previous, { key: counter, source: "", x: "", y: "", coords: "" }]
                : previous,
            );
            setCounter((value) => value + 1);
          }}
        >
          <Plus className="size-4" />
          Add a point
        </Button>
        <Button onClick={save} loading={busy}>
          Save calibration
        </Button>
      </div>

      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
    </div>
  );
}