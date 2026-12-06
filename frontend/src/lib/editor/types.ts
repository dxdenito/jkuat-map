import type { PointGeometry, PolygonGeometry } from "@/lib/map/types";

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