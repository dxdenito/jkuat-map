"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { progressOn, stepAt } from "@/lib/map/progress";
import type { Pt, Route } from "@/lib/map/types";

export type StartChoice =
  | { mode: "gps" }
  | { mode: "point"; point: Pt }
  | { mode: "node"; nodeId: number; label: string };

export type Destination = { nodeId: number; name: string };

type Result = { key: string; route: Route | null; error: string | null };

const OFF_ROUTE_METERS = 25;
const ARRIVE_METERS = 10;
const RECALC_COOLDOWN_MS = 12000;
const FALLBACK_ERROR = "A route could not be found.";

function startKey(start: StartChoice): string {
  if (start.mode === "gps") return "gps";
  if (start.mode === "node") return `node:${start.nodeId}`;
  return `point:${start.point[0].toFixed(1)},${start.point[1].toFixed(1)}`;
}

async function fetchRoute(params: URLSearchParams, signal: AbortSignal): Promise<Route> {
  const res = await fetch(`/api/v1/public/route?${params.toString()}`, { signal });
  if (!res.ok) {
    let message = FALLBACK_ERROR;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      message = FALLBACK_ERROR;
    }
    throw new Error(message);
  }
  return (await res.json()) as Route;
}

export function useDirections(gpsPoint: Pt | null, metersPerUnit: number) {
  const [destination, setDestination] = useState<Destination | null>(null);
  const [start, setStart] = useState<StartChoice | null>(null);
  const [nonce, setNonce] = useState(0);
  const [manualStep, setManualStep] = useState(0);
  const [picking, setPicking] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const gpsRef = useRef<Pt | null>(gpsPoint);
  const lastRecalc = useRef(0);

  useEffect(() => {
    gpsRef.current = gpsPoint;
  });

  const hasGps = gpsPoint !== null;
  const focusKey = destination && start ? `${destination.nodeId}|${startKey(start)}` : null;
  const requestKey =
    focusKey && (start?.mode !== "gps" || hasGps) ? `${focusKey}|${nonce}` : null;

  useEffect(() => {
    if (!requestKey || !destination || !start) return;
    const point =
      start.mode === "gps" ? gpsRef.current : start.mode === "point" ? start.point : null;
    if (start.mode !== "node" && !point) return;

    const params = new URLSearchParams({
      to_node: String(destination.nodeId),
      destination: destination.name,
    });
    if (start.mode === "node") {
      params.set("from_node", String(start.nodeId));
    } else if (point) {
      params.set("from_x", point[0].toFixed(2));
      params.set("from_y", point[1].toFixed(2));
    }

    const controller = new AbortController();
    fetchRoute(params, controller.signal)
      .then((route) => setResult({ key: requestKey, route, error: null }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setResult({
          key: requestKey,
          route: null,
          error: error instanceof Error ? error.message : FALLBACK_ERROR,
        });
      });
    return () => controller.abort();
  }, [requestKey, destination, start]);

  const current = result && result.key === requestKey ? result : null;
  const route = current?.route ?? null;
  const error = current?.error ?? null;
  const loading = requestKey !== null && current === null;

  const progress = useMemo(
    () => (route && start?.mode === "gps" && gpsPoint ? progressOn(route.polyline, gpsPoint) : null),
    [route, start, gpsPoint],
  );

  const activeStep = useMemo(() => {
    if (!route) return 0;
    const last = route.steps.length - 1;
    if (progress) {
      if (route.distance - progress.along * metersPerUnit <= ARRIVE_METERS) return last;
      return Math.min(stepAt(route.steps, progress.index), last);
    }
    return Math.min(manualStep, last);
  }, [route, progress, manualStep, metersPerUnit]);

  const offRoute = progress !== null && progress.offset * metersPerUnit > OFF_ROUTE_METERS;

  useEffect(() => {
    if (!offRoute) return;
    const now = Date.now();
    if (now - lastRecalc.current < RECALC_COOLDOWN_MS) return;
    lastRecalc.current = now;
    const timer = window.setTimeout(() => setNonce((value) => value + 1), 0);
    return () => window.clearTimeout(timer);
  }, [offRoute, gpsPoint]);

  const begin = useCallback((next: Destination, initial: StartChoice | null) => {
    setDestination(next);
    setStart(initial);
    setManualStep(0);
    setPicking(false);
    setResult(null);
  }, []);

  const chooseStart = useCallback((choice: StartChoice | null) => {
    setStart(choice);
    setManualStep(0);
    setPicking(false);
  }, []);

  const clear = useCallback(() => {
    setDestination(null);
    setStart(null);
    setPicking(false);
    setResult(null);
  }, []);

  const recalc = useCallback(() => setNonce((value) => value + 1), []);

  const actions = useMemo(
    () => ({ begin, chooseStart, clear, recalc, setStep: setManualStep, setPicking }),
    [begin, chooseStart, clear, recalc],
  );

  return {
    destination,
    start,
    route,
    error,
    loading,
    activeStep,
    picking,
    progress,
    focusKey,
    actions,
  };
}