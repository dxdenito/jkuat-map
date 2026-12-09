import type { PointGeometry, PolygonGeometry } from "@/lib/map/types";
import type { Geometry } from "@/lib/map/types";

export type AdminBuilding = {
  id: number;
  campus_id: number;
  code: string;
  name: string;
  category_id: number | null;
  description: string;
  aliases: string[];
  footprint: PolygonGeometry;
  label_point: PointGeometry | null;
  entrance_node_id: number | null;
  style: Record<string, unknown>;
  is_active: boolean;
  destination_count: number;
};

export type PublishResult = {
  version: number;
  etag: string;
  published_at: string;
  stats: Record<string, number>;
  warnings: string[];
};

import type { LineGeometry, SnapshotEdge, SnapshotNode } from "@/lib/map/types";

export type Tool = "select" | "road" | "path" | "area";

export type NetworkPayload = { nodes: SnapshotNode[]; edges: SnapshotEdge[] };

export type DrawResult = NetworkPayload & { created: { edges: number[] } };

export type AdminEdge = {
  id: number;
  campus_id: number;
  from_node_id: number;
  to_node_id: number;
  kind: "road" | "pathway";
  name: string | null;
  path: LineGeometry;
  length: number;
  pedestrian_ok: boolean;
  restricted: boolean;
  one_way: boolean;
  is_active: boolean;
};



export type AdminFeature = {
  id: number;
  campus_id: number;
  category_id: number | null;
  layer: string;
  name: string;
  description: string;
  aliases: string[];
  geometry: Geometry;
  access_node_id: number | null;
  style: Record<string, unknown>;
  properties: Record<string, unknown>;
  is_searchable: boolean;
  is_active: boolean;
};

export type AdminCampus = {
  id: number;
  slug: string;
  name: string;
  map_width: number;
  map_height: number;
  georef: Record<string, unknown> | null;
  underlay_path: string | null;
  updated_at: string;
  is_default: boolean;
  is_active: boolean;
};

export type EntranceResult = NetworkPayload & { entrance_node_id: number | null };