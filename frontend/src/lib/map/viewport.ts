import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import type { Bounds } from "@/lib/map/shapes";

export type Insets = { top: number; right: number; bottom: number; left: number };

export type FocusOptions = { spread?: number; minFactor?: number };

type View = { k: number; x: number; y: number };

type Options = {
  containerRef: RefObject<HTMLDivElement | null>;
  svgRef: RefObject<SVGSVGElement | null>;
  worldRef: RefObject<SVGGElement | null>;
  width: number;
  height: number;
  ready: boolean;
  onTap: (target: Element | null, client: { x: number; y: number }) => void;
};

const ZOOM_FAR = 1.6;
const ZOOM_MID = 3.2;
const MIN_FACTOR = 0.8;
const MAX_FACTOR = 12;
const TAP_DISTANCE = 6;
const TAP_TIME = 600;

type PointerHandler = (event: ReactPointerEvent<HTMLDivElement>) => void;

export function useViewport({
  containerRef,
  svgRef,
  worldRef,
  width,
  height,
  ready,
  onTap,
}: Options) {
  const view = useRef<View>({ k: 1, x: 0, y: 0 });
  const base = useRef(1);
  const size = useRef({ w: 0, h: 0 });
  const touched = useRef(false);
  const frame = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ moved: 0, startedAt: 0, target: null as Element | null });
  const tapRef = useRef(onTap);

  useEffect(() => {
    tapRef.current = onTap;
  });

  const apply = useCallback(() => {
    const world = worldRef.current;
    const svg = svgRef.current;
    if (!world || !svg) return;
    const { k, x, y } = view.current;
    world.setAttribute("transform", `translate(${x} ${y}) scale(${k})`);
    svg.style.setProperty("--k", String(k));
    const ratio = k / base.current;
    const level = ratio < ZOOM_FAR ? "far" : ratio < ZOOM_MID ? "mid" : "near";
    if (svg.dataset.zoom !== level) svg.dataset.zoom = level;
  }, [worldRef, svgRef]);

  const clampView = useCallback(() => {
    const { w, h } = size.current;
    const v = view.current;
    const margin = 0.3;
    v.x = Math.min(w * (1 - margin), Math.max(w * margin - width * v.k, v.x));
    v.y = Math.min(h * (1 - margin), Math.max(h * margin - height * v.k, v.y));
  }, [width, height]);

  const fitTarget = useCallback((): View | null => {
    const { w, h } = size.current;
    if (!w || !h) return null;
    const k = Math.min(w / width, h / height) * 0.94;
    base.current = k;
    return { k, x: (w - width * k) / 2, y: (h - height * k) / 2 };
  }, [width, height]);

  const limitK = useCallback(
    (k: number) => Math.min(base.current * MAX_FACTOR, Math.max(base.current * MIN_FACTOR, k)),
    [],
  );

  const zoomAt = useCallback(
    (px: number, py: number, factor: number) => {
      const v = view.current;
      const k = limitK(v.k * factor);
      const ratio = k / v.k;
      v.x = px - (px - v.x) * ratio;
      v.y = py - (py - v.y) * ratio;
      v.k = k;
      clampView();
      apply();
    },
    [apply, clampView, limitK],
  );

  const animateTo = useCallback(
    (target: View, duration = 480) => {
      cancelAnimationFrame(frame.current);
      const from = { ...view.current };
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        view.current = {
          k: from.k + (target.k - from.k) * eased,
          x: from.x + (target.x - from.x) * eased,
          y: from.y + (target.y - from.y) * eased,
        };
        apply();
        if (t < 1) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    },
    [apply],
  );

  useLayoutEffect(() => {
    if (!ready) return;
    const element = containerRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      size.current = { w: rect.width, h: rect.height };
      const target = fitTarget();
      if (!target) return;
      if (!touched.current) view.current = target;
      else clampView();
      apply();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ready, containerRef, fitTarget, clampView, apply]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element || !ready) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      cancelAnimationFrame(frame.current);
      touched.current = true;
      const rect = element.getBoundingClientRect();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      zoomAt(event.clientX - rect.left, event.clientY - rect.top, Math.exp(-delta * 0.0015));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [containerRef, ready, zoomAt]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onPointerDown = useCallback<PointerHandler>((event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    cancelAnimationFrame(frame.current);
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      gesture.current = {
        moved: 0,
        startedAt: performance.now(),
        target: event.target as Element,
      };
    } else {
      gesture.current.moved = TAP_DISTANCE + 1;
    }
  }, []);

  const onPointerMove = useCallback<PointerHandler>(
    (event) => {
      const previous = pointers.current.get(event.pointerId);
      if (!previous) return;
      const current = { x: event.clientX, y: event.clientY };

      if (pointers.current.size === 1) {
        const dx = current.x - previous.x;
        const dy = current.y - previous.y;
        gesture.current.moved += Math.hypot(dx, dy);
        if (gesture.current.moved > TAP_DISTANCE) {
          touched.current = true;
          view.current.x += dx;
          view.current.y += dy;
          clampView();
          apply();
        }
      } else if (pointers.current.size === 2) {
        const rect = event.currentTarget.getBoundingClientRect();
        let other = previous;
        for (const [id, value] of pointers.current) {
          if (id !== event.pointerId) other = value;
        }
        const before = Math.hypot(previous.x - other.x, previous.y - other.y);
        const after = Math.hypot(current.x - other.x, current.y - other.y);
        const midBefore = { x: (previous.x + other.x) / 2, y: (previous.y + other.y) / 2 };
        const midAfter = { x: (current.x + other.x) / 2, y: (current.y + other.y) / 2 };
        touched.current = true;
        view.current.x += midAfter.x - midBefore.x;
        view.current.y += midAfter.y - midBefore.y;
        if (before > 0) {
          zoomAt(midAfter.x - rect.left, midAfter.y - rect.top, after / before);
        } else {
          clampView();
          apply();
        }
      }
      pointers.current.set(event.pointerId, current);
    },
    [apply, clampView, zoomAt],
  );

  const onPointerUp = useCallback<PointerHandler>((event) => {
    const count = pointers.current.size;
    pointers.current.delete(event.pointerId);
    if (
      count === 1 &&
      gesture.current.moved <= TAP_DISTANCE &&
      performance.now() - gesture.current.startedAt < TAP_TIME
    ) {
      tapRef.current(gesture.current.target, { x: event.clientX, y: event.clientY });
    }
  }, []);

  const onPointerCancel = useCallback<PointerHandler>((event) => {
    pointers.current.delete(event.pointerId);
  }, []);

  const zoomBy = useCallback(
    (factor: number) => {
      const { w, h } = size.current;
      const v = view.current;
      const k = limitK(v.k * factor);
      const ratio = k / v.k;
      touched.current = true;
      animateTo(
        { k, x: w / 2 - (w / 2 - v.x) * ratio, y: h / 2 - (h / 2 - v.y) * ratio },
        260,
      );
    },
    [animateTo, limitK],
  );

  const fit = useCallback(() => {
    const target = fitTarget();
    if (!target) return;
    touched.current = false;
    animateTo(target);
  }, [fitTarget, animateTo]);

  const focus = useCallback(
    (bounds: Bounds, insets: Insets, options: FocusOptions = {}) => {
      const { spread = 2.4, minFactor = 2.2 } = options;
      const { w, h } = size.current;
      const availW = Math.max(120, w - insets.left - insets.right);
      const availH = Math.max(120, h - insets.top - insets.bottom);
      const bw = Math.max(bounds.maxX - bounds.minX, 40);
      const bh = Math.max(bounds.maxY - bounds.minY, 40);
      const wanted = Math.min(availW / (bw * spread), availH / (bh * spread));
      const k = limitK(Math.max(base.current * minFactor, wanted));
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      touched.current = true;
      animateTo({
        k,
        x: insets.left + availW / 2 - cx * k,
        y: insets.top + availH / 2 - cy * k,
      });
    },
    [animateTo, limitK],
  );

  const toWorld = useCallback(
    (clientX: number, clientY: number): [number, number] => {
      const element = containerRef.current;
      const rect = element ? element.getBoundingClientRect() : { left: 0, top: 0 };
      const v = view.current;
      return [(clientX - rect.left - v.x) / v.k, (clientY - rect.top - v.y) / v.k];
    },
    [containerRef],
  );

  const handlers = useMemo(
    () => ({ onPointerDown, onPointerMove, onPointerUp, onPointerCancel }),
    [onPointerDown, onPointerMove, onPointerUp, onPointerCancel],
  );

  return useMemo(
    () => ({ handlers, zoomBy, fit, focus, toWorld }),
    [handlers, zoomBy, fit, focus, toWorld],
  );
}