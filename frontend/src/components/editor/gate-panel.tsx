"use client";

import { X } from "lucide-react";
import { TextInput } from "@/components/editor/properties-panel";
import type { SnapshotNode } from "@/lib/map/types";

type Props = {
  node: SnapshotNode;
  onRename: (name: string) => void;
  onRemove: () => void;
  onClose: () => void;
};

export function GatePanel({ node, onRename, onRemove, onClose }: Props) {
  return (
    <section className="absolute inset-x-0 bottom-0 z-20 rounded-t-3xl border border-line bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl md:inset-x-auto md:bottom-auto md:left-[6rem] md:top-20 md:w-80 md:rounded-3xl md:pb-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Gate</h2>
          <p className="text-xs text-muted">A named entrance to the campus on a road or path.</p>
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

      <div className="mt-4">
        <TextInput
          key={`gate:${node.id}:${node.name ?? ""}`}
          label="Name"
          value={node.name ?? ""}
          placeholder="Main Gate"
          onCommit={(value) => value && onRename(value)}
        />
      </div>

      <button
        type="button"
        onClick={onRemove}
        className="mt-4 h-10 w-full rounded-xl border border-line text-sm font-medium transition-colors hover:bg-brand-soft"
      >
        Remove the gate marker
      </button>
      <p className="mt-2 text-xs text-muted">
        The road stays. It just stops being a named gate.
      </p>
    </section>
  );
}