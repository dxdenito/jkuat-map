"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapControls } from "@/components/map/controls";
import { DirectionsPanel } from "@/components/map/directions-panel";
import { MapCanvas } from "@/components/map/map-canvas";
import { Pin } from "@/components/map/pin";
import { PlaceSheet, type Selection } from "@/components/map/place-sheet";
import { RouteLayer, UserDot } from "@/components/map/route-layer";
import { SearchBox } from "@/components/map/search-box";
import { Spinner } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useDirections } from "@/lib/map/directions";
import { insideCampus, parseGeoref, toMap } from "@/lib/map/geo";
import { useGeolocation } from "@/lib/map/geolocation";
import { DEFAULT_LAYERS, type LayerKey, type LayerState } from "@/lib/map/layers";
import { buildPlaces, type Place } from "@/lib/map/local-search";
import { prepareMap, type Target } from "@/lib/map/prepare";
import { boundsOf, pointBounds } from "@/lib/map/shapes";
import { COLORS } from "@/lib/map/style";
import type { Pt, SearchResult, Snapshot } from "@/lib/map/types";
import { useViewport, type Insets } from "@/lib/map/viewport";
import "./map.css";
import { useLabelDeclutter } from "@/lib/map/declutter";

const OUTSIDE_MARGIN = 150;

function insetsForScreen(): Insets {
  if (window.innerWidth >= 768) return { top: 96, right: 80, bottom: 48, left: 420 };
  return { top: 96, right: 24, bottom: Math.round(window.innerHeight * 0.52), left: 24 };
}

function selectionFor(result: SearchResult): Selection | null {
  if (result.type === "destination" && result.building_id) {
    return { key: `building:${result.building_id}`, destinationId: result.id };
  }
  if (result.type === "building") return { key: `building:${result.id}` };
  if (result.type === "feature") return { key: `feature:${result.id}` };
  if (result.type === "gate") return { key: `gate:${result.id}` };
  return null;
}

function SelectionOverlay({ target }: { target: Target | null }) {
  if (!target) return null;
  return (
    <g pointerEvents="none">
      {target.d && (
        <path
          d={target.d}
          fill="rgba(31, 157, 106, 0.16)"
          stroke={COLORS.accent}
          strokeWidth={5}
          strokeLinejoin="round"
          className="sel-outline"
        />
      )}
      <Pin
        x={target.point[0]}
        y={target.point[1]}
        color={COLORS.accent}
        selected
        label={target.name}
      />
    </g>
  );
}

