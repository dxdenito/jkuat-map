"use client";

import { Trash2, X } from "lucide-react";
import { useState } from "react";
import { NumberInput, TextInput } from "@/components/editor/properties-panel";
import { Switch, cx } from "@/components/ui";
import type { Frame } from "@/lib/editor/geometry";
import type { SnapshotFeature } from "@/lib/map/types";

type Props = {
  feature: SnapshotFeature;
  frame: Frame | null;
  metersPerUnit: number;
  mode: "transform" | "reshape";
  onMode: (mode: "transform" | "reshape") => void;
  onMeta: (fields: Record<string, unknown>) => void;
  onFrame: (frame: Frame) => void;
  onDelete: () => void;
  onClose: () => void;
};

const AREA_LAYERS: [string, string][] = [
  ["boundary", "Campus outline"],
  ["garden", "Garden"],
  ["water", "Water"],
  ["sports", "Sports field"],
  ["playground", "Playground"],
  ["swimming_pool", "Swimming pool"],
  ["parking", "Parking"],
  ["other", "Other"],
];

const POINT_LAYERS: [string, string][] = [
  ["tree", "Tree"],
  ["bus_stop", "Bus stop"],
  ["cafeteria", "Cafeteria"],
  ["landmark", "Landmark"],
  ["library", "Library"],
  ["hostel", "Hostel"],
  ["other", "Other"],
];

const TREE_SIZES: [number, string][] = [
  [8, "Small"],
  [10, "Medium"],
  [12, "Large"],
];

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15";

export function FeaturePanel({
  feature,
  frame,
  metersPerUnit,
  mode,
  onMode,
  onMeta,
  onFrame,
  onDelete,
  onClose,
}: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const area = feature.geometry.type === "Polygon";
  const tree = feature.layer === "tree";
  const options = area ? AREA_LAYERS : POINT_LAYERS;
  const radius = Number(feature.style.radius) || 10;

  return (
    <section className="absolute inset-x-0 bottom-0 z-20 max-h-[58dvh] overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl md:inset-x-auto md:bottom-3 md:left-[6rem] md:top-20 md:max-h-none md:w-80 md:rounded-3xl md:pb-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{area ? "Area" : tree ? "Tree" : "Point"}</h2>
          {frame && (
            <p className="text-xs text-muted">
              {Math.round(frame.w * metersPerUnit)} m × {Math.round(frame.h * metersPerUnit)} m
            </p>
          )}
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

      {area && (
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
      )}

      <div className="mt-4 space-y-3">
        {!tree && (
          <TextInput
            key={`name:${feature.id}:${feature.name}`}
            label="Name"
            value={feature.name}
            onCommit={(value) => onMeta({ name: value })}
          />
        )}

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">Type</span>
          <select
            value={feature.layer}
            onChange={(event) => onMeta({ layer: event.target.value })}
            className={inputClass}
          >
            {options.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>

        {tree && (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">Size</span>
            <select
              value={radius}
              onChange={(event) =>
                onMeta({ style: { ...feature.style, radius: Number(event.target.value) } })
              }
              className={inputClass}
            >
              {TREE_SIZES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}

        {!tree && (
          <>
            <Switch
              checked={feature.searchable}
              onChange={(value) =>
                onMeta(
                  value && feature.access_node_id === null
                    ? { is_searchable: true, geometry: feature.geometry }
                    : { is_searchable: value },
                )
              }
              label="Show in search"
              description="Visitors can find it and get directions. It needs a name."
            />
            <TextInput
              key={`alias:${feature.id}:${feature.aliases.join(",")}`}
              label="Other names (separate with commas)"
              value={feature.aliases.join(", ")}
              placeholder="Canteen, Cafe"
              onCommit={(value) =>
                onMeta({
                  aliases: value
                    .split(",")
                    .map((item) => item.trim())
                    .filter(Boolean),
                })
              }
            />
            <TextInput
              key={`desc:${feature.id}:${feature.description ?? ""}`}
              label="Description"
              value={feature.description ?? ""}
              multiline
              onCommit={(value) => onMeta({ description: value })}
            />
          </>
        )}
      </div>

      {area && frame && (
        <details className="mt-5 rounded-2xl border border-line p-3.5">
          <summary className="cursor-pointer text-sm font-medium">Advanced: exact size</summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <NumberInput
              label="Width"
              suffix="m"
              value={frame.w * metersPerUnit}
              onCommit={(value) => onFrame({ ...frame, w: Math.max(1, value) / metersPerUnit })}
            />
            <NumberInput
              label="Length"
              suffix="m"
              value={frame.h * metersPerUnit}
              onCommit={(value) => onFrame({ ...frame, h: Math.max(1, value) / metersPerUnit })}
            />
            <NumberInput
              label="Rotation"
              suffix="°"
              value={(frame.angle * 180) / Math.PI}
              onCommit={(value) => onFrame({ ...frame, angle: (value * Math.PI) / 180 })}
            />
          </div>
        </details>
      )}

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
        {confirmDelete ? "Tap again to delete" : "Delete"}
      </button>
    </section>
  );
}