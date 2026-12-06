"use client";

import { useMemo } from "react";
import type { Snap } from "@/lib/editor/snapping";
import { circlePath, linePath } from "@/lib/map/shapes";
import { COLORS } from "@/lib/map/style";
import type { Pt, SnapshotNode } from "@/lib/map/types";

export type DrawPointState = {
  x: number;
  y: number;
  snap: { type: "node"; id: number } | { type: "edge" } | null;
};

type Props = {
  drawing: DrawPointState[];
  hover: { point: Pt; snap: Snap } | null;
  nodes: SnapshotNode[];
  showNodes: boolean;
};

export function DrawLayer({ drawing, hover, nodes, showNodes }: Props) {
  const nodeDots = useMemo(
    () =>
      showNodes ? nodes.map((node) => circlePath(node.point.coordinates, 4.5)).join("") : "",
    [nodes, showNodes],
  );

  const line: Pt[] = drawing.map((point) => [point.x, point.y]);
  if (hover && drawing.length > 0) line.push(hover.point);
  const d = line.length >= 2 ? linePath(line) : "";

  return (
    <g pointerEvents="none">
      {nodeDots && (
        <path d={nodeDots} fill="#ffffff" stroke={COLORS.accent} strokeWidth={1.8} />
      )}

      {d && (
        <>
          <path d={d} fill="none" stroke="#ffffff" strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" />
          <path
            d={d}
            fill="none"
            stroke={COLORS.accent}
            strokeWidth={7}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="12 9"
          />
        </>
      )}

      {drawing.map((point, index) => (
        <g key={index} transform={`translate(${point.x} ${point.y})`}>
          <g className="pin-scale">
            <circle
              r={point.snap ? 9 : 6}
              fill={point.snap ? COLORS.accent : "#ffffff"}
              stroke={point.snap ? "#ffffff" : COLORS.accent}
              strokeWidth={3}
            />
          </g>
        </g>
      ))}

      {hover && (
        <g transform={`translate(${hover.point[0]} ${hover.point[1]})`}>
          <g className="pin-scale">
            {hover.snap ? (
              <circle r={13} fill="rgba(31,157,106,0.18)" stroke={COLORS.accent} strokeWidth={3} />
            ) : (
              <circle r={4} fill={COLORS.accent} fillOpacity={0.5} />
            )}
          </g>
        </g>
      )}
    </g>
  );
}