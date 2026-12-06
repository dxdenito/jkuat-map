"use client";

import { Trash2, X } from "lucide-react";
import { useState } from "react";
import { TextInput } from "@/components/editor/properties-panel";
import { Switch, cx } from "@/components/ui";
import type { SnapshotEdge } from "@/lib/map/types";

type Props = {
  edge: SnapshotEdge;
  metersPerUnit: number;
  onChange: (fields: Record<string, unknown>) => void;
  onReverse: () => void;
  onDelete: () => void;
  onClose: () => void;
};

export function EdgePanel({ edge, metersPerUnit, onChange, onReverse, onDelete, onClose }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const open = !edge.restricted && edge.pedestrian_ok !== false;
  const road = edge.kind === "road";

  return (
    <section className="absolute inset-x-0 bottom-0 z-20 max-h-[58dvh] overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl md:inset-x-auto md:bottom-3 md:left-[6rem] md:top-20 md:max-h-none md:w-80 md:rounded-3xl md:pb-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{road ? "Road" : "Path"} segment</h2>
          <p className="text-xs text-muted">{Math.round(edge.length * metersPerUnit)} m long</p>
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
            ["road", "Road"],
            ["pathway", "Path"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => edge.kind !== value && onChange({ kind: value })}
            className={cx(
              "h-8 rounded-lg transition-colors",
              edge.kind === value ? "bg-brand text-on-brand" : "text-muted hover:bg-brand-soft",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-4">
        <TextInput
          key={`name:${edge.id}:${edge.name ?? ""}`}
          label="Name"
          value={edge.name ?? ""}
          placeholder="Main Avenue"
          onCommit={(value) => onChange({ name: value === "" ? null : value })}
        />
        <Switch
          checked={open}
          onChange={(value) => onChange({ restricted: !value, pedestrian_ok: true })}
          label="Open for walking"
          description="Turn off to close this stretch. Routes will avoid it."
        />
        <Switch
          checked={edge.one_way}
          onChange={(value) => onChange({ one_way: value })}
          label="One-way"
          description="Walkers can only travel from the start to the end."
        />
      </div>

      {edge.one_way && (
        <button
          type="button"
          onClick={onReverse}
          className="mt-3 h-10 w-full rounded-xl border border-line text-sm font-medium transition-colors hover:bg-brand-soft"
        >
          Reverse direction
        </button>
      )}

      <p className="mt-4 text-xs text-muted">
        Drag the round handles at the ends to move a junction, or drop one on another road to connect
        them. Drag the dots along the line to reshape it.
      </p>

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
        {confirmDelete ? "Tap again to delete" : "Delete this segment"}
      </button>
    </section>
  );
}