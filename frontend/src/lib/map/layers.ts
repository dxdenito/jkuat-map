export const LAYERS = [
  { key: "buildings", label: "Buildings" },
  { key: "roads", label: "Roads and paths" },
  { key: "green", label: "Green spaces and water" },
  { key: "recreation", label: "Sports and recreation" },
  { key: "parking", label: "Parking" },
  { key: "trees", label: "Trees" },
  { key: "markers", label: "Landmarks and gates" },
  { key: "labels", label: "Labels" },
] as const;

export type LayerKey = (typeof LAYERS)[number]["key"];
export type LayerState = Record<LayerKey, boolean>;

export const DEFAULT_LAYERS: LayerState = {
  buildings: true,
  roads: true,
  green: true,
  recreation: true,
  parking: true,
  trees: true,
  markers: true,
  labels: true,
};