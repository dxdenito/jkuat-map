"use client";

import { motion } from "framer-motion";

const OPTIONS: [string, string][] = [
  ["boundary", "Campus outline"],
  ["garden", "Green area or garden"],
  ["water", "Water or dam"],
  ["sports", "Sports field"],
  ["playground", "Playground"],
  ["swimming_pool", "Swimming pool"],
  ["parking", "Parking"],
];

type Props = {
  count: number;
  layer: string;
  onLayer: (layer: string) => void;
  onUndo: () => void;
  onCancel: () => void;
  onFinish: () => void;
};

export function AreaDrawBar({ count, layer, onLayer, onUndo, onCancel, onFinish }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="absolute bottom-24 left-1/2 z-30 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 rounded-2xl border border-line bg-surface p-3.5 shadow-xl md:bottom-6"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">
          Tracing an outline
          {count > 0 && (
            <span className="font-normal text-muted">
              {" "}
              · {count} point{count === 1 ? "" : "s"}
            </span>
          )}
        </p>
        <select
          value={layer}
          onChange={(event) => onLayer(event.target.value)}
          aria-label="What are you tracing"
          className="h-9 rounded-xl border border-line bg-surface px-2 text-sm outline-none focus:border-brand"
        >
          {OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-1 text-xs text-muted">
        Tap along the edge, one point at a time. Close the shape by tapping the first point (the large
        green dot), or press Finish.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onUndo}
          disabled={count === 0}
          className="h-9 flex-1 rounded-xl border border-line text-sm transition-colors hover:bg-brand-soft disabled:opacity-50"
        >
          Undo point
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="h-9 flex-1 rounded-xl border border-line text-sm transition-colors hover:bg-brand-soft"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onFinish}
          disabled={count < 3}
          className="h-9 flex-1 rounded-xl bg-brand text-sm font-medium text-on-brand transition-colors hover:bg-brand-strong disabled:opacity-50"
        >
          Finish
        </button>
      </div>
    </motion.div>
  );
}