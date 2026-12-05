"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapCanvas } from "@/components/map/map-canvas";
import { MapControls } from "@/components/map/controls";
import { Pin } from "@/components/map/pin";
import { PlaceSheet, type Selection } from "@/components/map/place-sheet";
import { SearchBox } from "@/components/map/search-box";
import { Spinner } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { DEFAULT_LAYERS, type LayerKey, type LayerState } from "@/lib/map/layers";
import { prepareMap, type Target } from "@/lib/map/prepare";
import { COLORS } from "@/lib/map/style";
import type { SearchResult, Snapshot } from "@/lib/map/types";
import { useViewport, type Insets } from "@/lib/map/viewport";
import "./map.css";

function insetsForScreen(): Insets {
  if (window.innerWidth >= 768) return { top: 96, right: 80, bottom: 48, left: 420 };
  return { top: 96, right: 24, bottom: Math.round(window.innerHeight * 0.48), left: 24 };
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
  const tapRef = useRef<(element: Element | null) => void>(() => undefined);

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

  const { handlers, zoomBy, fit, focus } = useViewport({
    containerRef,
    svgRef,
    worldRef,
    width: map?.width ?? 1000,
    height: map?.height ?? 1000,
    ready: map !== null,
    onTap: (element) => tapRef.current(element),
  });

  const select = useCallback(
    (next: Selection) => {
      const target = map?.targets.get(next.key);
      if (!target) return;
      setSelection(next);
      focus(target.bounds, insetsForScreen());
    },
    [map, focus],
  );

  useEffect(() => {
    tapRef.current = (element) => {
      const key = element?.closest("[data-target]")?.getAttribute("data-target");
      if (key && map?.targets.has(key)) select({ key });
      else setSelection(null);
    };
  });

  const onSearchSelect = useCallback(
    (result: SearchResult) => {
      const next = selectionFor(result);
      if (next) select(next);
    },
    [select],
  );

  const onSelectDestination = useCallback(
    (destinationId: number) => {
      setSelection((current) => (current ? { ...current, destinationId } : current));
    },
    [],
  );

  const toggleLayer = useCallback((key: LayerKey) => {
    setLayers((current) => ({ ...current, [key]: !current[key] }));
  }, []);

  const target = selection && map ? (map.targets.get(selection.key) ?? null) : null;

  return (
    <div className="relative h-dvh w-full overflow-hidden" style={{ background: COLORS.surface }}>
      <div
        ref={containerRef}
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        {...handlers}
      >
        {map && (
          <MapCanvas map={map} layers={layers} svgRef={svgRef} worldRef={worldRef}>
            <SelectionOverlay target={target} />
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

      {map && (
        <>
          <MapControls
            layers={layers}
            onToggleLayer={toggleLayer}
            onZoomIn={() => zoomBy(1.6)}
            onZoomOut={() => zoomBy(1 / 1.6)}
            onFit={fit}
          />
          <PlaceSheet
            selection={selection}
            map={map}
            onSelectDestination={onSelectDestination}
            onClose={() => setSelection(null)}
          />
        </>
      )}

      {!selection && (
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