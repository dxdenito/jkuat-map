"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleAlert, Magnet, Redo2, RotateCcw, Send, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DrawLayer, type DrawPointState } from "@/components/editor/draw-layer";
import { EdgeOverlay } from "@/components/editor/edge-overlay";
import { EdgePanel } from "@/components/editor/edge-panel";
import { EditOverlay } from "@/components/editor/edit-overlay";
import { FeaturePanel } from "@/components/editor/feature-panel";
import { GatePanel } from "@/components/editor/gate-panel";
import { Palette } from "@/components/editor/palette";
import { PointOverlay } from "@/components/editor/point-overlay";
import { PropertiesPanel } from "@/components/editor/properties-panel";
import { ReferenceControls } from "@/components/editor/reference-controls";
import { MapControls } from "@/components/map/controls";
import { MapCanvas } from "@/components/map/map-canvas";
import { Spinner, cx } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import {
  closeRing,
  deriveFrame,
  fitInside,
  isInside,
  openRing,
  reframe,
  round2,
  snapValue,
  type Frame,
} from "@/lib/editor/geometry";
import { pickAreaFeature, pickBoundaryEdge, pickPointFeature } from "@/lib/editor/hit-test";
import { ringFromUnit, type Preset } from "@/lib/editor/presets";
import { pickEdge, snapTo, type Snap } from "@/lib/editor/snapping";
import type {
  AdminBuilding,
  AdminCampus,
  AdminEdge,
  AdminFeature,
  DrawResult,
  EntranceResult,
  NetworkPayload,
  PublishResult,
  Tool,
} from "@/lib/editor/types";
import { parseGeoref } from "@/lib/map/geo";
import { DEFAULT_LAYERS, type LayerKey, type LayerState } from "@/lib/map/layers";
import { prepareMap } from "@/lib/map/prepare";
import { COLORS, RECREATION } from "@/lib/map/style";
import type { Pt, Snapshot, SnapshotBuilding, SnapshotEdge, SnapshotFeature } from "@/lib/map/types";
import { useViewport } from "@/lib/map/viewport";
import "@/components/map/map.css";
import { AreaDrawBar } from "@/components/editor/area-draw-bar";
import { AreaDrawLayer } from "@/components/editor/area-draw-layer";
import { useAreaDraw } from "@/lib/editor/use-area-draw";

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string };

type Toast = { tone: "error" | "info"; text: string; lines?: string[] } | null;

type Hover = { point: Pt; snap: Snap } | null;

type Selection = { kind: "building" | "feature" | "edge" | "gate"; id: number } | null;

const AREA_LOOK: Record<string, { fill: string; stroke: string }> = {
  boundary: { fill: "rgba(31, 157, 106, 0.08)", stroke: COLORS.accent },
  garden: { fill: COLORS.garden, stroke: COLORS.gardenEdge },
  water: { fill: COLORS.water, stroke: COLORS.waterEdge },
  parking: { fill: COLORS.parking, stroke: COLORS.parkingEdge },
  sports: RECREATION.sports,
  playground: RECREATION.playground,
  swimming_pool: RECREATION.swimming_pool,
};

const AREA_DEFAULTS: Record<string, { name: string; searchable: boolean }> = {
  sports: { name: "Sports field", searchable: true },
  parking: { name: "Parking", searchable: true },
  playground: { name: "Playground", searchable: true },
  swimming_pool: { name: "Swimming pool", searchable: true },
};

function polygonOf(feature: SnapshotFeature | undefined): Pt[] | null {
  return feature && feature.geometry.type === "Polygon" ? feature.geometry.coordinates[0] : null;
}

function mergeBuilding(previous: SnapshotBuilding, out: AdminBuilding): SnapshotBuilding {
  return {
    ...previous,
    code: out.code,
    name: out.name,
    category_id: out.category_id,
    description: out.description,
    aliases: out.aliases,
    footprint: out.footprint,
    label_point: out.label_point,
    entrance_node_id: out.entrance_node_id,
    style: out.style,
  };
}

function newBuilding(out: AdminBuilding): SnapshotBuilding {
  return {
    id: out.id,
    code: out.code,
    name: out.name,
    category_id: out.category_id,
    description: out.description,
    aliases: out.aliases,
    footprint: out.footprint,
    label_point: out.label_point,
    entrance_node_id: out.entrance_node_id,
    style: out.style,
    destinations: [],
  };
}

function toSnapshotEdge(out: AdminEdge): SnapshotEdge {
  return {
    id: out.id,
    a: out.from_node_id,
    b: out.to_node_id,
    kind: out.kind,
    name: out.name,
    path: out.path,
    length: out.length,
    walkable: out.pedestrian_ok && !out.restricted,
    pedestrian_ok: out.pedestrian_ok,
    restricted: out.restricted,
    one_way: out.one_way,
  };
}

function toSnapshotFeature(out: AdminFeature): SnapshotFeature {
  return {
    id: out.id,
    layer: out.layer,
    name: out.name,
    description: out.description,
    aliases: out.aliases,
    category_id: out.category_id,
    geometry: out.geometry,
    access_node_id: out.access_node_id,
    style: out.style,
    properties: out.properties,
    searchable: out.is_searchable,
  };
}

