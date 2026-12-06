import type { Pt } from "@/lib/map/types";

export type Georef = {
  metersPerUnit: number;
  calibrated: boolean;
  origin: { lat: number; lng: number } | null;
  affine: [number, number, number, number, number, number] | null;
};

const METERS_PER_DEG_LAT = 110540;
const METERS_PER_DEG_LNG = 111320;
const DEFAULT_METERS_PER_UNIT = 1.5;

export function parseGeoref(raw: unknown): Georef {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scale =
    typeof value.meters_per_unit === "number" && value.meters_per_unit > 0
      ? value.meters_per_unit
      : DEFAULT_METERS_PER_UNIT;

  const rawOrigin = value.origin as { lat?: unknown; lng?: unknown } | undefined;
  const origin =
    rawOrigin && typeof rawOrigin.lat === "number" && typeof rawOrigin.lng === "number"
      ? { lat: rawOrigin.lat, lng: rawOrigin.lng }
      : null;

  const rawAffine = value.affine;
  const affine =
    Array.isArray(rawAffine) &&
    rawAffine.length === 6 &&
    rawAffine.every((entry) => typeof entry === "number")
      ? (rawAffine as Georef["affine"])
      : null;

  const calibrated = origin !== null && affine !== null;
  return {
    metersPerUnit: scale,
    calibrated,
    origin: calibrated ? origin : null,
    affine: calibrated ? affine : null,
  };
}

export function toMap(lat: number, lng: number, georef: Georef): Pt | null {
  if (!georef.origin || !georef.affine) return null;
  const east =
    (lng - georef.origin.lng) *
    METERS_PER_DEG_LNG *
    Math.cos((georef.origin.lat * Math.PI) / 180);
  const north = (lat - georef.origin.lat) * METERS_PER_DEG_LAT;
  const [a, b, c, d, e, f] = georef.affine;
  return [a * east + b * north + c, d * east + e * north + f];
}

export function insideCampus(point: Pt, width: number, height: number, margin: number): boolean {
  return (
    point[0] >= -margin &&
    point[1] >= -margin &&
    point[0] <= width + margin &&
    point[1] <= height + margin
  );
}

export function toGeo(point: Pt, georef: Georef): { lat: number; lng: number } | null {
  if (!georef.origin || !georef.affine) return null;
  const [a, b, c, d, e, f] = georef.affine;
  const determinant = a * e - b * d;
  if (Math.abs(determinant) < 1e-12) return null;
  const dx = point[0] - c;
  const dy = point[1] - f;
  const east = (e * dx - b * dy) / determinant;
  const north = (-d * dx + a * dy) / determinant;
  return {
    lat: georef.origin.lat + north / METERS_PER_DEG_LAT,
    lng:
      georef.origin.lng +
      east / (METERS_PER_DEG_LNG * Math.cos((georef.origin.lat * Math.PI) / 180)),
  };
}