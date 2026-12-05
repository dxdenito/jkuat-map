import type { Pt } from "@/lib/map/types";

export type Progress = { index: number; offset: number; along: number };

export function progressOn(polyline: Pt[], point: Pt): Progress {
  let best: Progress = { index: 0, offset: Infinity, along: 0 };
  let travelled = 0;
  for (let i = 0; i < polyline.length - 1; i++) {
    const [ax, ay] = polyline[i];
    const [bx, by] = polyline[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const span = dx * dx + dy * dy;
    const t =
      span === 0
        ? 0
        : Math.max(0, Math.min(1, ((point[0] - ax) * dx + (point[1] - ay) * dy) / span));
    const offset = Math.hypot(point[0] - (ax + t * dx), point[1] - (ay + t * dy));
    const length = Math.sqrt(span);
    if (offset < best.offset) best = { index: i, offset, along: travelled + t * length };
    travelled += length;
  }
  return best;
}

export function stepAt(steps: { at: number }[], index: number): number {
  let active = 0;
  for (let i = 0; i < steps.length; i++) {
    if (steps[i].at <= index) active = i;
    else break;
  }
  return active;
}