function nextCode(buildings: SnapshotBuilding[], attempt: number): string {
  let highest = 0;
  for (const building of buildings) {
    const match = /^B(\d+)$/i.exec(building.code);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return `B${highest + 1 + attempt}`;
}

export function MapEditor() {
  const [snapshot, setSnapshotState] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayerState>(DEFAULT_LAYERS);
  const [tool, setTool] = useState<Tool>("select");
  const [selection, setSelection] = useState<Selection>(null);
  const [draft, setDraft] = useState<Pt[] | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [mode, setMode] = useState<"transform" | "reshape">("transform");
  const [armed, setArmed] = useState<Preset | null>(null);
  const [placingEntrance, setPlacingEntrance] = useState(false);
  const [drawing, setDrawing] = useState<DrawPointState[]>([]);
  const [hover, setHover] = useState<Hover>(null);
  const [revision, setRevision] = useState(0);
  const [snap, setSnap] = useState(true);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [toast, setToast] = useState<Toast>(null);
  const [publishing, setPublishing] = useState<"idle" | "confirm" | "busy">("idle");
  const [campus, setCampus] = useState<AdminCampus | null>(null);
  const [refVisible, setRefVisible] = useState(true);
  const [refOpacity, setRefOpacity] = useState(0.5);
  const [refBusy, setRefBusy] = useState(false);
  const [refMessage, setRefMessage] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const worldRef = useRef<SVGGElement>(null);
  const tapRef = useRef<(element: Element | null, client: { x: number; y: number }) => void>(
    () => undefined,
  );
  const snapshotRef = useRef<Snapshot | null>(null);
  const selectionRef = useRef<Selection>(null);
  const snapRef = useRef(true);
  const toolRef = useRef<Tool>("select");
  const drawingRef = useRef<DrawPointState[]>([]);
  const hoverFrame = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const [reverting, setReverting] = useState(false);

  const setSnapshot = useCallback(
    (value: Snapshot | null | ((previous: Snapshot | null) => Snapshot | null)) => {
      const next = typeof value === "function" ? value(snapshotRef.current) : value;
      snapshotRef.current = next;
      setSnapshotState(next);
    },
    [],
  );

  useEffect(() => {
    selectionRef.current = selection;
    snapRef.current = snap;
    toolRef.current = tool;
    drawingRef.current = drawing;
  });

  const campusId = snapshot?.campus.id ?? null;

  useEffect(() => {
    let active = true;
    api<Snapshot>("/map/working")
      .then((data) => {
        if (active) setSnapshot(data);
      })
      .catch((error) => {
        if (active) {
          setLoadError(error instanceof ApiError ? error.message : "The map could not be loaded.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (campusId === null) return;
    let active = true;
    api<AdminCampus[]>("/campuses")
      .then((list) => {
        if (active) setCampus(list.find((item) => item.id === campusId) ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [campusId]);

  useEffect(() => {
    if (publishing !== "confirm") return;
    const timer = window.setTimeout(() => setPublishing("idle"), 4000);
    return () => window.clearTimeout(timer);
  }, [publishing]);

  const prepared = useMemo(() => (snapshot ? prepareMap(snapshot) : null), [snapshot]);
  const georef = useMemo(() => parseGeoref(snapshot?.campus.georef), [snapshot]);
  const styles = useMemo(
    () => new Map((prepared?.buildings ?? []).map((building) => [building.id, building])),
    [prepared],
  );

  const { handlers, zoomBy, fit, toWorld } = useViewport({
    containerRef,
    svgRef,
    worldRef,
    width: prepared?.width ?? 1000,
    height: prepared?.height ?? 1000,
    ready: prepared !== null,
    onTap: (element, client) => tapRef.current(element, client),
  });

  const currentScale = useCallback(() => {
    const raw = svgRef.current?.style.getPropertyValue("--k") ?? "1";
    const value = Number.parseFloat(raw);
    return Number.isFinite(value) && value > 0 ? value : 1;
  }, []);

  const enqueue = useCallback((task: () => Promise<void>) => {
    queue.current = queue.current.then(task).catch(() => undefined);
  }, []);

  const failure = useCallback((error: unknown, fallback: string) => {
    const message = error instanceof ApiError ? error.message : fallback;
    setStatus({ kind: "error", message });
    setToast({ tone: "error", text: message });
  }, []);

  const mutate = useCallback(
    (
      task: () => Promise<void>,
      fallback: string,
      handlersAfter?: { onError?: () => void; onDone?: () => void },
    ) => {
      enqueue(async () => {
        const before = snapshotRef.current;
        setStatus({ kind: "saving" });
        try {
          await task();
          const after = snapshotRef.current;
          if (before && after && before !== after) {
            past.current.push(before);
            if (past.current.length > 50) past.current.shift();
            future.current = [];
            setHistory({ undo: past.current.length, redo: 0 });
          }
          setStatus({ kind: "saved" });
        } catch (error) {
          failure(error, fallback);
          handlersAfter?.onError?.();
        } finally {
          handlersAfter?.onDone?.();
        }
      });
    },
    [enqueue, failure],
  );

  const applyNetwork = useCallback((payload: NetworkPayload) => {
    setSnapshot((previous) =>
      previous ? { ...previous, nodes: payload.nodes, edges: payload.edges } : previous,
    );
    setRevision((value) => value + 1);
  }, []);

  const refreshFrame = useCallback(() => {
    const current = selectionRef.current;
    const data = snapshotRef.current;
    if (!current || !data) {
      setFrame(null);
      return;
    }
    if (current.kind === "building") {
      const building = data.buildings.find((item) => item.id === current.id);
      setFrame(building ? deriveFrame(openRing(building.footprint.coordinates[0])) : null);
    } else if (current.kind === "feature") {
      const ring = polygonOf(data.features.find((item) => item.id === current.id));
      setFrame(ring ? deriveFrame(openRing(ring)) : null);
    } else {
      setFrame(null);
    }
  }, []);

  const select = useCallback((next: Selection) => {
    selectionRef.current = next;
    setSelection(next);
    setDraft(null);
    setMode("transform");
    setPlacingEntrance(false);
    const data = snapshotRef.current;
    if (next?.kind === "building") {
      const building = data?.buildings.find((item) => item.id === next.id);
      setFrame(building ? deriveFrame(openRing(building.footprint.coordinates[0])) : null);
    } else if (next?.kind === "feature") {
      const ring = polygonOf(data?.features.find((item) => item.id === next.id));
      setFrame(ring ? deriveFrame(openRing(ring)) : null);
    } else {
      setFrame(null);
    }
  }, []);

  const changeTool = useCallback(
    (next: Tool) => {
      setTool(next);
      setArmed(null);
      setDrawing([]);
      setHover(null);
      select(null);
    },
    [select],
  );

  const patchBuilding = useCallback(
    (id: number, fields: Record<string, unknown>, after?: (out: AdminBuilding) => void) => {
      mutate(
        async () => {
          const out = await api<AdminBuilding>(`/buildings/${id}`, { method: "PATCH", json: fields });
          setSnapshot((previous) =>
            previous
              ? {
                  ...previous,
                  buildings: previous.buildings.map((item) =>
                    item.id === id ? mergeBuilding(item, out) : item,
                  ),
                }
              : previous,
          );
          after?.(out);
        },
        "The change could not be saved",
        { onError: refreshFrame, onDone: () => setDraft(null) },
      );
    },
    [mutate, refreshFrame],
  );

  const patchFeature = useCallback(
    (id: number, fields: Record<string, unknown>, after?: (out: AdminFeature) => void) => {
      mutate(
        async () => {
          const out = await api<AdminFeature>(`/features/${id}`, { method: "PATCH", json: fields });
          const updated = toSnapshotFeature(out);
          setSnapshot((previous) =>
            previous
              ? {
                  ...previous,
                  features: previous.features.map((item) => (item.id === id ? updated : item)),
                }
              : previous,
          );
          after?.(out);
        },
        "The change could not be saved",
        { onError: refreshFrame, onDone: () => setDraft(null) },
      );
    },
    [mutate, refreshFrame],
  );

  const commitRing = useCallback(
    (ring: Pt[], nextFrame: Frame | null) => {
      const current = selectionRef.current;
      const data = snapshotRef.current;
      if (!current || !data || (current.kind !== "building" && current.kind !== "feature")) return;
      if (!isInside(ring, data.campus.width, data.campus.height)) {
        setDraft(null);
        refreshFrame();
        setToast({ tone: "error", text: "Items must stay inside the map area." });
        return;
      }
      const rounded = ring.map(([x, y]) => [round2(x), round2(y)]);
      const polygon = { type: "Polygon", coordinates: [rounded] };
      if (current.kind === "building") {
        patchBuilding(current.id, { footprint: polygon }, (out) => {
          setFrame(nextFrame ?? deriveFrame(openRing(out.footprint.coordinates[0])));
        });
      } else {
        patchFeature(current.id, { geometry: polygon }, (out) => {
          const fresh = out.geometry.type === "Polygon" ? out.geometry.coordinates[0] : null;
          setFrame(nextFrame ?? (fresh ? deriveFrame(openRing(fresh)) : null));
        });
      }
    },
    [patchBuilding, patchFeature, refreshFrame],
  );

  const placeBuilding = useCallback(
    (preset: Extract<Preset, { kind: "building" }>, point: Pt) => {
      const data = snapshotRef.current;
      if (!data) return;
      const scale = parseGeoref(data.campus.georef).metersPerUnit;
      const center: Pt = [snapValue(point[0], snapRef.current), snapValue(point[1], snapRef.current)];
      const ring = fitInside(
        ringFromUnit(preset.unit, preset.meters, center, scale),
        data.campus.width,
        data.campus.height,
      );
      const categoryId =
        data.categories.find((item) => item.scope === "building" && item.slug === "other")?.id ??
        null;

      mutate(async () => {
        let out: AdminBuilding | null = null;
        for (let attempt = 0; attempt < 3 && out === null; attempt++) {
          try {
            out = await api<AdminBuilding>("/buildings", {
              method: "POST",
              json: {
                code: nextCode(snapshotRef.current?.buildings ?? [], attempt),
                name: "New building",
                category_id: categoryId,
                footprint: {
                  type: "Polygon",
                  coordinates: [ring.map(([x, y]) => [round2(x), round2(y)])],
                },
              },
            });
          } catch (error) {
            if (!(error instanceof ApiError && error.status === 409)) throw error;
          }
        }
        if (out === null) throw new ApiError(409, "A free building code could not be found");
        const added = newBuilding(out);
        setSnapshot((previous) =>
          previous ? { ...previous, buildings: [...previous.buildings, added] } : previous,
        );
        selectionRef.current = { kind: "building", id: out.id };
        setSelection({ kind: "building", id: out.id });
        setFrame(deriveFrame(openRing(out.footprint.coordinates[0])));
        setMode("transform");
      }, "The building could not be added");
    },
    [mutate],
  );

  const createFeature = useCallback(
    (body: Record<string, unknown>, keepArmed: boolean) => {
      mutate(async () => {
        const out = await api<AdminFeature>("/features", { method: "POST", json: body });
        const added = toSnapshotFeature(out);
        setSnapshot((previous) =>
          previous ? { ...previous, features: [...previous.features, added] } : previous,
        );
        if (!keepArmed) {
          const next: Selection = { kind: "feature", id: out.id };
          selectionRef.current = next;
          setSelection(next);
          const ring = out.geometry.type === "Polygon" ? out.geometry.coordinates[0] : null;
          setFrame(ring ? deriveFrame(openRing(ring)) : null);
          setMode("transform");
        }
      }, "The item could not be added");
    },
    [mutate],
  );

  const placeArea = useCallback(
    (preset: Extract<Preset, { kind: "area" }>, point: Pt) => {
      const data = snapshotRef.current;
      if (!data) return;
      const scale = parseGeoref(data.campus.georef).metersPerUnit;
      const center: Pt = [snapValue(point[0], snapRef.current), snapValue(point[1], snapRef.current)];
      const ring = fitInside(
        ringFromUnit(preset.unit, preset.meters, center, scale),
        data.campus.width,
        data.campus.height,
      );
      createFeature(
        {
          layer: preset.layer,
          name: preset.name,
          is_searchable: preset.searchable,
          geometry: {
            type: "Polygon",
            coordinates: [ring.map(([x, y]) => [round2(x), round2(y)])],
          },
        },
        false,
      );
    },
    [createFeature],
  );

  const placePoint = useCallback(
    (preset: Extract<Preset, { kind: "point" }>, point: Pt) => {
      const data = snapshotRef.current;
      if (!data) return;
      const x = Math.min(Math.max(snapValue(point[0], snapRef.current), 0), data.campus.width);
      const y = Math.min(Math.max(snapValue(point[1], snapRef.current), 0), data.campus.height);
      const tree = preset.layer === "tree";
      createFeature(
        {
          layer: preset.layer,
          name: preset.name,
          is_searchable: preset.searchable,
          style: tree ? { radius: [8, 10, 12][Math.floor(Math.random() * 3)] } : {},
          geometry: { type: "Point", coordinates: [round2(x), round2(y)] },
        },
        tree,
      );
    },
    [createFeature],
  );

  const placeGate = useCallback(
    (point: Pt) => {
      mutate(async () => {
        const result = await api<NetworkPayload & { node_id: number }>("/network/gate", {
          method: "POST",
          json: { x: round2(point[0]), y: round2(point[1]) },
        });
        applyNetwork(result);
        const next: Selection = { kind: "gate", id: result.node_id };
        selectionRef.current = next;
        setSelection(next);
        setFrame(null);
      }, "The gate could not be placed");
    },
    [mutate, applyNetwork],
  );

  const place = useCallback(
    (preset: Preset, point: Pt) => {
      if (preset.kind === "building") placeBuilding(preset, point);
      else if (preset.kind === "area") placeArea(preset, point);
      else if (preset.kind === "point") placePoint(preset, point);
      else placeGate(point);
    },
    [placeBuilding, placeArea, placePoint, placeGate],
  );

  const removeSelected = useCallback(() => {
    const current = selectionRef.current;
    if (!current) return;
    if (current.kind === "building") {
      mutate(async () => {
        await api(`/buildings/${current.id}`, { method: "DELETE" });
        setSnapshot((previous) =>
          previous
            ? { ...previous, buildings: previous.buildings.filter((item) => item.id !== current.id) }
            : previous,
        );
        select(null);
      }, "The building could not be deleted");
    } else if (current.kind === "feature") {
      mutate(async () => {
        await api(`/features/${current.id}`, { method: "DELETE" });
        setSnapshot((previous) =>
          previous
            ? { ...previous, features: previous.features.filter((item) => item.id !== current.id) }
            : previous,
        );
        select(null);
      }, "The item could not be deleted");
    }
  }, [mutate, select]);

  const placeEntrance = useCallback(
    (world: Pt) => {
      const current = selectionRef.current;
      if (!current || current.kind !== "building") return;
      setPlacingEntrance(false);
      mutate(async () => {
        const result = await api<EntranceResult>(`/buildings/${current.id}/entrance`, {
          method: "POST",
          json: { x: round2(world[0]), y: round2(world[1]) },
        });
        setSnapshot((previous) =>
          previous
            ? {
                ...previous,
                nodes: result.nodes,
                edges: result.edges,
                buildings: previous.buildings.map((item) =>
                  item.id === current.id
                    ? { ...item, entrance_node_id: result.entrance_node_id }
                    : item,
                ),
              }
            : previous,
        );
        setRevision((value) => value + 1);
      }, "The entrance could not be placed");
    },
    [mutate],
  );

  const removeEntrance = useCallback(() => {
    const current = selectionRef.current;
    if (!current || current.kind !== "building") return;
    mutate(async () => {
      const result = await api<EntranceResult>(`/buildings/${current.id}/entrance`, {
        method: "DELETE",
      });
      setSnapshot((previous) =>
        previous
          ? {
              ...previous,
              nodes: result.nodes,
              edges: result.edges,
              buildings: previous.buildings.map((item) =>
                item.id === current.id ? { ...item, entrance_node_id: null } : item,
              ),
            }
          : previous,
      );
      setRevision((value) => value + 1);
    }, "The entrance could not be removed");
  }, [mutate]);

  const patchEdge = useCallback(
    (id: number, fields: Record<string, unknown>) => {
      mutate(
        async () => {
          const out = await api<AdminEdge>(`/edges/${id}`, { method: "PATCH", json: fields });
          setSnapshot((previous) =>
            previous
              ? {
                  ...previous,
                  edges: previous.edges.map((item) => (item.id === id ? toSnapshotEdge(out) : item)),
                }
              : previous,
          );
        },
        "The change could not be saved",
        { onDone: () => setRevision((value) => value + 1) },
      );
    },
    [mutate],
  );

  const runNetwork = useCallback(
    (task: () => Promise<NetworkPayload>, fallback: string) => {
      mutate(
        async () => {
          applyNetwork(await task());
        },
        fallback,
        {
          onError: () => setRevision((value) => value + 1),
          onDone: () => setHover(null),
        },
      );
    },
    [mutate, applyNetwork],
  );

  const commitEdgePath = useCallback(
    (id: number, points: Pt[]) => {
      patchEdge(id, {
        path: { type: "LineString", coordinates: points.map(([x, y]) => [round2(x), round2(y)]) },
      });
    },
    [patchEdge],
  );

  const moveNode = useCallback(
    (nodeId: number, point: Pt) => {
      runNetwork(async () => {
        await api(`/nodes/${nodeId}`, {
          method: "PATCH",
          json: { point: { type: "Point", coordinates: [round2(point[0]), round2(point[1])] } },
        });
        return api<NetworkPayload>("/network");
      }, "The junction could not be moved");
    },
    [runNetwork],
  );

  const connectNode = useCallback(
    (nodeId: number, point: Pt) => {
      runNetwork(
        () =>
          api<NetworkPayload>("/network/connect", {
            method: "POST",
            json: { node_id: nodeId, x: round2(point[0]), y: round2(point[1]) },
          }),
        "The junction could not be connected",
      );
    },
    [runNetwork],
  );

  const patchNode = useCallback(
    (nodeId: number, fields: Record<string, unknown>) => {
      runNetwork(async () => {
        await api(`/nodes/${nodeId}`, { method: "PATCH", json: fields });
        return api<NetworkPayload>("/network");
      }, "The gate could not be updated");
    },
    [runNetwork],
  );

  const deleteEdge = useCallback(
    (id: number) => {
      select(null);
      runNetwork(async () => {
        await api(`/edges/${id}`, { method: "DELETE" });
        return api<NetworkPayload>("/network/prune", { method: "POST" });
      }, "The segment could not be deleted");
    },
    [runNetwork, select],
  );

  const reverseEdge = useCallback(
    (id: number) => {
      runNetwork(
        () => api<NetworkPayload>(`/network/edges/${id}/reverse`, { method: "POST" }),
        "The direction could not be reversed",
      );
    },
    [runNetwork],
  );

  const finishDrawing = useCallback(() => {
    const points = drawingRef.current;
    const kind = toolRef.current === "path" ? "pathway" : "road";
    if (points.length < 2) {
      setDrawing([]);
      setHover(null);
      return;
    }
    mutate(async () => {
      const result = await api<DrawResult>("/network/draw", {
        method: "POST",
        json: {
          kind,
          points: points.map((point) => ({
            x: round2(point.x),
            y: round2(point.y),
            snap: point.snap,
          })),
        },
      });
      applyNetwork(result);
      setDrawing([]);
      setHover(null);
      setTool("select");
      const first = result.created.edges[0];
      const next: Selection = first ? { kind: "edge", id: first } : null;
      selectionRef.current = next;
      setSelection(next);
      setFrame(null);
    }, "The road could not be saved");
  }, [mutate, applyNetwork]);

  const addDrawPoint = useCallback(
    (world: Pt) => {
      const data = snapshotRef.current;
      if (!data) return;
      const scale = currentScale();
      const hit = snapTo(world, data.nodes, data.edges, 14 / scale);
      const point: Pt = hit
        ? hit.point
        : [snapValue(world[0], snapRef.current), snapValue(world[1], snapRef.current)];
      const list = drawingRef.current;
      const lastPoint = list[list.length - 1];
      if (lastPoint && Math.hypot(point[0] - lastPoint.x, point[1] - lastPoint.y) < 10 / scale) {
        if (list.length >= 2) finishDrawing();
        return;
      }
      setDrawing([
        ...list,
        {
          x: point[0],
          y: point[1],
          snap: hit ? (hit.type === "node" ? { type: "node", id: hit.id } : { type: "edge" }) : null,
        },
      ]);
    },
    [currentScale, finishDrawing],
  );

  const findSnap = useCallback(
    (point: Pt, ignoreNodeId: number): Snap => {
      const data = snapshotRef.current;
      if (!data) return null;
      return snapTo(point, data.nodes, data.edges, 14 / currentScale(), ignoreNodeId);
    },
    [currentScale],
  );

  const createArea = useCallback(
    (points: Pt[], layer: string) => {
      const ring = [...points, points[0]].map(([x, y]) => [round2(x), round2(y)]);
      const preset = AREA_DEFAULTS[layer];
      createFeature(
        {
          layer,
          name: preset?.name ?? "",
          is_searchable: preset?.searchable ?? false,
          geometry: { type: "Polygon", coordinates: [ring] },
        },
        false,
      );
      setTool("select");
    },
    [createFeature],
  );

  const area = useAreaDraw({
    active: tool === "area",
    snap,
    currentScale,
    toWorld,
    onFinish: createArea,
  });

  const uploadReference = useCallback(
    async (file: File, resizeMap: boolean) => {
      if (campusId === null) return;
      setRefBusy(true);
      setRefMessage(null);
      const form = new FormData();
      form.append("file", file);
      form.append("resize_map", String(resizeMap));
      try {
        const res = await fetch(`/api/v1/campuses/${campusId}/underlay`, {
          method: "POST",
          body: form,
        });
        const body = (await res.json().catch(() => null)) as
          | (AdminCampus & { detail?: unknown })
          | null;
        if (!res.ok) {
          throw new ApiError(
            res.status,
            typeof body?.detail === "string" ? body.detail : "The image could not be uploaded",
          );
        }
        setCampus(body as AdminCampus);
        if (resizeMap) setSnapshot(await api<Snapshot>("/map/working"));
      } catch (error) {
        setRefMessage(error instanceof ApiError ? error.message : "The image could not be uploaded");
      } finally {
        setRefBusy(false);
      }
    },
    [campusId],
  );

  const removeReference = useCallback(async () => {
    if (campusId === null) return;
    setRefBusy(true);
    try {
      setCampus(await api<AdminCampus>(`/campuses/${campusId}/underlay`, { method: "DELETE" }));
    } catch (error) {
      setRefMessage(error instanceof ApiError ? error.message : "The image could not be removed");
    } finally {
      setRefBusy(false);
    }
  }, [campusId]);

  useEffect(() => {
    tapRef.current = (element, client) => {
      const world = toWorld(client.x, client.y);
      if (armed) {
        place(armed, world);
        if (armed.id !== "tree") setArmed(null);
        return;
      }
      if (placingEntrance) {
        placeEntrance(world);
        return;
      }
      if (tool === "area") {
        area.add(world);
        return;
      }
      if (tool !== "select") {
        addDrawPoint(world);
        return;
      }
      const key = element?.closest("[data-target]")?.getAttribute("data-target");
      if (key?.startsWith("building:")) {
        select({ kind: "building", id: Number(key.slice("building:".length)) });
        return;
      }
      if (key?.startsWith("gate:")) {
        select({ kind: "gate", id: Number(key.slice("gate:".length)) });
        return;
      }
      const data = snapshotRef.current;
      if (!data) return;
      const scale = currentScale();
      const pointHit = pickPointFeature(world, data.features, 12 / scale);
      if (pointHit) {
        select({ kind: "feature", id: pointHit.id });
        return;
      }
      const edgeHit = pickEdge(world, data.edges, 12 / scale);
      if (edgeHit) {
        select({ kind: "edge", id: edgeHit.edge.id });
        return;
      }

      const boundaryHit = pickBoundaryEdge(world, data.features, 12 / scale);
      if (boundaryHit) {
        select({ kind: "feature", id: boundaryHit.id });
        return;
      }

      const areaHit = pickAreaFeature(world, data.features);
      select(areaHit ? { kind: "feature", id: areaHit.id } : null);
    };
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setArmed(null);
      setDrawing([]);
      setHover(null);
      setPlacingEntrance(false);
      select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select]);

  const onDrop = useCallback(
    (preset: Preset, clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const inside =
        clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
      if (inside) {
        setTool("select");
        place(preset, toWorld(clientX, clientY));
      }
    },
    [place, toWorld],
  );

  const onArm = useCallback((preset: Preset | null) => {
    setTool("select");
    setDrawing([]);
    setPlacingEntrance(false);
    setArmed(preset);
  }, []);

  const publish = useCallback(async () => {
    if (publishing === "idle") {
      setPublishing("confirm");
      return;
    }
    setPublishing("busy");
    try {
      const result = await api<PublishResult>("/map/publish", { method: "POST", json: { note: "" } });
      setToast({
        tone: "info",
        text: `Published version ${result.version}. The public map now shows these changes.`,
        lines: result.warnings,
      });
    } catch (error) {
      failure(error, "Publishing failed");
    } finally {
      setPublishing("idle");
    }
  }, [publishing, failure]);

   const restoreTo = useCallback(
    (target: Snapshot) =>
      api<Snapshot>("/map/restore", {
        method: "POST",
        json: {
          buildings: target.buildings.map((building) => ({ ...building, destinations: undefined })),
          features: target.features,
          nodes: target.nodes,
          edges: target.edges,
        },
      }),
    [],
  );

  const stepHistory = useCallback(
    (direction: "undo" | "redo") => {
      enqueue(async () => {
        const source = direction === "undo" ? past.current : future.current;
        const other = direction === "undo" ? future.current : past.current;
        const target = source.pop();
        const current = snapshotRef.current;
        if (!target || !current) {
          setHistory({ undo: past.current.length, redo: future.current.length });
          return;
        }
        setStatus({ kind: "saving" });
        try {
          const fresh = await restoreTo(target);
          other.push(current);
          setSnapshot(() => fresh);
          select(null);
          setRevision((value) => value + 1);
          setStatus({ kind: "saved" });
        } catch (error) {
          past.current = [];
          future.current = [];
          failure(error, "That change could not be undone, so the history was cleared");
        } finally {
          setHistory({ undo: past.current.length, redo: future.current.length });
        }
      });
    },
    [enqueue, restoreTo, failure, select, setSnapshot],
  );

  const revertToPublished = useCallback(() => {
    enqueue(async () => {
      setStatus({ kind: "saving" });
      try {
        const fresh = await api<Snapshot>("/map/revert", { method: "POST", json: {} });
        setSnapshot(() => fresh);
        past.current = [];
        future.current = [];
        setHistory({ undo: 0, redo: 0 });
        select(null);
        setRevision((value) => value + 1);
        setStatus({ kind: "saved" });
        setToast({
          tone: "info",
          text: "Unpublished changes were discarded. The editor now matches the public map.",
        });
      } catch (error) {
        failure(error, "The map could not be reverted");
      }
    });
  }, [enqueue, failure, select, setSnapshot]);

  const requestRevert = useCallback(() => {
    if (!reverting) {
      setReverting(true);
      return;
    }
    setReverting(false);
    revertToPublished();
  }, [reverting, revertToPublished]);

  useEffect(() => {
    if (!reverting) return;
    const timer = window.setTimeout(() => setReverting(false), 4000);
    return () => window.clearTimeout(timer);
  }, [reverting]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        stepHistory(event.shiftKey ? "redo" : "undo");
      } else if (key === "y") {
        event.preventDefault();
        stepHistory("redo");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepHistory]); 

  const toggleLayer = useCallback((key: LayerKey) => {
    setLayers((current) => ({ ...current, [key]: !current[key] }));
  }, []);

  if (loadError) {
    return <p className="p-6 text-sm text-danger">{loadError}</p>;
  }

  if (!snapshot || !prepared) {
    return (
      <div className="grid h-full place-items-center text-muted">
        <Spinner className="size-6" />
      </div>
    );
  }

  const building =
    selection?.kind === "building"
      ? snapshot.buildings.find((item) => item.id === selection.id)
      : undefined;
  const feature =
    selection?.kind === "feature"
      ? snapshot.features.find((item) => item.id === selection.id)
      : undefined;
  const edge =
    selection?.kind === "edge" ? snapshot.edges.find((item) => item.id === selection.id) : undefined;
  const gate =
    selection?.kind === "gate" ? snapshot.nodes.find((item) => item.id === selection.id) : undefined;

  const areaRing = polygonOf(feature);
  const pointCoords = feature && feature.geometry.type === "Point" ? feature.geometry.coordinates : null;
  const ring = draft ?? building?.footprint.coordinates[0] ?? areaRing ?? undefined;
  const look = building
    ? styles.get(building.id)
    : feature
      ? (AREA_LOOK[feature.layer] ?? { fill: COLORS.garden, stroke: COLORS.gardenEdge })
      : undefined;
  const polygonEditing = Boolean(ring && frame && (building || areaRing));
  const drawingTool = tool !== "select";
  const entranceNode = building
    ? snapshot.nodes.find((node) => node.id === building.entrance_node_id)
    : undefined;
  const anyPanel = polygonEditing || Boolean(edge) || Boolean(gate) || Boolean(pointCoords);
  const underlayUrl =
    campus?.underlay_path && campusId !== null
      ? `/api/v1/campuses/${campusId}/underlay?v=${encodeURIComponent(campus.updated_at)}`
      : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#eaf6ee]">
      <div
        ref={containerRef}
        className={cx(
          "absolute inset-0 touch-none",
          armed || drawingTool || placingEntrance
            ? "cursor-crosshair"
            : "cursor-grab active:cursor-grabbing",
        )}
        {...handlers}
        onPointerMove={(event) => {
          handlers.onPointerMove(event);
          if (toolRef.current === "area") {
            if (event.pointerType !== "touch") area.hoverAt(event.clientX, event.clientY);
            return;
          }
          if (toolRef.current === "select" || event.pointerType === "touch") return;
          const clientX = event.clientX;
          const clientY = event.clientY;
          cancelAnimationFrame(hoverFrame.current);
          hoverFrame.current = requestAnimationFrame(() => {
            const data = snapshotRef.current;
            if (!data) return;
            const world = toWorld(clientX, clientY);
            const hit = snapTo(world, data.nodes, data.edges, 14 / currentScale());
            setHover({
              point: hit
                ? hit.point
                : [snapValue(world[0], snapRef.current), snapValue(world[1], snapRef.current)],
              snap: hit,
            });
          });
        }}
      >
        <MapCanvas
          map={prepared}
          layers={layers}
          svgRef={svgRef}
          worldRef={worldRef}
          hiddenId={building?.id ?? null}
          hiddenFeatureId={areaRing ? (feature?.id ?? null) : null}
        >
          {underlayUrl && refVisible && (
            <image
              href={underlayUrl}
              x={0}
              y={0}
              width={snapshot.campus.width}
              height={snapshot.campus.height}
              preserveAspectRatio="none"
              opacity={refOpacity}
              pointerEvents="none"
            />
          )}

          {polygonEditing && ring && frame && look && (
            <EditOverlay
              ring={ring}
              frame={frame}
              mode={mode}
              fill={look.fill}
              stroke={look.stroke}
              snap={snap}
              toWorld={toWorld}
              onDraft={(nextRing, nextFrame) => {
                setDraft(nextRing);
                if (nextFrame) setFrame(nextFrame);
              }}
              onCommit={commitRing}
              onCancel={() => {
                setDraft(null);
                refreshFrame();
              }}
            />
          )}

          {building && entranceNode && (
            <g
              transform={`translate(${entranceNode.point.coordinates[0]} ${entranceNode.point.coordinates[1]})`}
              pointerEvents="none"
            >
              <g className="pin-scale">
                <circle r={11} fill="#ffffff" stroke={COLORS.accent} strokeWidth={4} />
                <circle r={4} fill={COLORS.accent} />
              </g>
            </g>
          )}

          {feature && pointCoords && (
            <PointOverlay
              key={`${feature.id}:${revision}:${pointCoords[0]}:${pointCoords[1]}`}
              point={pointCoords}
              snap={snap}
              toWorld={toWorld}
              onCommit={(point) =>
                patchFeature(feature.id, {
                  geometry: {
                    type: "Point",
                    coordinates: [round2(point[0]), round2(point[1])],
                  },
                })
              }
            />
          )}

          {edge && tool === "select" && (
            <EdgeOverlay
              key={`${edge.id}:${revision}`}
              edge={edge}
              snap={snap}
              toWorld={toWorld}
              findSnap={findSnap}
              onHover={(hit) => setHover(hit ? { point: hit.point, snap: hit } : null)}
              onPath={(points) => commitEdgePath(edge.id, points)}
              onMoveNode={moveNode}
              onConnectNode={connectNode}
            />
          )}

          <DrawLayer
            drawing={drawing}
            hover={hover}
            nodes={snapshot.nodes}
            showNodes={drawingTool}
          />
          <AreaDrawLayer points={area.points} hover={area.hover} />
        </MapCanvas>
      </div>

      <div className="pointer-events-none absolute left-3 right-3 top-3 z-30 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex h-11 items-center gap-2 rounded-2xl border border-line bg-surface/95 px-3.5 text-sm shadow-lg backdrop-blur">
          <span className="font-semibold">Map editor</span>
          <span className="flex items-center gap-1.5 text-xs text-muted">
            {status.kind === "saving" && (
              <>
                <Spinner className="size-3.5" /> Saving
              </>
            )}
            {status.kind === "saved" && (
              <>
                <Check className="size-3.5 text-brand" /> Saved
              </>
            )}
            {status.kind === "error" && (
              <>
                <CircleAlert className="size-3.5 text-danger" /> Not saved
              </>
            )}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <ReferenceControls
            hasImage={Boolean(campus?.underlay_path)}
            visible={refVisible}
            opacity={refOpacity}
            busy={refBusy}
            message={refMessage}
            onVisible={setRefVisible}
            onOpacity={setRefOpacity}
            onUpload={uploadReference}
            onRemove={removeReference}
          />
          <button
            type="button"
            onClick={() => setSnap((value) => !value)}
            aria-pressed={snap}
            className={cx(
              "flex h-11 items-center gap-2 rounded-2xl border px-3.5 text-sm shadow-lg backdrop-blur transition-colors",
              snap
                ? "border-brand bg-brand-soft text-brand"
                : "border-line bg-surface/95 text-muted hover:bg-brand-soft",
            )}
          >
            <Magnet className="size-4" />
            <span className="hidden sm:inline">Snap to grid</span>
          </button>
          <button
            type="button"
            onClick={publish}
            disabled={publishing === "busy"}
            className={cx(
              "flex h-11 items-center gap-2 rounded-2xl px-4 text-sm font-medium shadow-lg transition-colors disabled:opacity-60",
              publishing === "confirm"
                ? "bg-ink text-surface"
                : "bg-brand text-on-brand hover:bg-brand-strong",
            )}
          >
            {publishing === "busy" ? <Spinner /> : <Send className="size-4" />}
            {publishing === "confirm" ? "Confirm publish" : "Publish"}
          </button>
        </div>
      </div>

      {tool === "area" && (
        <AreaDrawBar
          count={area.points.length}
          layer={area.layer}
          onLayer={area.setLayer}
          onUndo={area.undo}
          onCancel={area.cancel}
          onFinish={area.finish}
        />
      )}

      <MapControls
        layers={layers}
        onToggleLayer={toggleLayer}
        onZoomIn={() => zoomBy(1.6)}
        onZoomOut={() => zoomBy(1 / 1.6)}
        onFit={fit}
      />

      <div className="absolute right-3 top-[19rem] z-20 flex flex-col gap-2 md:right-4">
        <button
          type="button"
          onClick={() => stepHistory("undo")}
          disabled={history.undo === 0}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          className="flex size-11 items-center justify-center rounded-2xl border border-line bg-surface/95 shadow-md backdrop-blur transition-colors hover:bg-brand-soft disabled:opacity-40"
        >
          <Undo2 className="size-[18px]" />
        </button>
        <button
          type="button"
          onClick={() => stepHistory("redo")}
          disabled={history.redo === 0}
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          className="flex size-11 items-center justify-center rounded-2xl border border-line bg-surface/95 shadow-md backdrop-blur transition-colors hover:bg-brand-soft disabled:opacity-40"
        >
          <Redo2 className="size-[18px]" />
        </button>
        <button
          type="button"
          onClick={requestRevert}
          aria-label="Discard all unpublished changes"
          title={reverting ? "Tap again to discard everything since the last publish" : "Revert to the published map"}
          className={cx(
            "flex size-11 items-center justify-center rounded-2xl border shadow-md backdrop-blur transition-colors",
            reverting
              ? "border-danger bg-danger text-white"
              : "border-line bg-surface/95 hover:bg-brand-soft",
          )}
        >
          <RotateCcw className="size-[18px]" />
        </button>
      </div>

      <Palette
        tool={tool}
        armedId={armed?.id ?? null}
        hiddenOnMobile={anyPanel}
        onTool={changeTool}
        onArm={onArm}
        onDrop={onDrop}
      />

      {building && frame && ring && (
        <PropertiesPanel
          key={building.id}
          building={building}
          ring={ring}
          frame={frame}
          categories={snapshot.categories}
          georef={georef}
          mode={mode}
          onMode={setMode}
          onMeta={(fields) => patchBuilding(building.id, fields)}
          onFrame={(next) => {
            const moved = closeRing(reframe(openRing(ring), frame, next));
            commitRing(moved, next);
          }}
          onVertex={(index, point) => {
            const points = openRing(ring).map((item, i) => (i === index ? point : item));
            commitRing(closeRing(points), null);
          }}
          onRemoveVertex={(index) => {
            const points = openRing(ring).filter((_, i) => i !== index);
            if (points.length >= 3) commitRing(closeRing(points), null);
          }}
          entranceSet={building.entrance_node_id !== null}
          placingEntrance={placingEntrance}
          onPlaceEntrance={() => setPlacingEntrance((value) => !value)}
          onRemoveEntrance={removeEntrance}
          onDelete={removeSelected}
          onClose={() => select(null)}
        />
      )}

      {feature && (
        <FeaturePanel
          key={feature.id}
          feature={feature}
          frame={areaRing ? frame : null}
          metersPerUnit={georef.metersPerUnit}
          mode={mode}
          onMode={setMode}
          onMeta={(fields) => patchFeature(feature.id, fields)}
          onFrame={(next) => {
            if (!ring || !frame) return;
            commitRing(closeRing(reframe(openRing(ring), frame, next)), next);
          }}
          onDelete={removeSelected}
          onClose={() => select(null)}
        />
      )}

      {gate && (
        <GatePanel
          key={gate.id}
          node={gate}
          onRename={(name) => patchNode(gate.id, { name })}
          onRemove={() => {
            patchNode(gate.id, { kind: "junction", name: null });
            select(null);
          }}
          onClose={() => select(null)}
        />
      )}

      {edge && tool === "select" && (
        <EdgePanel
          key={edge.id}
          edge={edge}
          metersPerUnit={georef.metersPerUnit}
          onChange={(fields) => patchEdge(edge.id, fields)}
          onReverse={() => reverseEdge(edge.id)}
          onDelete={() => deleteEdge(edge.id)}
          onClose={() => select(null)}
        />
      )}

      <AnimatePresence>
        {(tool === "road" || tool === "path") && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="absolute bottom-24 left-1/2 z-30 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 rounded-2xl border border-line bg-surface p-3.5 shadow-xl md:bottom-6"
          >
            <p className="text-sm font-medium">
              {tool === "road" ? "Drawing a road" : "Drawing a path"}
              {drawing.length > 0 && (
                <span className="font-normal text-muted">
                  {" "}
                  · {drawing.length} point{drawing.length === 1 ? "" : "s"}
                </span>
              )}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              Tap to add points. Tap a junction or an existing road to connect to it. Double-tap the
              last point, or press Finish.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setDrawing((list) => list.slice(0, -1))}
                disabled={drawing.length === 0}
                className="h-9 flex-1 rounded-xl border border-line text-sm transition-colors hover:bg-brand-soft disabled:opacity-50"
              >
                Undo point
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawing([]);
                  setHover(null);
                }}
                className="h-9 flex-1 rounded-xl border border-line text-sm transition-colors hover:bg-brand-soft"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={finishDrawing}
                disabled={drawing.length < 2}
                className="h-9 flex-1 rounded-xl bg-brand text-sm font-medium text-on-brand transition-colors hover:bg-brand-strong disabled:opacity-50"
              >
                Finish
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {(armed || placingEntrance) && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute left-1/2 top-[4.75rem] z-30 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm text-surface shadow-lg"
          >
            {placingEntrance
              ? "Tap the building edge where people walk in"
              : armed?.id === "tree"
                ? "Tap to plant trees. Press Escape when done"
                : armed?.kind === "gate"
                  ? "Tap on a road or path to place the gate"
                  : `Tap the map to place the ${armed?.label.toLowerCase()}`}
          </motion.div>
        )}
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="absolute bottom-24 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 rounded-2xl border border-line bg-surface p-4 shadow-xl md:bottom-6"
          >
            <div className="flex items-start gap-3">
              <p className={cx("flex-1 text-sm", toast.tone === "error" && "text-danger")}>
                {toast.text}
              </p>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss message"
                className="text-muted transition-colors hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>
            {toast.lines && toast.lines.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
                {toast.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}