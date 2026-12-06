"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleAlert, Magnet, Send, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DrawLayer, type DrawPointState } from "@/components/editor/draw-layer";
import { EdgeOverlay } from "@/components/editor/edge-overlay";
import { EdgePanel } from "@/components/editor/edge-panel";
import { EditOverlay } from "@/components/editor/edit-overlay";
import { Palette } from "@/components/editor/palette";
import { PropertiesPanel } from "@/components/editor/properties-panel";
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
import { pickEdge, snapTo, type Snap } from "@/lib/editor/snapping";
import { buildRing, type Template } from "@/lib/editor/templates";
import type {
  AdminBuilding,
  AdminEdge,
  DrawResult,
  NetworkPayload,
  PublishResult,
  Tool,
} from "@/lib/editor/types";
import { parseGeoref } from "@/lib/map/geo";
import { DEFAULT_LAYERS, type LayerKey, type LayerState } from "@/lib/map/layers";
import { prepareMap } from "@/lib/map/prepare";
import type { Pt, Snapshot, SnapshotBuilding, SnapshotEdge } from "@/lib/map/types";
import { useViewport } from "@/lib/map/viewport";
import "@/components/map/map.css";

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string };

type Toast = { tone: "error" | "info"; text: string; lines?: string[] } | null;

type Hover = { point: Pt; snap: Snap } | null;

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

