"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { snapValue } from "@/lib/editor/geometry";
import type { Snap } from "@/lib/editor/snapping";
import { smoothLinePath } from "@/lib/map/shapes";
import { COLORS } from "@/lib/map/style";
import type { Pt, SnapshotEdge } from "@/lib/map/types";

type Props = {
  edge: SnapshotEdge;
  snap: boolean;
  toWorld: (clientX: number, clientY: number) => [number, number];
  findSnap: (point: Pt, ignoreNodeId: number) => Snap;
  onHover: (snap: Snap) => void;
  onPath: (points: Pt[]) => void;
  onMoveNode: (nodeId: number, point: Pt) => void;
  onConnectNode: (nodeId: number, point: Pt) => void;
};

type Drag =
  | { kind: "vertex"; index: number; points: Pt[] }
  | { kind: "node"; end: 0 | 1; nodeId: number; points: Pt[] };

type PointerEventLike = ReactPointerEvent<SVGElement>;

function middleOf(points: Pt[]): { point: Pt; angle: number } {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  }
  let walked = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const length = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    if (walked + length >= total / 2 && length > 0) {
      const t = (total / 2 - walked) / length;
      return {
        point: [
          points[i][0] + (points[i + 1][0] - points[i][0]) * t,
          points[i][1] + (points[i + 1][1] - points[i][1]) * t,
        ],
        angle:
          (Math.atan2(points[i + 1][1] - points[i][1], points[i + 1][0] - points[i][0]) * 180) /
          Math.PI,
      };
    }
    walked += length;
  }
  return { point: points[0], angle: 0 };
}

export function EdgeOverlay({
  edge,
  snap,
  toWorld,
  findSnap,
  onHover,
  onPath,
  onMoveNode,
  onConnectNode,
}: Props) {
  const [draft, setDraft] = useState<Pt[] | null>(null);
  const drag = useRef<Drag | null>(null);
  const last = useRef<{ points: Pt[]; snap: Snap } | null>(null);

  const points = draft ?? edge.path.coordinates;
  const d = smoothLinePath(points);
  const arrow = edge.one_way ? middleOf(points) : null;

  function begin(event: PointerEventLike, next: Drag) {
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = next;
    last.current = null;
  }

  function update(event: PointerEventLike) {
    const current = drag.current;
    if (!current) return;
    const pointer = toWorld(event.clientX, event.clientY);
    const free: Pt = [snapValue(pointer[0], snap), snapValue(pointer[1], snap)];
    let next = [...current.points];
    let hit: Snap = null;

    if (current.kind === "vertex") {
      next[current.index] = free;
    } else {
      hit = findSnap(pointer, current.nodeId);
      const target = hit ? hit.point : free;
      next[current.end === 0 ? 0 : next.length - 1] = target;
      onHover(hit);
    }
    last.current = { points: next, snap: hit };
    setDraft(next);
  }

  function finish() {
    const current = drag.current;
    const result = last.current;
    drag.current = null;
    last.current = null;
    onHover(null);
    if (!current || !result) return;
    if (current.kind === "vertex") {
      onPath(result.points);
      return;
    }
    const position = current.end === 0 ? result.points[0] : result.points[result.points.length - 1];
    if (result.snap) onConnectNode(current.nodeId, position);
    else onMoveNode(current.nodeId, position);
  }

  function cancel() {
    drag.current = null;
    last.current = null;
    onHover(null);
    setDraft(null);
  }

  const moves = { onPointerMove: update, onPointerUp: finish, onPointerCancel: cancel };
  const lastIndex = points.length - 1;

  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke={COLORS.accent}
        strokeOpacity={0.55}
        strokeWidth={11}
        strokeLinecap="round"
        strokeLinejoin="round"
        pointerEvents="none"
      />

      {arrow && (
        <g transform={`translate(${arrow.point[0]} ${arrow.point[1]})`} pointerEvents="none">
          <g className="pin-scale">
            <g transform={`rotate(${arrow.angle})`}>
              <path
                d="M-8 -7L9 0L-8 7L-4 0Z"
                fill={COLORS.accent}
                stroke="#ffffff"
                strokeWidth={2}
                strokeLinejoin="round"
              />
            </g>
          </g>
        </g>
      )}

      {points.slice(0, -1).map((point, index) => {
        const next = points[index + 1];
        const middle: Pt = [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2];
        return (
          <g key={`mid-${index}`} transform={`translate(${middle[0]} ${middle[1]})`}>
            <g className="pin-scale">
              <circle
                r={14}
                fill="transparent"
                style={{ cursor: "copy" }}
                onPointerDown={(event) =>
                  begin(event, {
                    kind: "vertex",
                    index: index + 1,
                    points: [...points.slice(0, index + 1), middle, ...points.slice(index + 1)],
                  })
                }
                {...moves}
              />
              <circle
                r={5}
                fill="#ffffff"
                fillOpacity={0.9}
                stroke={COLORS.accent}
                strokeWidth={2}
                pointerEvents="none"
              />
            </g>
          </g>
        );
      })}

      {points.slice(1, -1).map((point, offset) => {
        const index = offset + 1;
        return (
          <g key={`vertex-${index}`} transform={`translate(${point[0]} ${point[1]})`}>
            <g className="pin-scale">
              <circle
                r={18}
                fill="transparent"
                style={{ cursor: "grab" }}
                onPointerDown={(event) => begin(event, { kind: "vertex", index, points })}
                onDoubleClick={() => {
                  if (points.length > 2 && points.length > 3 - 1) {
                    onPath(points.filter((_, i) => i !== index));
                  }
                }}
                {...moves}
              />
              <circle
                r={7}
                fill={COLORS.accent}
                stroke="#ffffff"
                strokeWidth={3}
                pointerEvents="none"
              />
            </g>
          </g>
        );
      })}

      {([0, 1] as const).map((end) => {
        const point = end === 0 ? points[0] : points[lastIndex];
        const nodeId = end === 0 ? edge.a : edge.b;
        return (
          <g key={`end-${end}`} transform={`translate(${point[0]} ${point[1]})`}>
            <g className="pin-scale">
              <circle
                r={20}
                fill="transparent"
                style={{ cursor: "grab" }}
                onPointerDown={(event) => begin(event, { kind: "node", end, nodeId, points })}
                {...moves}
              />
              <circle
                r={10}
                fill="#ffffff"
                stroke={COLORS.accent}
                strokeWidth={3.5}
                pointerEvents="none"
              />
              <circle r={3.5} fill={COLORS.accent} pointerEvents="none" />
            </g>
          </g>
        );
      })}
    </g>
  );
}