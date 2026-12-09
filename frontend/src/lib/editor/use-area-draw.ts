"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { snapValue } from "@/lib/editor/geometry";
import type { Pt } from "@/lib/map/types";

type Options = {
  active: boolean;
  snap: boolean;
  currentScale: () => number;
  toWorld: (clientX: number, clientY: number) => [number, number];
  onFinish: (points: Pt[], layer: string) => void;
};

const EMPTY: Pt[] = [];

export function useAreaDraw({ active, snap, currentScale, toWorld, onFinish }: Options) {
  const [points, setPoints] = useState<Pt[]>([]);
  const [hover, setHover] = useState<Pt | null>(null);
  const [layer, setLayer] = useState("boundary");
  const pointsRef = useRef<Pt[]>([]);
  const frame = useRef(0);

  useEffect(() => {
    pointsRef.current = points;
  });

  useEffect(() => {
    if (active) return;
    const timer = window.setTimeout(() => {
      setPoints([]);
      setHover(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [active]);

  const clean = useCallback(
    (world: Pt): Pt => [snapValue(world[0], snap), snapValue(world[1], snap)],
    [snap],
  );

  const finish = useCallback(() => {
    const list = pointsRef.current;
    if (list.length < 3) return;
    onFinish(list, layer);
    setPoints([]);
    setHover(null);
  }, [onFinish, layer]);

  const add = useCallback(
    (world: Pt) => {
      const scale = currentScale();
      const point = clean(world);
      const list = pointsRef.current;
      const first = list[0];
      const last = list[list.length - 1];
      if (
        first &&
        list.length >= 3 &&
        Math.hypot(point[0] - first[0], point[1] - first[1]) < 14 / scale
      ) {
        finish();
        return;
      }
      if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < 6 / scale) {
        if (list.length >= 3) finish();
        return;
      }
      setPoints([...list, point]);
    },
    [clean, currentScale, finish],
  );

  const hoverAt = useCallback(
    (clientX: number, clientY: number) => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => setHover(clean(toWorld(clientX, clientY))));
    },
    [clean, toWorld],
  );

  const undo = useCallback(() => setPoints((list) => list.slice(0, -1)), []);

  const cancel = useCallback(() => {
    setPoints([]);
    setHover(null);
  }, []);

  return {
    points: active ? points : EMPTY,
    hover: active ? hover : null,
    layer,
    setLayer,
    add,
    hoverAt,
    undo,
    cancel,
    finish,
  };
}