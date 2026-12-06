import type { Pt, SnapshotEdge, SnapshotNode } from "@/lib/map/types";

export type Snap =
  | { type: "node"; id: number; point: Pt }
  | { type: "edge"; edgeId: number; point: Pt }
  | null;

function projectOnto(point: Pt, a: Pt, b: Pt): { point: Pt; distance: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const span = dx * dx + dy * dy;
  const t =
    span === 0
      ? 0
      : Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / span));
  const x = a[0] + t * dx;
  const y = a[1] + t * dy;
  return { point: [x, y], distance: Math.hypot(point[0] - x, point[1] - y) };
}

export function pickEdge(
  point: Pt,
  edges: SnapshotEdge[],
  radius: number,
): { edge: SnapshotEdge; point: Pt } | null {
  let best: { edge: SnapshotEdge; point: Pt } | null = null;
  let bestDistance = radius;
  for (const edge of edges) {
    const coords = edge.path.coordinates;
    for (let i = 0; i < coords.length - 1; i++) {
      const hit = projectOnto(point, coords[i], coords[i + 1]);
      if (hit.distance < bestDistance) {
        bestDistance = hit.distance;
        best = { edge, point: hit.point };
      }
    }
  }
  return best;
}

export function snapTo(
  point: Pt,
  nodes: SnapshotNode[],
  edges: SnapshotEdge[],
  radius: number,
  ignoreNodeId: number | null = null,
): Snap {
  let nodeHit: Snap = null;
  let bestDistance = radius;
  for (const node of nodes) {
    if (node.id === ignoreNodeId) continue;
    const [x, y] = node.point.coordinates;
    const distance = Math.hypot(point[0] - x, point[1] - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      nodeHit = { type: "node", id: node.id, point: [x, y] };
    }
  }
  if (nodeHit) return nodeHit;

  let edgeHit: Snap = null;
  bestDistance = radius;
  for (const edge of edges) {
    if (ignoreNodeId !== null && (edge.a === ignoreNodeId || edge.b === ignoreNodeId)) continue;
    const coords = edge.path.coordinates;
    for (let i = 0; i < coords.length - 1; i++) {
      const hit = projectOnto(point, coords[i], coords[i + 1]);
      if (hit.distance < bestDistance) {
        bestDistance = hit.distance;
        edgeHit = { type: "edge", edgeId: edge.id, point: hit.point };
      }
    }
  }
  return edgeHit;
}