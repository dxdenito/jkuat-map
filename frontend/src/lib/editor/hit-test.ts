import type { Pt, SnapshotFeature } from "@/lib/map/types";

function inside(point: Pt, ring: Pt[]): boolean {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses =
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (crosses) result = !result;
  }
  return result;
}

export function pickPointFeature(
  point: Pt,
  features: SnapshotFeature[],
  radius: number,
): SnapshotFeature | null {
  for (let i = features.length - 1; i >= 0; i--) {
    const feature = features[i];
    if (feature.geometry.type !== "Point") continue;
    const reach = Math.max(radius, Number(feature.style.radius) || 0);
    const [x, y] = feature.geometry.coordinates;
    if (Math.hypot(point[0] - x, point[1] - y) <= reach) return feature;
  }
  return null;
}

export function pickAreaFeature(point: Pt, features: SnapshotFeature[]): SnapshotFeature | null {
  for (let i = features.length - 1; i >= 0; i--) {
    const feature = features[i];
    if (feature.layer === "boundary" || feature.geometry.type !== "Polygon") continue;
    if (inside(point, feature.geometry.coordinates[0])) return feature;
  }
  return null;
}

function distanceToSegment(point: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const span = dx * dx + dy * dy;
  const t =
    span === 0
      ? 0
      : Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / span));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

export function pickBoundaryEdge(
  point: Pt,
  features: SnapshotFeature[],
  radius: number,
): SnapshotFeature | null {
  for (const feature of features) {
    if (feature.layer !== "boundary" || feature.geometry.type !== "Polygon") continue;
    const ring = feature.geometry.coordinates[0];
    for (let i = 0; i < ring.length - 1; i++) {
      if (distanceToSegment(point, ring[i], ring[i + 1]) <= radius) return feature;
    }
  }
  return null;
}