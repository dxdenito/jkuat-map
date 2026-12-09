export type Pt = [number, number];

export type PointGeometry = { type: "Point"; coordinates: Pt };
export type LineGeometry = { type: "LineString"; coordinates: Pt[] };
export type PolygonGeometry = { type: "Polygon"; coordinates: Pt[][] };
export type Geometry = PointGeometry | LineGeometry | PolygonGeometry;

export type Destination = {
  id: number;
  kind: string;
  name: string;
  aliases: string[];
  floor: string | null;
  description: string;
};

export type SnapshotBuilding = {
  id: number;
  code: string;
  name: string;
  category_id: number | null;
  description: string;
  aliases: string[];
  footprint: PolygonGeometry;
  label_point: PointGeometry | null;
  entrance_node_id: number | null;
  style: Record<string, unknown>;
  destinations: Destination[];
};

export type SnapshotNode = {
  id: number;
  kind: string;
  name: string | null;
  point: PointGeometry;
};

export type SnapshotEdge = {
  id: number;
  a: number;
  b: number;
  kind: "road" | "pathway";
  name: string | null;
  path: LineGeometry;
  length: number;
  walkable: boolean;
  pedestrian_ok?: boolean;
  restricted: boolean;
  one_way: boolean;
};

export type SnapshotFeature = {
  id: number;
  layer: string;
  name: string;
  description?: string;
  aliases: string[];
  category_id: number | null;
  geometry: Geometry;
  access_node_id: number | null;
  style: Record<string, unknown>;
  properties: Record<string, unknown>;
  searchable: boolean;
};

export type SnapshotCategory = {
  id: number;
  scope: string;
  slug: string;
  name: string;
  style: Record<string, unknown>;
  sort_order?: number;
};

export type Snapshot = {
  version: number;
  published_at: string;
  campus: {
    id: number;
    slug: string;
    name: string;
    width: number;
    height: number;
    georef: unknown;
  };
  categories: SnapshotCategory[];
  buildings: SnapshotBuilding[];
  nodes: SnapshotNode[];
  edges: SnapshotEdge[];
  features: SnapshotFeature[];
};

export type SearchResult = {
  type: "destination" | "building" | "feature" | "gate";
  id: number;
  name: string;
  kind?: string;
  floor?: string | null;
  layer?: string;
  building_id?: number;
  building_name?: string;
  building_code?: string;
  target_node_id: number | null;
  score: number;
};

export type RouteStep = {
  maneuver: string;
  text: string;
  street: string | null;
  distance: number;
  at: number;
  point: Pt;
};

export type Route = {
  distance: number;
  duration: number;
  polyline: Pt[];
  steps: RouteStep[];
  start: { mode: "node" | "point"; node_id: number | null; point: Pt; offset: number };
  destination: { node_id: number; point: Pt };
};