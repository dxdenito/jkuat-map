"use client";

import { useReducedMotion } from "framer-motion";
import { useMemo } from "react";
import { Pin } from "@/components/map/pin";
import { linePath } from "@/lib/map/shapes";
import { COLORS } from "@/lib/map/style";
import type { Pt, Route } from "@/lib/map/types";

const DESTINATION_COLOR = "#d9534f";

type RouteLayerProps = {
  route: Route;
  activeStep: number;
  showStartRing: boolean;
};

export function RouteLayer({ route, activeStep, showStartRing }: RouteLayerProps) {
  const reduced = useReducedMotion();
  const d = useMemo(() => linePath(route.polyline), [route]);
  const seconds = Math.max(4, Math.min(18, route.distance / 40));
  const first = route.polyline[0];
  const last = route.polyline[route.polyline.length - 1];
  const nextStep = route.steps[activeStep + 1];
  const turn = nextStep && nextStep.maneuver !== "arrive" ? nextStep.point : null;

  return (
    <g pointerEvents="none">
      <path
        d={d}
        fill="none"
        stroke="#ffffff"
        strokeWidth={15}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={d}
        fill="none"
        stroke={COLORS.accent}
        strokeWidth={9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={d}
        className="route-flow"
        fill="none"
        stroke="#ffffff"
        strokeOpacity={0.9}
        strokeWidth={3.5}
        strokeDasharray="0.1 14"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {showStartRing && (
        <g transform={`translate(${first[0]} ${first[1]})`}>
          <g className="pin-scale">
            <circle r={9} fill="#ffffff" stroke={COLORS.accent} strokeWidth={4} />
          </g>
        </g>
      )}

      {turn && <TurnRing point={turn} />}

      <g transform={reduced ? `translate(${first[0]} ${first[1]})` : undefined}>
        {!reduced && (
          <animateMotion path={d} dur={`${seconds}s`} repeatCount="indefinite" rotate="auto" />
        )}
        <g className="pin-scale">
          <path
            d="M-9 -8L10 0L-9 8L-5 0Z"
            fill="#ffffff"
            stroke={COLORS.accent}
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        </g>
      </g>

      <Pin x={last[0]} y={last[1]} color={DESTINATION_COLOR} />
    </g>
  );
}

function TurnRing({ point }: { point: Pt }) {
  return (
    <g transform={`translate(${point[0]} ${point[1]})`}>
      <g className="pin-scale">
        <circle
          r={12}
          className="turn-ring"
          fill="rgba(255,255,255,0.9)"
          stroke={COLORS.accent}
          strokeWidth={3}
        />
      </g>
    </g>
  );
}

export function UserDot({ point, accuracyUnits }: { point: Pt; accuracyUnits: number }) {
  const radius = Math.min(accuracyUnits, 200);
  return (
    <g pointerEvents="none">
      {radius > 4 && (
        <circle
          cx={point[0]}
          cy={point[1]}
          r={radius}
          fill="rgba(37, 99, 235, 0.12)"
          stroke="rgba(37, 99, 235, 0.35)"
          strokeWidth={1.5}
        />
      )}
      <g transform={`translate(${point[0]} ${point[1]})`}>
        <g className="pin-scale">
          <circle r={16} fill="#2563eb" className="dot-halo" />
          <circle r={11} fill="#ffffff" filter="url(#pin-shadow)" />
          <circle r={7} fill="#2563eb" />
        </g>
      </g>
    </g>
  );
}