import {
  boundsOf,
  buildingDetails,
  center,
  circlePath,
  isRectLike,
  pitchLines,
  pointBounds,
  roundedPolygonPath,
  smoothClosedPath,
  smoothLinePath,
  type Bounds,
} from "@/lib/map/shapes";
import { COLORS, MARKER_COLORS, RECREATION } from "@/lib/map/style";
import type { Pt, Snapshot, SnapshotBuilding, SnapshotFeature } from "@/lib/map/types";

export type Target = {
  key: string;
  name: string;
  d: string | null;
  point: Pt;
  bounds: Bounds;
};

export type PreparedMap = {
  width: number;
  height: number;
  ground: string;
  gardens: { id: number; d: string }[];
  waters: { id: number; d: string }[];
  recreation: {
    id: number;
    d: string;
    lines: string;
    fill: string;
    stroke: string;
    targetKey: string | null;
  }[];
  parking: { id: number; d: string; center: Pt; targetKey: string | null }[];
  roads: string;
  paths: string;
  restricted: string;
  trees: string;
  buildings: {
    id: number;
    d: string;
    fill: string;
    stroke: string;
    details: string;
  }[];
  markers: { key: string; point: Pt; color: string }[];
  labels: { key: string; text: string; point: Pt; level: "mid" | "near"; dy: number }[];
  targets: Map<string, Target>;
  buildingIndex: Map<number, SnapshotBuilding>;
  featureIndex: Map<number, SnapshotFeature>;
};

const RECREATION_LAYERS = new Set(["sports", "playground", "swimming_pool"]);

function shorten(text: string): string {
  return text.length > 24 ? `${text.slice(0, 23)}…` : text;
}

export function prepareMap(snapshot: Snapshot): PreparedMap {
  const categoryStyle = new Map(snapshot.categories.map((category) => [category.id, category.style]));
  const targets = new Map<string, Target>();
  const buildingIndex = new Map<number, SnapshotBuilding>();
  const featureIndex = new Map<number, SnapshotFeature>();

  let ground = "";
  const gardens: PreparedMap["gardens"] = [];
  const waters: PreparedMap["waters"] = [];
  const recreation: PreparedMap["recreation"] = [];
  const parking: PreparedMap["parking"] = [];
  const treeParts: string[] = [];
  const markers: PreparedMap["markers"] = [];
  const labels: PreparedMap["labels"] = [];
  const buildings: PreparedMap["buildings"] = [];

  for (const building of snapshot.buildings) {
    buildingIndex.set(building.id, building);
    const ring = building.footprint.coordinates[0];
    const bounds = boundsOf(ring);
    const style = { ...(categoryStyle.get(building.category_id ?? -1) ?? {}), ...building.style };
    const fill = typeof style.fill === "string" ? style.fill : COLORS.buildingFill;
    const stroke = typeof style.stroke === "string" ? style.stroke : COLORS.buildingStroke;
    const radius = Math.min(10, Math.min(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / 4);
    const d = roundedPolygonPath(ring, radius);
    const labelPoint = building.label_point?.coordinates ?? center(bounds);
    const key = `building:${building.id}`;

    buildings.push({
      id: building.id,
      d,
      fill,
      stroke,
      details: isRectLike(ring, bounds) ? buildingDetails(bounds) : "",
    });
    targets.set(key, { key, name: building.name, d, point: labelPoint, bounds });
    labels.push({ key, text: shorten(building.name), point: labelPoint, level: "mid", dy: 4 });
  }

  for (const feature of snapshot.features) {
    featureIndex.set(feature.id, feature);
    const geometry = feature.geometry;
    const ring = geometry.type === "Polygon" ? geometry.coordinates[0] : null;
    const point = geometry.type === "Point" ? geometry.coordinates : null;
    const key = `feature:${feature.id}`;
    const named = feature.searchable && feature.name !== "";

    if (feature.layer === "boundary" && ring) {
      ground += smoothClosedPath(ring);
    } else if (feature.layer === "garden" && ring) {
      gardens.push({ id: feature.id, d: smoothClosedPath(ring) });
    } else if (feature.layer === "water" && ring) {
      waters.push({ id: feature.id, d: smoothClosedPath(ring) });
    } else if (RECREATION_LAYERS.has(feature.layer) && ring) {
      const colors = RECREATION[feature.layer];
      recreation.push({
        id: feature.id,
        d: roundedPolygonPath(ring, 8),
        lines: pitchLines(boundsOf(ring)),
        fill: colors.fill,
        stroke: colors.stroke,
        targetKey: named ? key : null,
      });
    } else if (feature.layer === "parking" && ring) {
      parking.push({
        id: feature.id,
        d: roundedPolygonPath(ring, 8),
        center: center(boundsOf(ring)),
        targetKey: named ? key : null,
      });
    } else if (feature.layer === "tree" && point) {
      const radius = Number(feature.style.radius);
      treeParts.push(circlePath(point, radius > 0 ? radius : 10));
    }

    if (!named) continue;

    if (point) {
      targets.set(key, { key, name: feature.name, d: null, point, bounds: pointBounds(point) });
      markers.push({
        key,
        point,
        color: MARKER_COLORS[feature.layer] ?? MARKER_COLORS.default,
      });
      labels.push({ key, text: shorten(feature.name), point, level: "mid", dy: 34 });
    } else if (ring) {
      const bounds = boundsOf(ring);
      const middle = center(bounds);
      targets.set(key, {
        key,
        name: feature.name,
        d: roundedPolygonPath(ring, 8),
        point: middle,
        bounds,
      });
      labels.push({ key, text: shorten(feature.name), point: middle, level: "near", dy: 4 });
    }
  }

  for (const node of snapshot.nodes) {
    if (node.kind !== "gate" || !node.name) continue;
    const key = `gate:${node.id}`;
    const point = node.point.coordinates;
    targets.set(key, { key, name: node.name, d: null, point, bounds: pointBounds(point) });
    markers.push({ key, point, color: MARKER_COLORS.gate });
    labels.push({ key, text: shorten(node.name), point, level: "mid", dy: 34 });
  }

  const roadParts: string[] = [];
  const pathParts: string[] = [];
  const restrictedParts: string[] = [];
  for (const edge of snapshot.edges) {
    const d = smoothLinePath(edge.path.coordinates);
    if (edge.kind === "road") roadParts.push(d);
    else pathParts.push(d);
    if (edge.restricted || !edge.walkable) restrictedParts.push(d);
  }

  return {
    width: snapshot.campus.width,
    height: snapshot.campus.height,
    ground,
    gardens,
    waters,
    recreation,
    parking,
    roads: roadParts.join(""),
    paths: pathParts.join(""),
    restricted: restrictedParts.join(""),
    trees: treeParts.join(""),
    buildings,
    markers,
    labels,
    targets,
    buildingIndex,
    featureIndex,
  };
}