"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { StartPicker } from "@/components/map/start-picker";
import { Badge, Spinner, cx } from "@/components/ui";
import type { StartChoice } from "@/lib/map/directions";
import type { Place } from "@/lib/map/local-search";
import type { Route } from "@/lib/map/types";

type Props = {
  open: boolean;
  destinationName: string;
  start: StartChoice | null;
  route: Route | null;
  loading: boolean;
  error: string | null;
  issue: string | null;
  accuracy: number | null;
  canUseGps: boolean;
  picking: boolean;
  activeStep: number;
  places: Place[];
  onUseGps: () => void;
  onPickOnMap: () => void;
  onPickPlace: (place: Place) => void;
  onStep: (index: number) => void;
  onRecalc: () => void;
  onClose: () => void;
};

function iconFor(maneuver: string): LucideIcon {
  switch (maneuver) {
    case "slight_left":
      return ArrowUpLeft;
    case "slight_right":
      return ArrowUpRight;
    case "turn_left":
    case "sharp_left":
      return CornerUpLeft;
    case "turn_right":
    case "sharp_right":
      return CornerUpRight;
    case "uturn":
      return Undo2;
    case "arrive":
      return Flag;
    default:
      return ArrowUp;
  }
}

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters)} m`;
}

function formatDuration(seconds: number): string {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

function startSummary(start: StartChoice | null, accuracy: number | null) {
  if (!start) return { title: "Choose where you are", badge: null, tone: "neutral" as const };
  if (start.mode === "gps") {
    const suffix = accuracy !== null ? ` (±${Math.round(accuracy)} m)` : "";
    return { title: "Your location", badge: `Detected${suffix}`, tone: "success" as const };
  }
  if (start.mode === "point") {
    return { title: "A point on the map", badge: "Chosen by you", tone: "warning" as const };
  }
  return { title: start.label, badge: "Place", tone: "neutral" as const };
}

const optionClass =
  "flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line text-xs font-medium transition-colors hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50";

export function DirectionsPanel(props: Props) {
  const {
    open,
    destinationName,
    start,
    route,
    loading,
    error,
    issue,
    accuracy,
    canUseGps,
    picking,
    activeStep,
    places,
    onUseGps,
    onPickOnMap,
    onPickPlace,
    onStep,
    onRecalc,
    onClose,
  } = props;
  const [showPicker, setShowPicker] = useState(false);
  const summary = startSummary(start, accuracy);
  const current = route?.steps[activeStep];
  const following = route?.steps[activeStep + 1];
  const CurrentIcon = current ? iconFor(current.maneuver) : ArrowUp;

  return (
    <AnimatePresence>
      {open && (
        <motion.section
          key="directions"
          initial={{ y: 48, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 48, opacity: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 36 }}
          className="absolute inset-x-0 bottom-0 z-20 max-h-[56dvh] overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl md:inset-x-auto md:bottom-4 md:left-4 md:max-h-[calc(100dvh-8rem)] md:w-96 md:rounded-3xl md:pb-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Directions to</p>
              <h2 className="mt-1 text-lg font-semibold leading-snug">{destinationName}</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Clear directions"
              className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-line transition-colors hover:bg-brand-soft"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-4 rounded-2xl border border-line p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-muted">From</p>
                <p className="truncate text-sm font-medium">{summary.title}</p>
              </div>
              {summary.badge && <Badge tone={summary.tone}>{summary.badge}</Badge>}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={!canUseGps}
                title={canUseGps ? undefined : "Live location is not set up for this campus yet"}
                onClick={() => {
                  setShowPicker(false);
                  onUseGps();
                }}
                className={optionClass}
              >
                <LocateFixed className="size-4" />
                My location
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPicker(false);
                  onPickOnMap();
                }}
                className={cx(optionClass, picking && "bg-brand-soft")}
              >
                <MapPin className="size-4" />
                On map
              </button>
              <button
                type="button"
                onClick={() => setShowPicker((value) => !value)}
                className={cx(optionClass, showPicker && "bg-brand-soft")}
              >
                <Search className="size-4" />
                Place
              </button>
            </div>
            {showPicker && (
              <StartPicker
                places={places}
                onPick={(place) => {
                  setShowPicker(false);
                  onPickPlace(place);
                }}
              />
            )}
          </div>

          {(issue || error) && (
            <p role="status" className="mt-3 text-sm text-muted">
              {error ?? issue}
            </p>
          )}

          {loading && !error && (
            <div className="mt-5 flex items-center gap-2 text-sm text-muted">
              <Spinner className="size-4" />
              Finding the best walking route
            </div>
          )}

          {route && current && (
            <div className="mt-4">
              <div className="flex items-baseline justify-between">
                <p className="text-2xl font-semibold tracking-tight">
                  {formatDuration(route.duration)}
                </p>
                <p className="text-sm text-muted">{formatDistance(route.distance)} walking</p>
              </div>

              <div className="mt-3 flex items-center gap-3 rounded-2xl bg-brand-soft p-3.5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-on-brand">
                  <CurrentIcon className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-snug">{current.text}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {current.maneuver === "arrive"
                      ? "You have reached your destination"
                      : `${formatDistance(current.distance)}${following ? ` then ${following.text.toLowerCase()}` : ""}`}
                  </p>
                </div>
              </div>

              <ol className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line">
                {route.steps.map((step, index) => {
                  const Icon = iconFor(step.maneuver);
                  return (
                    <li key={index}>
                      <button
                        type="button"
                        onClick={() => onStep(index)}
                        className={cx(
                          "flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-brand-soft",
                          index === activeStep && "bg-brand-soft font-medium",
                        )}
                      >
                        <Icon className="size-4 shrink-0 text-muted" />
                        <span className="min-w-0 flex-1">{step.text}</span>
                        {step.distance > 0 && (
                          <span className="shrink-0 text-xs text-muted">
                            {formatDistance(step.distance)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={onRecalc}
              disabled={!start}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-sm font-medium transition-colors hover:bg-brand-soft disabled:opacity-50"
            >
              <RefreshCw className="size-4" />
              Recalculate
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ink text-sm font-medium text-surface transition-opacity hover:opacity-90"
            >
              Clear route
            </button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}