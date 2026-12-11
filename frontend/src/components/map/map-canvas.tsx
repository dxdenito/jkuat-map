"use client";

import { memo, type ReactNode, type RefObject } from "react";
import { Pin } from "@/components/map/pin";
import type { LayerState } from "@/lib/map/layers";
import type { PreparedMap } from "@/lib/map/prepare";
import { COLORS, SHAPES, WIDTHS } from "@/lib/map/style";

type StaticProps = {
  map: PreparedMap;
  layers: LayerState;
  hiddenId?: number | null;
  hiddenFeatureId?: number | null;
};

const StaticLayers = memo(function StaticLayers({
  map,
  layers,
  hiddenId,
  hiddenFeatureId,
}: StaticProps) {
  return (
    <>
      <path
        d={map.ground}
        fill={COLORS.ground}
        stroke={COLORS.groundEdge}
        strokeWidth={SHAPES.groundBorder}
        strokeLinejoin="miter"
      />

      {layers.green && (
        <g strokeLinejoin="miter">
          {map.gardens
            .filter((garden) => garden.id !== hiddenFeatureId)
            .map((garden) => (
              <path
                key={garden.id}
                d={garden.d}
                fill={COLORS.garden}
                stroke={COLORS.gardenEdge}
                strokeWidth={SHAPES.areaBorder}
              />
            ))}
          {map.waters
            .filter((water) => water.id !== hiddenFeatureId)
            .map((water) => (
              <path
                key={water.id}
                d={water.d}
                fill={COLORS.water}
                stroke={COLORS.waterEdge}
                strokeWidth={SHAPES.areaBorder}
              />
            ))}
        </g>
      )}

      {layers.recreation && (
        <g strokeLinejoin="miter" strokeLinecap="round">
          {map.recreation
            .filter((item) => item.id !== hiddenFeatureId)
            .map((item) => (
              <g key={item.id} data-target={item.targetKey ?? undefined}>
                <path
                  d={item.d}
                  fill={item.fill}
                  stroke={item.stroke}
                  strokeWidth={SHAPES.areaBorder}
                />
                <path
                  d={item.lines}
                  fill="none"
                  stroke="#ffffff"
                  strokeOpacity={0.75}
                  strokeWidth={2}
                  pointerEvents="none"
                />
              </g>
            ))}
        </g>
      )}

      {layers.parking && (
        <g strokeLinejoin="miter">
          {map.parking
            .filter((lot) => lot.id !== hiddenFeatureId)
            .map((lot) => (
              <g key={lot.id} data-target={lot.targetKey ?? undefined}>
                <path
                  d={lot.d}
                  fill={COLORS.parking}
                  stroke={COLORS.parkingEdge}
                  strokeWidth={SHAPES.areaBorder}
                />
                <text
                  x={lot.center[0]}
                  y={lot.center[1] + 9}
                  textAnchor="middle"
                  fontSize={26}
                  fontWeight={700}
                  fill={COLORS.parkingText}
                  pointerEvents="none"
                >
                  P
                </text>
              </g>
            ))}
        </g>
      )}

      {layers.roads && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={map.paths} stroke={COLORS.pathCasing} strokeWidth={WIDTHS.pathCasing} />
          <path d={map.roads} stroke={COLORS.roadCasing} strokeWidth={WIDTHS.roadCasing} />
          <path d={map.paths} stroke={COLORS.road} strokeWidth={WIDTHS.path} />
          <path d={map.roads} stroke={COLORS.road} strokeWidth={WIDTHS.road} />
          {map.restricted && (
            <path
              d={map.restricted}
              stroke={COLORS.restricted}
              strokeWidth={4}
              strokeDasharray="8 8"
            />
          )}
        </g>
      )}

      {layers.trees && (
        <path d={map.trees} fill={COLORS.tree} stroke={COLORS.treeRing} strokeWidth={3} />
      )}

      {layers.buildings &&
        map.buildings
          .filter((building) => building.id !== hiddenId)
          .map((building) => (
            <g key={building.id} data-target={`building:${building.id}`}>
              <path
                d={building.d}
                fill={building.fill}
                stroke={building.stroke}
                strokeWidth={SHAPES.buildingBorder}
                strokeLinejoin="miter"
              />
              {SHAPES.buildingDetails && building.details && (
                <path
                  d={building.details}
                  fill="none"
                  stroke={building.stroke}
                  strokeOpacity={0.55}
                  strokeWidth={2}
                  strokeLinecap="round"
                  pointerEvents="none"
                />
              )}
            </g>
          ))}

      {layers.markers &&
        map.markers.map((marker) => (
          <g key={marker.key} data-target={marker.key}>
            <Pin x={marker.point[0]} y={marker.point[1]} color={marker.color} />
          </g>
        ))}

      {layers.labels &&
        map.labels.map((label) => (
          <g
            key={label.key}
            data-label={label.key}
            className={label.level === "near" ? "lbl-near" : "lbl-mid"}
            transform={`translate(${label.point[0]} ${label.point[1]})`}
            pointerEvents="none"
          >
            <g className="pin-scale">
              <text className="lbl-text" y={label.dy}>
                {label.text}
              </text>
            </g>
          </g>
        ))}
    </>
  );
});

type CanvasProps = {
  map: PreparedMap;
  layers: LayerState;
  svgRef: RefObject<SVGSVGElement | null>;
  worldRef: RefObject<SVGGElement | null>;
  hiddenId?: number | null;
  hiddenFeatureId?: number | null;
  children?: ReactNode;
};

export function MapCanvas({
  map,
  layers,
  svgRef,
  worldRef,
  hiddenId,
  hiddenFeatureId,
  children,
}: CanvasProps) {
  return (
    <svg ref={svgRef} className="map-svg size-full" role="img" aria-label="Interactive campus map">
      <defs>
        <filter id="pin-shadow" x="-60%" y="-60%" width="220%" height="220%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#0b3d2a" floodOpacity="0.28" />
        </filter>
      </defs>
      <g ref={worldRef}>
        <StaticLayers
          map={map}
          layers={layers}
          hiddenId={hiddenId}
          hiddenFeatureId={hiddenFeatureId}
        />
        {children}
      </g>
    </svg>
  );
}