export const COLORS = {
  ground: "#d5efdc",
  groundEdge: "#c2e4cc",
  garden: "#c1e7ca",
  gardenEdge: "#a8d9b4",
  water: "#bddcf3",
  waterEdge: "#8fc0e8",
  road: "#ffffff",
  roadCasing: "#d9e7de",
  pathCasing: "#dfece4",
  restricted: "#e9a5a0",
  tree: "#8dc99a",
  treeRing: "#e9f7ee",
  parking: "#e7ecef",
  parkingEdge: "#a3afba",
  parkingText: "#7c8b97",
  accent: "#1f9d6a",
  buildingFill: "#f0f0f0",
  buildingStroke: "#9a9a9a",
  surface: "#eaf6ee",
} as const;

export const WIDTHS = {
  road: 20,
  roadCasing: 26,
  path: 8,
  pathCasing: 13,
} as const;

export const RECREATION: Record<string, { fill: string; stroke: string }> = {
  sports: { fill: "#bfeedd", stroke: "#4fb58a" },
  playground: { fill: "#d8f2c9", stroke: "#7bbf5a" },
  swimming_pool: { fill: "#bfe3f5", stroke: "#4a9cc7" },
};

export const MARKER_COLORS: Record<string, string> = {
  gate: "#d9534f",
  bus_stop: "#e0a21a",
  cafeteria: "#e0793a",
  landmark: "#8e72b8",
  library: "#3b82c4",
  hostel: "#c9708a",
  sports: "#2f9e6e",
  swimming_pool: "#3b8fc4",
  parking: "#6b7c8b",
  default: "#1f9d6a",
};

export const LAYER_LABELS: Record<string, string> = {
  sports: "Sports field",
  playground: "Playground",
  swimming_pool: "Swimming pool",
  parking: "Parking",
  cafeteria: "Cafeteria",
  bus_stop: "Bus stop",
  landmark: "Landmark",
  library: "Library",
  hostel: "Hostel",
  garden: "Garden",
  water: "Water",
  other: "Facility",
};

export const SHAPES: {
  cornerRadius: number;
  smoothGround: boolean;
  smoothRoads: boolean;
  buildingBorder: number;
  areaBorder: number;
  groundBorder: number;
  buildingDetails: boolean;
} = {
  cornerRadius: 0,
  smoothGround: false,
  smoothRoads: false,
  buildingBorder: 1,
  areaBorder: 1,
  groundBorder: 0,
  buildingDetails: true,
};