import { closeRing } from "@/lib/editor/geometry";
import { TEMPLATES } from "@/lib/editor/templates";
import type { Pt } from "@/lib/map/types";

export type PresetIcon = "tree" | "bus" | "cafe" | "landmark" | "gate";

export type Preset =
  | { kind: "building"; id: string; label: string; unit: Pt[]; meters: [number, number] }
  | {
      kind: "area";
      id: string;
      label: string;
      layer: string;
      name: string;
      searchable: boolean;
      unit: Pt[];
      meters: [number, number];
    }
  | {
      kind: "point";
      id: string;
      label: string;
      layer: string;
      name: string;
      searchable: boolean;
      icon: PresetIcon;
    }
  | { kind: "gate"; id: string; label: string; icon: PresetIcon };

const rectangle = TEMPLATES.find((item) => item.id === "rectangle")!.unit;
const round = TEMPLATES.find((item) => item.id === "round")!.unit;

export const BUILDING_PRESETS: Preset[] = TEMPLATES.map((template) => ({
  kind: "building",
  id: template.id,
  label: template.label,
  unit: template.unit,
  meters: template.meters,
}));

export const AREA_PRESETS: Preset[] = [
  { kind: "area", id: "garden", label: "Garden", layer: "garden", name: "", searchable: false, unit: round, meters: [60, 45] },
  { kind: "area", id: "water", label: "Water", layer: "water", name: "", searchable: false, unit: round, meters: [60, 40] },
  { kind: "area", id: "sports", label: "Sports field", layer: "sports", name: "Sports field", searchable: true, unit: rectangle, meters: [100, 60] },
  { kind: "area", id: "pool", label: "Pool", layer: "swimming_pool", name: "Swimming pool", searchable: true, unit: rectangle, meters: [25, 12] },
  { kind: "area", id: "playground", label: "Playground", layer: "playground", name: "Playground", searchable: true, unit: round, meters: [25, 25] },
  { kind: "area", id: "parking", label: "Parking", layer: "parking", name: "Parking", searchable: true, unit: rectangle, meters: [40, 20] },
];

export const POINT_PRESETS: Preset[] = [
  { kind: "point", id: "tree", label: "Tree", layer: "tree", name: "", searchable: false, icon: "tree" },
  { kind: "point", id: "bus_stop", label: "Bus stop", layer: "bus_stop", name: "Bus stop", searchable: true, icon: "bus" },
  { kind: "point", id: "cafeteria", label: "Cafeteria", layer: "cafeteria", name: "Cafeteria", searchable: true, icon: "cafe" },
  { kind: "point", id: "landmark", label: "Landmark", layer: "landmark", name: "Landmark", searchable: true, icon: "landmark" },
  { kind: "gate", id: "gate", label: "Gate", icon: "gate" },
];

export function ringFromUnit(
  unit: Pt[],
  meters: [number, number],
  center: Pt,
  metersPerUnit: number,
): Pt[] {
  const w = meters[0] / metersPerUnit;
  const h = meters[1] / metersPerUnit;
  return closeRing(unit.map(([x, y]) => [center[0] + x * w, center[1] + y * h] as Pt));
}