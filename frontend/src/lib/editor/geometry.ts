import type { Pt } from "@/lib/map/types";

export type Frame = { cx: number; cy: number; w: number; h: number; angle: number };

export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export const MIN_SIZE = 8;
export const GRID = 2;

export const HANDLES: Record<HandleId, [number, number]> = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
};

export function rotate(point: Pt, angle: number): Pt {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [point[0] * cos - point[1] * sin, point[0] * sin + point[1] * cos];
}

export function openRing(ring: Pt[]): Pt[] {
  return ring.slice(0, -1);
}

export function closeRing(points: Pt[]): Pt[] {
  return [...points, [points[0][0], points[0][1]]];
}

export function snapValue(value: number, enabled: boolean): number {
  return enabled ? Math.round(value / GRID) * GRID : value;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function deriveFrame(points: Pt[]): Frame {
  let best: Frame = { cx: 0, cy: 0, w: 0, h: 0, angle: 0 };
  let bestArea = Infinity;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of points) {
      const [x, y] = rotate(point, -angle);
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    const w = maxX - minX;
    const h = maxY - minY;
    if (w * h < bestArea - 1e-9) {
      bestArea = w * h;
      const [cx, cy] = rotate([(minX + maxX) / 2, (minY + maxY) / 2], angle);
      best = { cx, cy, w, h, angle };
    }
  }
  let angle = best.angle;
  if (angle > Math.PI / 2) angle -= Math.PI;
  else if (angle <= -Math.PI / 2) angle += Math.PI;
  return { ...best, angle };
}

export function reframe(points: Pt[], from: Frame, to: Frame): Pt[] {
  const sx = from.w === 0 ? 1 : to.w / from.w;
  const sy = from.h === 0 ? 1 : to.h / from.h;
  return points.map((point) => {
    const local = rotate([point[0] - from.cx, point[1] - from.cy], -from.angle);
    const world = rotate([local[0] * sx, local[1] * sy], to.angle);
    return [world[0] + to.cx, world[1] + to.cy];
  });
}

export function handlePoint(frame: Frame, handle: HandleId): Pt {
  const [dx, dy] = HANDLES[handle];
  const local = rotate([(dx * frame.w) / 2, (dy * frame.h) / 2], frame.angle);
  return [frame.cx + local[0], frame.cy + local[1]];
}

export function resizeFrame(start: Frame, handle: HandleId, pointer: Pt): Frame {
  const [dx, dy] = HANDLES[handle];
  const local = rotate([pointer[0] - start.cx, pointer[1] - start.cy], -start.angle);
  let w = start.w;
  let h = start.h;
  let shiftX = 0;
  let shiftY = 0;
  if (dx !== 0) {
    w = Math.max(MIN_SIZE, dx * (local[0] + (dx * start.w) / 2));
    shiftX = (-dx * start.w) / 2 + (dx * w) / 2;
  }
  if (dy !== 0) {
    h = Math.max(MIN_SIZE, dy * (local[1] + (dy * start.h) / 2));
    shiftY = (-dy * start.h) / 2 + (dy * h) / 2;
  }
  const shift = rotate([shiftX, shiftY], start.angle);
  return { cx: start.cx + shift[0], cy: start.cy + shift[1], w, h, angle: start.angle };
}

export function fitInside(ring: Pt[], width: number, height: number): Pt[] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const dx = minX < 0 ? -minX : maxX > width ? width - maxX : 0;
  const dy = minY < 0 ? -minY : maxY > height ? height - maxY : 0;
  return ring.map(([x, y]) => [x + dx, y + dy]);
}

export function isInside(ring: Pt[], width: number, height: number): boolean {
  return ring.every(([x, y]) => x >= 0 && y >= 0 && x <= width && y <= height);
}