export function CampusMap() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayerState>(DEFAULT_LAYERS);
  const [selection, setSelection] = useState<Selection | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const worldRef = useRef<SVGGElement>(null);
  const tapRef = useRef<(element: Element | null, client: { x: number; y: number }) => void>(
    () => undefined,
  );
  const lastFocus = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    api<Snapshot>("/public/map")
      .then((data) => {
        if (active) setSnapshot(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : "The map could not be loaded.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const map = useMemo(() => (snapshot ? prepareMap(snapshot) : null), [snapshot]);
  const places = useMemo<Place[]>(() => (snapshot ? buildPlaces(snapshot) : []), [snapshot]);
  const georef = useMemo(() => parseGeoref(snapshot?.campus.georef), [snapshot]);

  const geo = useGeolocation();
  const rawGps = useMemo<Pt | null>(
    () => (geo.fix ? toMap(geo.fix.lat, geo.fix.lng, georef) : null),
    [geo.fix, georef],
  );
  const gpsPoint = useMemo<Pt | null>(
    () =>
      rawGps && map && insideCampus(rawGps, map.width, map.height, OUTSIDE_MARGIN)
        ? rawGps
        : null,
    [rawGps, map],
  );

  const directions = useDirections(gpsPoint, georef.metersPerUnit);
  const { begin, chooseStart, clear, recalc, setStep, setPicking } = directions.actions;
  const { stop: stopGeo, start: startGeo } = geo;

  const { handlers, zoomBy, fit, focus, toWorld } = useViewport({
    containerRef,
    svgRef,
    worldRef,
    width: map?.width ?? 1000,
    height: map?.height ?? 1000,
    ready: map !== null,
    onTap: (element, client) => tapRef.current(element, client),
  });

  useLabelDeclutter(svgRef, worldRef, map, layers.labels);

  const select = useCallback(
    (next: Selection) => {
      const target = map?.targets.get(next.key);
      if (!target) return;
      clear();
      stopGeo();
      setSelection(next);
      focus(target.bounds, insetsForScreen());
    },
    [map, focus, clear, stopGeo],
  );

  useEffect(() => {
    tapRef.current = (element, client) => {
      if (directions.picking) {
        const point = toWorld(client.x, client.y);
        stopGeo();
        chooseStart({ mode: "point", point });
        return;
      }
      const key = element?.closest("[data-target]")?.getAttribute("data-target");
      if (key && map?.targets.has(key)) select({ key });
      else setSelection(null);
    };
  });

  useEffect(() => {
    const { route, focusKey } = directions;
    if (!focusKey) {
      lastFocus.current = null;
      return;
    }
    if (!route || lastFocus.current === focusKey) return;
    lastFocus.current = focusKey;
    focus(boundsOf(route.polyline), insetsForScreen(), { spread: 1.3, minFactor: 1 });
  }, [directions, focus]);

  const onSearchSelect = useCallback(
    (result: SearchResult) => {
      const next = selectionFor(result);
      if (next) select(next);
    },
    [select],
  );

  const onSelectDestination = useCallback((destinationId: number) => {
    setSelection((current) => (current ? { ...current, destinationId } : current));
  }, []);

  const toggleLayer = useCallback((key: LayerKey) => {
    setLayers((current) => ({ ...current, [key]: !current[key] }));
  }, []);

  const beginDirections = useCallback(
    (nodeId: number, name: string) => {
      begin({ nodeId, name }, georef.calibrated ? { mode: "gps" } : null);
      if (georef.calibrated) startGeo();
    },
    [begin, georef.calibrated, startGeo],
  );

  const closeDirections = useCallback(() => {
    clear();
    stopGeo();
  }, [clear, stopGeo]);

  const useMyLocation = useCallback(() => {
    chooseStart({ mode: "gps" });
    startGeo();
  }, [chooseStart, startGeo]);

  const pickPlace = useCallback(
    (place: Place) => {
      stopGeo();
      chooseStart({ mode: "node", nodeId: place.nodeId, label: place.label });
    },
    [chooseStart, stopGeo],
  );

  const pickOnMap = useCallback(() => {
    setPicking(!directions.picking);
  }, [setPicking, directions.picking]);

  const focusStep = useCallback(
    (index: number) => {
      setStep(index);
      const step = directions.route?.steps[index];
      if (step) {
        focus(pointBounds(step.point, 40), insetsForScreen(), { spread: 2.4, minFactor: 2.2 });
      }
    },
    [setStep, directions.route, focus],
  );

  const issue = useMemo(() => {
    if (directions.start?.mode !== "gps") return null;
    if (!georef.calibrated) {
      return "Live location is not set up for this campus yet. Choose your starting point.";
    }
    if (geo.status === "denied") {
      return "Location permission was denied. Choose your starting point instead.";
    }
    if (geo.status === "unavailable") {
      return "This device cannot share its location. Choose your starting point instead.";
    }
    if (geo.status === "error") {
      return "Your location could not be determined. Try again or choose a starting point.";
    }
    if (geo.status === "ready" && rawGps && !gpsPoint) {
      return "You appear to be outside the campus. Choose where to start on the map.";
    }
    if (geo.status === "locating" && !gpsPoint) return "Finding your location…";
    return null;
  }, [directions.start, georef.calibrated, geo.status, rawGps, gpsPoint]);

  const target = selection && map ? (map.targets.get(selection.key) ?? null) : null;
  const inDirections = directions.destination !== null;

  const announcement = directions.route
    ? `Route found. ${Math.max(1, Math.round(directions.route.duration / 60))} minutes, ${Math.round(directions.route.distance)} meters. ${directions.route.steps[directions.activeStep]?.text ?? ""}`
    : target
      ? `Selected ${target.name}`
      : "";

  return (
    <div className="relative h-dvh w-full overflow-hidden" style={{ background: COLORS.surface }}>
      
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      <div
        ref={containerRef}
        className={`absolute inset-0 touch-none ${directions.picking ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
        {...handlers}
      >
        {map && (
          <MapCanvas map={map} layers={layers} svgRef={svgRef} worldRef={worldRef}>
            <SelectionOverlay target={target} />
            {directions.route && (
              <RouteLayer
                route={directions.route}
                activeStep={directions.activeStep}
                showStartRing={directions.start?.mode !== "gps"}
              />
            )}
            {inDirections && gpsPoint && geo.fix && (
              <UserDot
                point={gpsPoint}
                accuracyUnits={geo.fix.accuracy / georef.metersPerUnit}
              />
            )}
          </MapCanvas>
        )}
      </div>

      {!map && !error && (
        <div className="absolute inset-0 grid place-items-center text-muted">
          <Spinner className="size-6" />
        </div>
      )}

      {error && (
        <div className="absolute inset-0 grid place-items-center px-6 text-center">
          <p className="max-w-sm text-sm text-muted">{error}</p>
        </div>
      )}

      <SearchBox onSelect={onSearchSelect} />

      <AnimatePresence>
        {directions.picking && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute left-1/2 top-[calc(env(safe-area-inset-top)+4.75rem)] z-20 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm text-surface shadow-lg"
          >
            Tap the map to set your starting point
          </motion.div>
        )}
      </AnimatePresence>

      {map && (
        <>
          <MapControls
            layers={layers}
            onToggleLayer={toggleLayer}
            onZoomIn={() => zoomBy(1.6)}
            onZoomOut={() => zoomBy(1 / 1.6)}
            onFit={fit}
          />
          {!inDirections && (
            <PlaceSheet
              selection={selection}
              map={map}
              onSelectDestination={onSelectDestination}
              onDirections={beginDirections}
              onClose={() => setSelection(null)}
            />
          )}
          <DirectionsPanel
            open={inDirections}
            destinationName={directions.destination?.name ?? ""}
            start={directions.start}
            route={directions.route}
            loading={directions.loading}
            error={directions.error}
            issue={issue}
            accuracy={geo.fix ? geo.fix.accuracy : null}
            canUseGps={georef.calibrated}
            picking={directions.picking}
            activeStep={directions.activeStep}
            places={places}
            onUseGps={useMyLocation}
            onPickOnMap={pickOnMap}
            onPickPlace={pickPlace}
            onStep={focusStep}
            onRecalc={recalc}
            onClose={closeDirections}
          />
        </>
      )}

      {!selection && !inDirections && (
        <Link
          href="/login"
          className="absolute bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] left-3 z-10 rounded-full border border-line bg-surface/90 px-3 py-1.5 text-xs text-muted backdrop-blur transition-colors hover:text-ink md:left-4"
        >
          Admin
        </Link>
      )}
    </div>
  );
}