import { useEffect, type RefObject } from "react";
import type { PreparedMap } from "@/lib/map/prepare";

type Box = { x1: number; y1: number; x2: number; y2: number };

const CHAR_WIDTH = 7;
const PADDING = 8;
const LABEL_ABOVE = 14;
const LABEL_BELOW = 5;
const CELL = 64;
const DELAY = 120;
const PIN_REACH = 17;
const TRANSFORM = /translate\(\s*(-?[\d.e+-]+)[ ,]\s*(-?[\d.e+-]+)\s*\)\s*scale\(\s*(-?[\d.e+-]+)\s*\)/i;

function overlaps(grid: Map<string, Box[]>, box: Box): boolean {
  for (let cx = Math.floor(box.x1 / CELL); cx <= Math.floor(box.x2 / CELL); cx++) {
    for (let cy = Math.floor(box.y1 / CELL); cy <= Math.floor(box.y2 / CELL); cy++) {
      const bucket = grid.get(`${cx}:${cy}`);
      if (!bucket) continue;
      for (const other of bucket) {
        if (box.x1 < other.x2 && box.x2 > other.x1 && box.y1 < other.y2 && box.y2 > other.y1) {
          return true;
        }
      }
    }
  }
  return false;
}

function occupy(grid: Map<string, Box[]>, box: Box): void {
  for (let cx = Math.floor(box.x1 / CELL); cx <= Math.floor(box.x2 / CELL); cx++) {
    for (let cy = Math.floor(box.y1 / CELL); cy <= Math.floor(box.y2 / CELL); cy++) {
      const key = `${cx}:${cy}`;
      const bucket = grid.get(key);
      if (bucket) bucket.push(box);
      else grid.set(key, [box]);
    }
  }
}

export function useLabelDeclutter(
  svgRef: RefObject<SVGSVGElement | null>,
  worldRef: RefObject<SVGGElement | null>,
  map: PreparedMap | null,
  enabled: boolean,
) {
  useEffect(() => {
    const svg = svgRef.current;
    const world = worldRef.current;
    if (!svg || !world || !map || !enabled) return;

    const items = map.labels
      .map((label) => {
        const bounds = map.targets.get(label.key)?.bounds;
        const weight = label.key.startsWith("building:") && bounds
          ? (bounds.maxX - bounds.minX) * (bounds.maxY - bounds.minY)
          : 1e12;
        return { label, weight };
      })
      .sort((a, b) => b.weight - a.weight);

    const elements = new Map<string, SVGGElement>();
    svg.querySelectorAll<SVGGElement>("[data-label]").forEach((element) => {
      elements.set(element.dataset.label ?? "", element);
    });

    const run = () => {
      const match = TRANSFORM.exec(world.getAttribute("transform") ?? "");
      if (!match) return;
      const tx = Number(match[1]);
      const ty = Number(match[2]);
      const k = Number(match[3]);
      const zoom = svg.dataset.zoom ?? "far";
      const grid = new Map<string, Box[]>();

      for (const marker of map.markers) {
        const x = marker.point[0] * k + tx;
        const y = marker.point[1] * k + ty;
        occupy(grid, { x1: x - PIN_REACH, y1: y - PIN_REACH, x2: x + PIN_REACH, y2: y + PIN_REACH });
      }

      for (const { label } of items) {
        const element = elements.get(label.key);
        if (!element) continue;
        const shownByZoom = label.level === "mid" ? zoom !== "far" : zoom === "near";
        if (!shownByZoom) {
          element.style.display = "";
          continue;
        }
        const width = label.text.length * CHAR_WIDTH + PADDING;
        const cx = label.point[0] * k + tx;
        const baseline = label.point[1] * k + ty + label.dy;
        const box: Box = {
          x1: cx - width / 2,
          y1: baseline - LABEL_ABOVE,
          x2: cx + width / 2,
          y2: baseline + LABEL_BELOW,
        };
        if (overlaps(grid, box)) {
          element.style.display = "none";
        } else {
          occupy(grid, box);
          element.style.display = "";
        }
      }
    };

    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, DELAY);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(world, { attributes: true, attributeFilter: ["transform"] });
    schedule();

    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      elements.forEach((element) => {
        element.style.display = "";
      });
    };
  }, [svgRef, worldRef, map, enabled]);
}