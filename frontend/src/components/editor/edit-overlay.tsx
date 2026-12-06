"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import {
  HANDLES,
  closeRing,
  handlePoint,
  openRing,
  reframe,
  resizeFrame,
  snapValue,
  type Frame,
  type HandleId,
} from "@/lib/editor/geometry";
import { boundsOf, buildingDetails, isRectLike, roundedPolygonPath } from "@/lib/map/shapes";
import { COLORS } from "@/lib/map/style";
import type { Pt } from "@/lib/map/types";

type Drag =
  | { kind: "move"; origin: Pt; frame: Frame; points: Pt[] }
  | { kind: "resize"; handle: HandleId; frame: Frame; points: Pt[] }
  | { kind: "rotate"; frame: Frame; points: Pt[] }
  | { kind: "vertex"; index: number; points: Pt[] };

type Props = {
  ring: Pt[];
  frame: Frame;
  mode: "transform" | "reshape";
  fill: string;
  stroke: string;
  snap: boolean;
  toWorld: (clientX: number, clientY: number) => [number, number];
  onDraft: (ring: Pt[], frame: Frame | null) => void;
  onCommit: (ring: Pt[], frame: Frame | null) => void;
  onCancel: () => void;
};

type PointerEventLike = ReactPointerEvent<SVGElement>;

const ROTATE_REACH = 30;

export function EditOverlay({
  ring,
  frame,
  mode,
  fill,
  stroke,
  snap,
  toWorld,
  onDraft,
  onCommit,
  onCancel,
}: Props) {
  const drag = useRef<Drag | null>(null);
  const last = useRef<{ ring: Pt[]; frame: Frame | null } | null>(null);

  const bounds = boundsOf(ring);
  const radius = Math.min(10, Math.min(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / 4);
  const outline = roundedPolygonPath(ring, radius);
  const details = isRectLike(ring, bounds) ? buildingDetails(bounds) : "";

  function snapPoint(point: Pt): Pt {
    return [snapValue(point[0], snap), snapValue(point[1], snap)];
  }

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
    let nextFrame: Frame | null = null;
    let points: Pt[];

    if (current.kind === "vertex") {
      const target = snapPoint(pointer);
      points = current.points.map((point, index) => (index === current.index ? target : point));
    } else {
      if (current.kind === "move") {
        nextFrame = {
          ...current.frame,
          cx: snapValue(current.frame.cx + pointer[0] - current.origin[0], snap),
          cy: snapValue(current.frame.cy + pointer[1] - current.origin[1], snap),
        };
      } else if (current.kind === "resize") {
        nextFrame = resizeFrame(current.frame, current.handle, snapPoint(pointer));
      } else {
        const raw =
          Math.atan2(pointer[1] - current.frame.cy, pointer[0] - current.frame.cx) + Math.PI / 2;
        const step = (5 * Math.PI) / 180;
        nextFrame = { ...current.frame, angle: snap ? Math.round(raw / step) * step : raw };
      }
      points = reframe(current.points, current.frame, nextFrame);
    }

    last.current = { ring: closeRing(points), frame: nextFrame };
    onDraft(last.current.ring, nextFrame);
  }

  function finish() {
    const result = last.current;
    drag.current = null;
    last.current = null;
    if (result) onCommit(result.ring, result.frame);
  }

  function cancel() {
    drag.current = null;
    last.current = null;
    onCancel();
  }

  const moves = { onPointerMove: update, onPointerUp: finish, onPointerCancel: cancel };

  function startMove(event: PointerEventLike) {
    begin(event, {
      kind: "move",
      origin: toWorld(event.clientX, event.clientY),
      frame,
      points: openRing(ring),
    });
  }

  const points = openRing(ring);
  const angleDegrees = (frame.angle * 180) / Math.PI;
  const top = handlePoint(frame, "n");

  return (
    <g>
      <path d={outline} fill={fill} stroke={COLORS.accent} strokeWidth={4} strokeLinejoin="round" />
      {details && (
        <path
          d={details}
          fill="none"
          stroke={stroke}
          strokeOpacity={0.55}
          strokeWidth={2}
          strokeLinecap="round"
          pointerEvents="none"
        />
      )}

      {mode === "transform" ? (
        <>
          <path
            d={outline}
            fill="transparent"
            style={{ cursor: "move" }}
            onPointerDown={startMove}
            {...moves}
          />

          <g transform={`translate(${top[0]} ${top[1]})`}>
            <g className="pin-scale">
              <g transform={`rotate(${angleDegrees})`}>
                <line y2={-ROTATE_REACH} stroke={COLORS.accent} strokeWidth={2} pointerEvents="none" />
                <circle
                  cy={-ROTATE_REACH}
                  r={18}
                  fill="transparent"
                  style={{ cursor: "grab" }}
                  onPointerDown={(event) => begin(event, { kind: "rotate", frame, points })}
                  {...moves}
                />
                <circle
                  cy={-ROTATE_REACH}
                  r={8}
                  fill="#ffffff"
                  stroke={COLORS.accent}
                  strokeWidth={2.5}
                  pointerEvents="none"
                />
              </g>
            </g>
          </g>

          {(Object.keys(HANDLES) as HandleId[]).map((handle) => {
            const position = handlePoint(frame, handle);
            return (
              <g key={handle} transform={`translate(${position[0]} ${position[1]})`}>
                <g className="pin-scale">
                  <circle
                    r={18}
                    fill="transparent"
                    style={{ cursor: "grab" }}
                    onPointerDown={(event) => begin(event, { kind: "resize", handle, frame, points })}
                    {...moves}
                  />
                  <rect
                    x={-6}
                    y={-6}
                    width={12}
                    height={12}
                    rx={3}
                    fill="#ffffff"
                    stroke={COLORS.accent}
                    strokeWidth={2.5}
                    pointerEvents="none"
                  />
                </g>
              </g>
            );
          })}
        </>
      ) : (
        <>
          {points.map((point, index) => {
            const next = points[(index + 1) % points.length];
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
          {points.map((point, index) => (
            <g key={`vertex-${index}`} transform={`translate(${point[0]} ${point[1]})`}>
              <g className="pin-scale">
                <circle
                  r={18}
                  fill="transparent"
                  style={{ cursor: "grab" }}
                  onPointerDown={(event) => begin(event, { kind: "vertex", index, points })}
                  onDoubleClick={() => {
                    if (points.length > 3) {
                      onCommit(closeRing(points.filter((_, i) => i !== index)), null);
                    }
                  }}
                  {...moves}
                />
                <circle
                  r={8}
                  fill={COLORS.accent}
                  stroke="#ffffff"
                  strokeWidth={3}
                  pointerEvents="none"
                />
              </g>
            </g>
          ))}
        </>
      )}
    </g>
  );
}