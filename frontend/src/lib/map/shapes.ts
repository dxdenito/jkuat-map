import { SHAPES } from "@/lib/map/style";
import type { Pt } from "@/lib/map/types";

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

const fmt = (value: number) => Math.round(value * 100) / 100;

export function boundsOf(points: Pt[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

export function center(bounds: Bounds): Pt {
  return [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
}

export function pointBounds(point: Pt, pad = 30): Bounds {
  return { minX: point[0] - pad, minY: point[1] - pad, maxX: point[0] + pad, maxY: point[1] + pad };
}

export function linePath(points: Pt[]): string {
  let d = `M${fmt(points[0][0])} ${fmt(points[0][1])}`;
  for (let i = 1; i < points.length; i++) {
    d += `L${fmt(points[i][0])} ${fmt(points[i][1])}`;
  }
  return d;
}

export function polygonPath(ring: Pt[]): string {
  const points = ring.slice(0, -1);
  if (points.length < 3) return "";
  return `${linePath(points)}Z`;
}

export function smoothLinePath(points: Pt[]): string {
  if (!SHAPES.smoothRoads || points.length < 3) return linePath(points);
  let d = `M${fmt(points[0][0])} ${fmt(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const mx = (x + points[i + 1][0]) / 2;
    const my = (y + points[i + 1][1]) / 2;
    d += `Q${fmt(x)} ${fmt(y)} ${fmt(mx)} ${fmt(my)}`;
  }
  const last = points[points.length - 1];
  return `${d}L${fmt(last[0])} ${fmt(last[1])}`;
}

export function smoothClosedPath(ring: Pt[]): string {
  if (!SHAPES.smoothGround) return polygonPath(ring);
  const points = ring.slice(0, -1);
  const n = points.length;
  if (n < 3) return "";
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(points[n - 1], points[0]);
  let d = `M${fmt(start[0])} ${fmt(start[1])}`;
  for (let i = 0; i < n; i++) {
    const end = mid(points[i], points[(i + 1) % n]);
    d += `Q${fmt(points[i][0])} ${fmt(points[i][1])} ${fmt(end[0])} ${fmt(end[1])}`;
  }
  return `${d}Z`;
}

function towards(from: Pt, to: Pt, distance: number): Pt {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  if (length === 0) return from;
  const t = Math.min(distance, length / 2) / length;
  return [from[0] + dx * t, from[1] + dy * t];
}

export function roundedPolygonPath(ring: Pt[], radius: number): string {
  if (SHAPES.cornerRadius <= 0) return polygonPath(ring);
  const reach = Math.min(radius, SHAPES.cornerRadius);
  const points = ring.slice(0, -1);
  const n = points.length;
  if (n < 3) return "";
  let d = "";
  for (let i = 0; i < n; i++) {
    const current = points[i];
    const before = towards(current, points[(i + n - 1) % n], reach);
    const after = towards(current, points[(i + 1) % n], reach);
    d += `${i === 0 ? "M" : "L"}${fmt(before[0])} ${fmt(before[1])}Q${fmt(current[0])} ${fmt(current[1])} ${fmt(after[0])} ${fmt(after[1])}`;
  }
  return `${d}Z`;
}

export function circlePath(point: Pt, radius: number): string {
  const [x, y] = point;
  return `M${fmt(x - radius)} ${fmt(y)}a${radius} ${radius} 0 1 0 ${fmt(radius * 2)} 0a${radius} ${radius} 0 1 0 ${fmt(-radius * 2)} 0`;
}

export function isRectLike(ring: Pt[], bounds: Bounds): boolean {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  const box = (bounds.maxX - bounds.minX) * (bounds.maxY - bounds.minY);
  return box > 0 && Math.abs(area / 2) / box > 0.85;
}

export function buildingDetails(bounds: Bounds): string {
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  if (w < 36 || h < 28) return "";
  const x = (f: number) => fmt(bounds.minX + w * f);
  const y = (f: number) => fmt(bounds.minY + h * f);
  let d = `M${x(0.16)} ${y(0.22)}H${x(0.84)}`;
  for (const f of [0.34, 0.5, 0.66]) {
    d += `M${x(f)} ${y(0.4)}V${y(0.78)}`;
  }
  return d;
}

export function pitchLines(bounds: Bounds): string {
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const inset = Math.min(8, Math.min(w, h) * 0.12);
  const x1 = fmt(bounds.minX + inset);
  const y1 = fmt(bounds.minY + inset);
  const x2 = fmt(bounds.maxX - inset);
  const y2 = fmt(bounds.maxY - inset);
  let d = `M${x1} ${y1}H${x2}V${y2}H${x1}Z`;
  if (w >= h) d += `M${fmt((x1 + x2) / 2)} ${y1}V${y2}`;
  else d += `M${x1} ${fmt((y1 + y2) / 2)}H${x2}`;
  return d;
}