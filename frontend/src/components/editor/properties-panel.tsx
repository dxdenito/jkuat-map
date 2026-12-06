"use client";

import { Trash2, X } from "lucide-react";
import { useState } from "react";
import { cx } from "@/components/ui";
import { openRing, round2, type Frame } from "@/lib/editor/geometry";
import { toGeo, toMap, type Georef } from "@/lib/map/geo";
import type { Pt, SnapshotBuilding, SnapshotCategory } from "@/lib/map/types";

type Props = {
  building: SnapshotBuilding;
  ring: Pt[];
  frame: Frame;
  categories: SnapshotCategory[];
  georef: Georef;
  mode: "transform" | "reshape";
  onMode: (mode: "transform" | "reshape") => void;
  onMeta: (fields: Record<string, unknown>) => void;
  onFrame: (frame: Frame) => void;
  onVertex: (index: number, point: Pt) => void;
  onRemoveVertex: (index: number) => void;
  onDelete: () => void;
  onClose: () => void;
  entranceSet: boolean;
  placingEntrance: boolean;
  onPlaceEntrance: () => void;
  onRemoveEntrance: () => void;
};

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15";

export function TextInput({
  label,
  value,
  onCommit,
  placeholder,
  multiline = false,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  const handle = (next: string) => {
    const trimmed = next.trim();
    if (trimmed !== value) onCommit(trimmed);
  };
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {multiline ? (
        <textarea
          defaultValue={value}
          placeholder={placeholder}
          rows={3}
          onBlur={(event) => handle(event.target.value)}
          className={cx(inputClass, "h-auto resize-none py-2")}
        />
      ) : (
        <input
          defaultValue={value}
          placeholder={placeholder}
          onBlur={(event) => handle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          className={inputClass}
        />
      )}
    </label>
  );
}

export function NumberInput({
  label,
  value,
  onCommit,
  suffix,
  step = 1,
  digits = 2,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  suffix?: string;
  step?: number;
  digits?: number;
}) {
  const shown = Number(value.toFixed(digits));
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted">{label}</span>
      <div className="relative">
        <input
          key={shown}
          type="number"
          inputMode="decimal"
          step={step}
          defaultValue={shown}
          onBlur={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next) && Math.abs(next - value) > 1e-6) onCommit(next);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          className={cx(inputClass, suffix && "pr-9")}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">
            {suffix}
          </span>
        )}
      </div>
    </label>
  );
}

