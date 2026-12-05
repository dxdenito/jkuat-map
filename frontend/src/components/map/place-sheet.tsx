"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Navigation, X } from "lucide-react";
import { Badge, cx } from "@/components/ui";
import type { PreparedMap } from "@/lib/map/prepare";
import { LAYER_LABELS } from "@/lib/map/style";
import type { Destination } from "@/lib/map/types";

export type Selection = { key: string; destinationId?: number };

type View = {
  title: string;
  subtitle: string;
  badge: string;
  description: string;
  destinations: Destination[];
  activeId?: number;
  nodeId: number | null;
  destinationName: string;
};

function titleCase(value: string): string {
  const text = value.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function describe(selection: Selection, map: PreparedMap): View | null {
  const [kind, rawId] = selection.key.split(":");
  const id = Number(rawId);

  if (kind === "building") {
    const building = map.buildingIndex.get(id);
    if (!building) return null;
    const active = building.destinations.find((item) => item.id === selection.destinationId);
    if (active) {
      return {
        title: active.name,
        subtitle: [building.name, active.floor].filter(Boolean).join(" · "),
        badge: titleCase(active.kind),
        description: active.description,
        destinations: building.destinations,
        activeId: active.id,
        nodeId: building.entrance_node_id,
        destinationName: active.name,
      };
    }
    return {
      title: building.name,
      subtitle: building.code,
      badge: "Building",
      description: building.description,
      destinations: building.destinations,
      nodeId: building.entrance_node_id,
      destinationName: building.name,
    };
  }

  if (kind === "feature") {
    const feature = map.featureIndex.get(id);
    if (!feature) return null;
    return {
      title: feature.name,
      subtitle: "",
      badge: LAYER_LABELS[feature.layer] ?? "Facility",
      description: "",
      destinations: [],
      nodeId: feature.access_node_id,
      destinationName: feature.name,
    };
  }

  const target = map.targets.get(selection.key);
  if (!target) return null;
  return {
    title: target.name,
    subtitle: "",
    badge: "Gate",
    description: "",
    destinations: [],
    nodeId: id,
    destinationName: target.name,
  };
}

type Props = {
  selection: Selection | null;
  map: PreparedMap;
  onSelectDestination: (destinationId: number) => void;
  onDirections: (nodeId: number, name: string) => void;
  onClose: () => void;
};

export function PlaceSheet({
  selection,
  map,
  onSelectDestination,
  onDirections,
  onClose,
}: Props) {
  const view = selection ? describe(selection, map) : null;

  return (
    <AnimatePresence>
      {selection && view && (
        <motion.section
          key={selection.key}
          initial={{ y: 48, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 48, opacity: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 36 }}
          className="absolute inset-x-0 bottom-0 z-20 max-h-[46dvh] overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl md:inset-x-auto md:bottom-4 md:left-4 md:w-96 md:rounded-3xl md:pb-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Badge tone="success">{view.badge}</Badge>
              <h2 className="mt-2 text-lg font-semibold leading-snug">{view.title}</h2>
              {view.subtitle && <p className="mt-0.5 text-sm text-muted">{view.subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close details"
              className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-line transition-colors hover:bg-brand-soft"
            >
              <X className="size-4" />
            </button>
          </div>

          {view.description && (
            <p className="mt-3 text-sm leading-relaxed text-muted">{view.description}</p>
          )}

          <button
            type="button"
            disabled={view.nodeId === null}
            onClick={() => view.nodeId !== null && onDirections(view.nodeId, view.destinationName)}
            title={view.nodeId === null ? "This place has no walkable entrance yet" : undefined}
            className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-medium text-on-brand transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Navigation className="size-4" />
            Get directions
          </button>

          {view.destinations.length > 0 && (
            <div className="mt-5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Inside this building
              </p>
              <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">
                {view.destinations.map((destination) => (
                  <li key={destination.id}>
                    <button
                      type="button"
                      onClick={() => onSelectDestination(destination.id)}
                      className={cx(
                        "flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-brand-soft",
                        destination.id === view.activeId && "bg-brand-soft font-medium",
                      )}
                    >
                      <span className="min-w-0 truncate">{destination.name}</span>
                      {destination.floor && (
                        <span className="shrink-0 text-xs text-muted">{destination.floor}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </motion.section>
      )}
    </AnimatePresence>
  );
}