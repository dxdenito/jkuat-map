"use client";

import { linePath } from "@/lib/map/shapes";
import { COLORS } from "@/lib/map/style";
import type { Pt } from "@/lib/map/types";

export function AreaDrawLayer({ points, hover }: { points: Pt[]; hover: Pt | null }) {
  if (points.length === 0) return null;
  const trail: Pt[] = hover ? [...points, hover] : points;
  const outline = trail.length >= 2 ? linePath(trail) : "";
  const shape = points.length >= 3 ? `${linePath(points)}Z` : "";
  const closing = points.length >= 3 && hover ? linePath([hover, points[0]]) : "";

  return (
    <g pointerEvents="none">
      {shape && <path d={shape} fill="rgba(31, 157, 106, 0.12)" />}
      {closing && (
        <path
          d={closing}
          fill="none"
          stroke={COLORS.accent}
          strokeOpacity={0.45}
          strokeWidth={3}
          strokeDasharray="6 8"
          strokeLinecap="round"
        />
      )}
      {outline && (
        <>
          <path
            d={outline}
            fill="none"
            stroke="#ffffff"
            strokeWidth={9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={outline}
            fill="none"
            stroke={COLORS.accent}
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="10 7"
          />
        </>
      )}
      {points.map((point, index) => (
        <g key={index} transform={`translate(${point[0]} ${point[1]})`}>
          <g className="pin-scale">
            <circle
              r={index === 0 && points.length >= 3 ? 11 : 6}
              fill={index === 0 ? COLORS.accent : "#ffffff"}
              stroke={index === 0 ? "#ffffff" : COLORS.accent}
              strokeWidth={3}
            />
          </g>
        </g>
      ))}
      {hover && (
        <g transform={`translate(${hover[0]} ${hover[1]})`}>
          <g className="pin-scale">
            <circle r={4} fill={COLORS.accent} fillOpacity={0.5} />
          </g>
        </g>
      )}
    </g>
  );
}