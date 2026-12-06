"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { snapValue } from "@/lib/editor/geometry";
import { COLORS } from "@/lib/map/style";
import type { Pt } from "@/lib/map/types";

type Props = {
  point: Pt;
  snap: boolean;
  toWorld: (clientX: number, clientY: number) => [number, number];
  onCommit: (point: Pt) => void;
};

type PointerEventLike = ReactPointerEvent<SVGElement>;

export function PointOverlay({ point, snap, toWorld, onCommit }: Props) {
  const [draft, setDraft] = useState<Pt | null>(null);
  const active = useRef(false);
  const last = useRef<Pt | null>(null);
  const shown = draft ?? point;

  function begin(event: PointerEventLike) {
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = true;
    last.current = null;
  }

  function update(event: PointerEventLike) {
    if (!active.current) return;
    const pointer = toWorld(event.clientX, event.clientY);
    const next: Pt = [snapValue(pointer[0], snap), snapValue(pointer[1], snap)];
    last.current = next;
    setDraft(next);
  }

  function finish() {
    active.current = false;
    const result = last.current;
    last.current = null;
    if (result) onCommit(result);
  }

  function cancel() {
    active.current = false;
    last.current = null;
    setDraft(null);
  }

  return (
    <g transform={`translate(${shown[0]} ${shown[1]})`}>
      <g className="pin-scale">
        <circle
          r={24}
          fill="transparent"
          style={{ cursor: "grab" }}
          onPointerDown={begin}
          onPointerMove={update}
          onPointerUp={finish}
          onPointerCancel={cancel}
        />
        <circle
          r={15}
          fill="rgba(31,157,106,0.12)"
          stroke={COLORS.accent}
          strokeWidth={3}
          pointerEvents="none"
        />
      </g>
    </g>
  );
}