export function PropertiesPanel({
  building,
  ring,
  frame,
  categories,
  georef,
  mode,
  onMode,
  onMeta,
  onFrame,
  onVertex,
  onRemoveVertex,
  onDelete,
  onClose,
  entranceSet,
  placingEntrance,
  onPlaceEntrance,
  onRemoveEntrance,
}: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const scale = georef.metersPerUnit;
  const options = categories.filter((category) => category.scope === "building");
  const points = openRing(ring);
  const center = toGeo([frame.cx, frame.cy], georef);

  return (
    <section className="absolute inset-x-0 bottom-0 z-20 max-h-[58dvh] overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl md:inset-x-auto md:bottom-3 md:left-[6rem] md:top-20 md:max-h-none md:w-80 md:rounded-3xl md:pb-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Building</h2>
          <p className="text-xs text-muted">
            {Math.round(frame.w * scale)} m × {Math.round(frame.h * scale)} m
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="flex size-9 items-center justify-center rounded-xl border border-line transition-colors hover:bg-brand-soft"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-2 rounded-xl border border-line p-1 text-xs font-medium">
        {(
          [
            ["transform", "Move and resize"],
            ["reshape", "Reshape corners"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => onMode(value)}
            className={cx(
              "h-8 rounded-lg transition-colors",
              mode === value ? "bg-brand text-on-brand" : "text-muted hover:bg-brand-soft",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        <TextInput
          key={`name:${building.id}:${building.name}`}
          label="Name"
          value={building.name}
          onCommit={(value) => value && onMeta({ name: value })}
        />
        <TextInput
          key={`code:${building.id}:${building.code}`}
          label="Short code"
          value={building.code}
          onCommit={(value) => value && onMeta({ code: value })}
        />
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">Type of building</span>
          <select
            value={building.category_id ?? ""}
            onChange={(event) =>
              onMeta({ category_id: event.target.value === "" ? null : Number(event.target.value) })
            }
            className={inputClass}
          >
            <option value="">No type</option>
            {options.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <TextInput
          key={`desc:${building.id}:${building.description}`}
          label="Description"
          value={building.description}
          multiline
          onCommit={(value) => onMeta({ description: value })}
        />
        <TextInput
          key={`alias:${building.id}:${building.aliases.join(",")}`}
          label="Other names (separate with commas)"
          value={building.aliases.join(", ")}
          placeholder="Admin, Main block"
          onCommit={(value) =>
            onMeta({
              aliases: value
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean),
            })
          }
        />
      </div>

      <div className="mt-5 rounded-2xl border border-line p-3.5">
        <p className="text-sm font-medium">Entrance</p>
        <p className="mt-0.5 text-xs text-muted">
          {entranceSet
            ? "Connected to the roads and paths, so directions can end here."
            : "Not connected yet. Directions cannot reach this building."}
        </p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onPlaceEntrance}
            className={cx(
              "h-9 flex-1 rounded-xl border text-sm font-medium transition-colors",
              placingEntrance
                ? "border-brand bg-brand-soft text-brand"
                : "border-line hover:bg-brand-soft",
            )}
          >
            {placingEntrance ? "Tap the building edge" : entranceSet ? "Move entrance" : "Place entrance"}
          </button>
          {entranceSet && (
            <button
              type="button"
              onClick={onRemoveEntrance}
              className="h-9 rounded-xl border border-line px-3 text-sm text-muted transition-colors hover:text-danger"
            >
              Remove
            </button>
          )}
        </div>
      </div>

      <details className="mt-5 rounded-2xl border border-line p-3.5">
        <summary className="cursor-pointer text-sm font-medium">Advanced: exact position and size</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <NumberInput
            label="Width"
            suffix="m"
            value={frame.w * scale}
            onCommit={(value) => onFrame({ ...frame, w: Math.max(1, value) / scale })}
          />
          <NumberInput
            label="Length"
            suffix="m"
            value={frame.h * scale}
            onCommit={(value) => onFrame({ ...frame, h: Math.max(1, value) / scale })}
          />
          <NumberInput
            label="Rotation"
            suffix="°"
            value={(frame.angle * 180) / Math.PI}
            onCommit={(value) => onFrame({ ...frame, angle: (value * Math.PI) / 180 })}
          />
          <span />
          <NumberInput
            label="Centre X (map)"
            value={frame.cx}
            onCommit={(value) => onFrame({ ...frame, cx: value })}
          />
          <NumberInput
            label="Centre Y (map)"
            value={frame.cy}
            onCommit={(value) => onFrame({ ...frame, cy: value })}
          />
          {center && (
            <>
              <NumberInput
                label="Latitude"
                digits={6}
                step={0.000001}
                value={center.lat}
                onCommit={(value) => {
                  const next = toMap(value, center.lng, georef);
                  if (next) onFrame({ ...frame, cx: next[0], cy: next[1] });
                }}
              />
              <NumberInput
                label="Longitude"
                digits={6}
                step={0.000001}
                value={center.lng}
                onCommit={(value) => {
                  const next = toMap(center.lat, value, georef);
                  if (next) onFrame({ ...frame, cx: next[0], cy: next[1] });
                }}
              />
            </>
          )}
        </div>

        <p className="mt-4 text-xs font-medium text-muted">Corners</p>
        <div className="mt-2 space-y-3">
          {points.map((point, index) => {
            const geo = toGeo(point, georef);
            return (
              <div key={index} className="rounded-xl border border-line p-2.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs text-muted">Corner {index + 1}</span>
                  {points.length > 3 && (
                    <button
                      type="button"
                      onClick={() => onRemoveVertex(index)}
                      className="text-xs text-muted transition-colors hover:text-danger"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <NumberInput
                    label="X"
                    value={point[0]}
                    onCommit={(value) => onVertex(index, [value, point[1]])}
                  />
                  <NumberInput
                    label="Y"
                    value={point[1]}
                    onCommit={(value) => onVertex(index, [point[0], value])}
                  />
                  {geo && (
                    <>
                      <NumberInput
                        label="Latitude"
                        digits={6}
                        step={0.000001}
                        value={geo.lat}
                        onCommit={(value) => {
                          const next = toMap(value, geo.lng, georef);
                          if (next) onVertex(index, [round2(next[0]), round2(next[1])]);
                        }}
                      />
                      <NumberInput
                        label="Longitude"
                        digits={6}
                        step={0.000001}
                        value={geo.lng}
                        onCommit={(value) => {
                          const next = toMap(geo.lat, value, georef);
                          if (next) onVertex(index, [round2(next[0]), round2(next[1])]);
                        }}
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {!georef.calibrated && (
          <p className="mt-3 text-xs text-muted">
            Latitude and longitude appear here once the campus has been calibrated.
          </p>
        )}
      </details>

      <button
        type="button"
        onClick={() => {
          if (confirmDelete) onDelete();
          else setConfirmDelete(true);
        }}
        onBlur={() => setConfirmDelete(false)}
        className={cx(
          "mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors",
          confirmDelete
            ? "border-danger bg-danger text-white"
            : "border-line text-danger hover:bg-danger/10",
        )}
      >
        <Trash2 className="size-4" />
        {confirmDelete ? "Tap again to delete" : "Delete building"}
      </button>
    </section>
  );
}