function nextCode(buildings: SnapshotBuilding[], attempt: number): string {
  let highest = 0;
  for (const building of buildings) {
    const match = /^B(\d+)$/i.exec(building.code);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return `B${highest + 1 + attempt}`;
}

export function MapEditor() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayerState>(DEFAULT_LAYERS);
  const [tool, setTool] = useState<Tool>("select");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Pt[] | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [mode, setMode] = useState<"transform" | "reshape">("transform");
  const [armed, setArmed] = useState<Template | null>(null);
  const [drawing, setDrawing] = useState<DrawPointState[]>([]);
  const [hover, setHover] = useState<Hover>(null);
  const [revision, setRevision] = useState(0);
  const [snap, setSnap] = useState(true);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [toast, setToast] = useState<Toast>(null);
  const [publishing, setPublishing] = useState<"idle" | "confirm" | "busy">("idle");

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const worldRef = useRef<SVGGElement>(null);
  const tapRef = useRef<(element: Element | null, client: { x: number; y: number }) => void>(
    () => undefined,
  );
  const snapshotRef = useRef<Snapshot | null>(null);
  const selectedRef = useRef<number | null>(null);
  const snapRef = useRef(true);
  const toolRef = useRef<Tool>("select");
  const drawingRef = useRef<DrawPointState[]>([]);
  const hoverFrame = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    snapshotRef.current = snapshot;
    selectedRef.current = selectedId;
    snapRef.current = snap;
    toolRef.current = tool;
    drawingRef.current = drawing;
  });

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

  const applyNetwork = useCallback((payload: NetworkPayload) => {
    setSnapshot((previous) =>
      previous ? { ...previous, nodes: payload.nodes, edges: payload.edges } : previous,
    );
    setRevision((value) => value + 1);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedId(null);
    setSelectedEdgeId(null);
    setDraft(null);
    setFrame(null);
  }, []);

  const selectBuilding = useCallback((id: number | null) => {
    setSelectedEdgeId(null);
    setSelectedId(id);
    setDraft(null);
    setMode("transform");
    const building =
      id === null ? undefined : snapshotRef.current?.buildings.find((item) => item.id === id);
    setFrame(building ? deriveFrame(openRing(building.footprint.coordinates[0])) : null);
  }, []);

  const selectEdge = useCallback((id: number) => {
    setSelectedId(null);
    setDraft(null);
    setFrame(null);
    setSelectedEdgeId(id);
  }, []);

  const changeTool = useCallback(
    (next: Tool) => {
      setTool(next);
      setArmed(null);
      setDrawing([]);
      setHover(null);
      clearSelection();
    },
    [clearSelection],
  );

  const resetFrame = useCallback((id: number) => {
    const building = snapshotRef.current?.buildings.find((item) => item.id === id);
    if (building) setFrame(deriveFrame(openRing(building.footprint.coordinates[0])));
  }, []);

  const patchBuilding = useCallback(
    (id: number, fields: Record<string, unknown>, after?: (out: AdminBuilding) => void) => {
      enqueue(async () => {
        setStatus({ kind: "saving" });
        try {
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
          setStatus({ kind: "saved" });
        } catch (error) {
          failure(error, "The change could not be saved");
          resetFrame(id);
        } finally {
          setDraft(null);
        }
      });
    },
    [enqueue, failure, resetFrame],
  );

  const commitRing = useCallback(
    (ring: Pt[], nextFrame: Frame | null) => {
      const id = selectedRef.current;
      const current = snapshotRef.current;
      if (id === null || !current) return;
      if (!isInside(ring, current.campus.width, current.campus.height)) {
        setDraft(null);
        resetFrame(id);
        setToast({ tone: "error", text: "Buildings must stay inside the map area." });
        return;
      }
      const rounded = ring.map(([x, y]) => [round2(x), round2(y)]);
      patchBuilding(id, { footprint: { type: "Polygon", coordinates: [rounded] } }, (out) => {
        setFrame(nextFrame ?? deriveFrame(openRing(out.footprint.coordinates[0])));
      });
    },
    [patchBuilding, resetFrame],
  );

  const place = useCallback(
    (template: Template, point: Pt) => {
      const current = snapshotRef.current;
      if (!current) return;
      const scale = parseGeoref(current.campus.georef).metersPerUnit;
      const center: Pt = [snapValue(point[0], snapRef.current), snapValue(point[1], snapRef.current)];
      const ring = fitInside(
        buildRing(template, center, scale),
        current.campus.width,
        current.campus.height,
      );
      const categoryId =
        current.categories.find((item) => item.scope === "building" && item.slug === "other")?.id ??
        null;

      enqueue(async () => {
        setStatus({ kind: "saving" });
        try {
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
          setSelectedEdgeId(null);
          setSelectedId(out.id);
          setFrame(deriveFrame(openRing(out.footprint.coordinates[0])));
          setMode("transform");
          setStatus({ kind: "saved" });
        } catch (error) {
          failure(error, "The building could not be added");
        }
      });
    },
    [enqueue, failure],
  );

  const removeBuilding = useCallback(
    (id: number) => {
      enqueue(async () => {
        setStatus({ kind: "saving" });
        try {
          await api(`/buildings/${id}`, { method: "DELETE" });
          setSnapshot((previous) =>
            previous
              ? { ...previous, buildings: previous.buildings.filter((item) => item.id !== id) }
              : previous,
          );
          clearSelection();
          setStatus({ kind: "saved" });
        } catch (error) {
          failure(error, "The building could not be deleted");
        }
      });
    },
    [enqueue, failure, clearSelection],
  );

  const patchEdge = useCallback(
    (id: number, fields: Record<string, unknown>) => {
      enqueue(async () => {
        setStatus({ kind: "saving" });
        try {
          const out = await api<AdminEdge>(`/edges/${id}`, { method: "PATCH", json: fields });
          setSnapshot((previous) =>
            previous
              ? {
                  ...previous,
                  edges: previous.edges.map((item) => (item.id === id ? toSnapshotEdge(out) : item)),
                }
              : previous,
          );
          setStatus({ kind: "saved" });
        } catch (error) {
          failure(error, "The change could not be saved");
        } finally {
          setRevision((value) => value + 1);
        }
      });
    },
    [enqueue, failure],
  );

  const runNetwork = useCallback(
    (task: () => Promise<NetworkPayload>, fallback: string) => {
      enqueue(async () => {
        setStatus({ kind: "saving" });
        try {
          applyNetwork(await task());
          setStatus({ kind: "saved" });
        } catch (error) {
          failure(error, fallback);
          setRevision((value) => value + 1);
        } finally {
          setHover(null);
        }
      });
    },
    [enqueue, applyNetwork, failure],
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

  const deleteEdge = useCallback(
    (id: number) => {
      setSelectedEdgeId(null);
      runNetwork(async () => {
        await api(`/edges/${id}`, { method: "DELETE" });
        return api<NetworkPayload>("/network/prune", { method: "POST" });
      }, "The segment could not be deleted");
    },
    [runNetwork],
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
    enqueue(async () => {
      setStatus({ kind: "saving" });
      try {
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
        setSelectedId(null);
        setSelectedEdgeId(result.created.edges[0] ?? null);
        setStatus({ kind: "saved" });
      } catch (error) {
        failure(error, "The road could not be saved");
      }
    });
  }, [enqueue, applyNetwork, failure]);

  const addDrawPoint = useCallback(
    (world: Pt) => {
      const current = snapshotRef.current;
      if (!current) return;
      const scale = currentScale();
      const hit = snapTo(world, current.nodes, current.edges, 14 / scale);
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
      const current = snapshotRef.current;
      if (!current) return null;
      return snapTo(point, current.nodes, current.edges, 14 / currentScale(), ignoreNodeId);
    },
    [currentScale],
  );

  useEffect(() => {
    tapRef.current = (element, client) => {
      const world = toWorld(client.x, client.y);
      if (armed) {
        place(armed, world);
        setArmed(null);
        return;
      }
      if (tool !== "select") {
        addDrawPoint(world);
        return;
      }
      const key = element?.closest("[data-target]")?.getAttribute("data-target");
      if (key?.startsWith("building:")) {
        selectBuilding(Number(key.slice("building:".length)));
        return;
      }
      const current = snapshotRef.current;
      const edge = current ? pickEdge(world, current.edges, 12 / currentScale()) : null;
      if (edge) selectEdge(edge.edge.id);
      else clearSelection();
    };
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setArmed(null);
      setDrawing([]);
      setHover(null);
      clearSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearSelection]);

  const onDrop = useCallback(
    (template: Template, clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const inside =
        clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
      if (inside) {
        setTool("select");
        place(template, toWorld(clientX, clientY));
      }
    },
    [place, toWorld],
  );

  const onArm = useCallback((template: Template | null) => {
    setTool("select");
    setDrawing([]);
    setArmed(template);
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

  const selected =
    selectedId === null ? undefined : snapshot.buildings.find((item) => item.id === selectedId);
  const selectedEdge =
    selectedEdgeId === null ? undefined : snapshot.edges.find((item) => item.id === selectedEdgeId);
  const ring = draft ?? selected?.footprint.coordinates[0];
  const look = selectedId === null ? undefined : styles.get(selectedId);
  const editingBuilding = Boolean(selected && frame && ring);
  const drawingTool = tool !== "select";

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#eaf6ee]">
      <div
        ref={containerRef}
        className={cx(
          "absolute inset-0 touch-none",
          armed || drawingTool ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing",
        )}
        {...handlers}
        onPointerMove={(event) => {
          handlers.onPointerMove(event);
          if (toolRef.current === "select" || event.pointerType === "touch") return;
          const clientX = event.clientX;
          const clientY = event.clientY;
          cancelAnimationFrame(hoverFrame.current);
          hoverFrame.current = requestAnimationFrame(() => {
            const current = snapshotRef.current;
            if (!current) return;
            const world = toWorld(clientX, clientY);
            const hit = snapTo(world, current.nodes, current.edges, 14 / currentScale());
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
          hiddenId={selectedId}
        >
          {selected && frame && ring && (
            <EditOverlay
              ring={ring}
              frame={frame}
              mode={mode}
              fill={look?.fill ?? "#f0f0f0"}
              stroke={look?.stroke ?? "#9a9a9a"}
              snap={snap}
              toWorld={toWorld}
              onDraft={(nextRing, nextFrame) => {
                setDraft(nextRing);
                if (nextFrame) setFrame(nextFrame);
              }}
              onCommit={commitRing}
              onCancel={() => {
                setDraft(null);
                if (selectedId !== null) resetFrame(selectedId);
              }}
            />
          )}
          {selectedEdge && tool === "select" && (
            <EdgeOverlay
              key={`${selectedEdge.id}:${revision}`}
              edge={selectedEdge}
              snap={snap}
              toWorld={toWorld}
              findSnap={findSnap}
              onHover={(hit) => setHover(hit ? { point: hit.point, snap: hit } : null)}
              onPath={(points) => commitEdgePath(selectedEdge.id, points)}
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

      <MapControls
        layers={layers}
        onToggleLayer={toggleLayer}
        onZoomIn={() => zoomBy(1.6)}
        onZoomOut={() => zoomBy(1 / 1.6)}
        onFit={fit}
      />

      <Palette
        tool={tool}
        armedId={armed?.id ?? null}
        hiddenOnMobile={editingBuilding || Boolean(selectedEdge)}
        onTool={changeTool}
        onArm={onArm}
        onDrop={onDrop}
      />

      {selected && frame && ring && (
        <PropertiesPanel
          key={selected.id}
          building={selected}
          ring={ring}
          frame={frame}
          categories={snapshot.categories}
          georef={georef}
          mode={mode}
          onMode={setMode}
          onMeta={(fields) => patchBuilding(selected.id, fields)}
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
          onDelete={() => removeBuilding(selected.id)}
          onClose={() => selectBuilding(null)}
        />
      )}

      {selectedEdge && tool === "select" && (
        <EdgePanel
          key={selectedEdge.id}
          edge={selectedEdge}
          metersPerUnit={georef.metersPerUnit}
          onChange={(fields) => patchEdge(selectedEdge.id, fields)}
          onReverse={() => reverseEdge(selectedEdge.id)}
          onDelete={() => deleteEdge(selectedEdge.id)}
          onClose={clearSelection}
        />
      )}

      <AnimatePresence>
        {drawingTool && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="absolute bottom-24 left-1/2 z-30 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 rounded-2xl border border-line bg-surface p-3.5 shadow-xl md:bottom-6"
          >
            <p className="text-sm font-medium">
              {tool === "road" ? "Drawing a road" : "Drawing a path"}
              {drawing.length > 0 && (
                <span className="font-normal text-muted"> · {drawing.length} point{drawing.length === 1 ? "" : "s"}</span>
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
        {armed && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute left-1/2 top-[4.75rem] z-30 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm text-surface shadow-lg"
          >
            Tap the map to place the {armed.label.toLowerCase()}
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