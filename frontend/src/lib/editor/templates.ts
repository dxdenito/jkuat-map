import { closeRing } from "@/lib/editor/geometry";
import type { Pt } from "@/lib/map/types";

export type Template = {
  id: string;
  label: string;
  unit: Pt[];
  meters: [number, number];
};

function round(sides: number): Pt[] {
  return Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * Math.PI * 2;
    return [0.5 * Math.cos(angle), 0.5 * Math.sin(angle)] as Pt;
  });
}

export const TEMPLATES: Template[] = [
  {
    id: "rectangle",
    label: "Rectangle",
    unit: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]],
    meters: [40, 24],
  },
  {
    id: "square",
    label: "Square",
    unit: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]],
    meters: [30, 30],
  },
  {
    id: "l-shape",
    label: "L shape",
    unit: [[-0.5, -0.5], [0, -0.5], [0, 0], [0.5, 0], [0.5, 0.5], [-0.5, 0.5]],
    meters: [40, 40],
  },
  {
    id: "u-shape",
    label: "U shape",
    unit: [
      [-0.5, -0.5],
      [-0.2, -0.5],
      [-0.2, 0.1],
      [0.2, 0.1],
      [0.2, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ],
    meters: [44, 36],
  },
  {
    id: "t-shape",
    label: "T shape",
    unit: [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, -0.15],
      [0.15, -0.15],
      [0.15, 0.5],
      [-0.15, 0.5],
      [-0.15, -0.15],
      [-0.5, -0.15],
    ],
    meters: [44, 36],
  },
  { id: "round", label: "Round", unit: round(16), meters: [30, 30] },
];

export function buildRing(template: Template, center: Pt, metersPerUnit: number): Pt[] {
  const w = template.meters[0] / metersPerUnit;
  const h = template.meters[1] / metersPerUnit;
  return closeRing(template.unit.map(([x, y]) => [center[0] + x * w, center[1] + y * h] as Pt));
}