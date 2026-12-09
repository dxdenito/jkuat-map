"use client";

import {
  Bus,
  Coffee,
  DoorOpen,
  Footprints,
  Landmark,
  MousePointer2,
  PenTool,
  Route,
  TreePine,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";
import {
  AREA_PRESETS,
  BUILDING_PRESETS,
  POINT_PRESETS,
  type Preset,
  type PresetIcon,
} from "@/lib/editor/presets";
import type { Tool } from "@/lib/editor/types";

type Props = {
  tool: Tool;
  armedId: string | null;
  hiddenOnMobile: boolean;
  onTool: (tool: Tool) => void;
  onArm: (preset: Preset | null) => void;
  onDrop: (preset: Preset, clientX: number, clientY: number) => void;
};

type Pending = {
  preset: Preset;
  startX: number;
  startY: number;
  pointerId: number;
  touch: boolean;
  moved: boolean;
};

const TOOLS: { id: Tool; label: string; icon: LucideIcon }[] = [
  { id: "select", label: "Select", icon: MousePointer2 },
  { id: "road", label: "Road", icon: Route },
  { id: "path", label: "Path", icon: Footprints },
  { id: "area", label: "Outline", icon: PenTool },
];

const ICONS: Record<PresetIcon, LucideIcon> = {
  tree: TreePine,
  bus: Bus,
  cafe: Coffee,
  landmark: Landmark,
  gate: DoorOpen,
};

function Glyph({ preset, size }: { preset: Preset; size: string }) {
  if (preset.kind === "point" || preset.kind === "gate") {
    const Icon = ICONS[preset.icon];
    return <Icon className={size} />;
  }
  const points = preset.unit.map(([x, y]) => `${x},${y}`).join(" ");
  return (
    <svg viewBox="-0.62 -0.62 1.24 1.24" className={size} aria-hidden="true">
      <polygon
        points={points}
        fill="currentColor"
        fillOpacity={0.16}
        stroke="currentColor"
        strokeWidth={0.07}
        strokeLinejoin="round"
      />
    </svg>
  );
}

const SECTIONS: { title: string; items: Preset[] }[] = [
  { title: "Buildings", items: BUILDING_PRESETS },
  { title: "Areas", items: AREA_PRESETS },
  { title: "Points", items: POINT_PRESETS },
];

export function Palette({ tool, armedId, hiddenOnMobile, onTool, onArm, onDrop }: Props) {
  const [drag, setDrag] = useState<{ preset: Preset; x: number; y: number } | null>(null);
  const pending = useRef<Pending | null>(null);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const current = pending.current;
      if (!current || event.pointerId !== current.pointerId || current.touch) return;
      if (
        !current.moved &&
        Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > 6
      ) {
        current.moved = true;
      }
      if (current.moved) setDrag({ preset: current.preset, x: event.clientX, y: event.clientY });
    };
    const onUp = (event: PointerEvent) => {
      const current = pending.current;
      if (!current || event.pointerId !== current.pointerId) return;
      pending.current = null;
      setDrag(null);
      if (current.moved) onDrop(current.preset, event.clientX, event.clientY);
      else onArm(armedId === current.preset.id ? null : current.preset);
    };
    const onCancel = () => {
      pending.current = null;
      setDrag(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [armedId, onArm, onDrop]);

  return (
    <>
      <div
        className={cx(
          "absolute bottom-3 left-3 right-3 z-20 flex items-center gap-2 overflow-x-auto rounded-2xl border border-line bg-surface/95 p-2 shadow-lg backdrop-blur md:bottom-auto md:right-auto md:top-20 md:max-h-[calc(100%-6rem)] md:w-[4.75rem] md:flex-col md:items-stretch md:overflow-y-auto",
          hiddenOnMobile && "max-md:hidden",
        )}
      >
        {TOOLS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onTool(id)}
            className={cx(
              "flex w-16 shrink-0 flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] transition-colors md:w-full",
              tool === id
                ? "border-brand bg-brand-soft text-brand"
                : "border-transparent text-muted hover:bg-brand-soft",
            )}
          >
            <Icon className="size-6" />
            {label}
          </button>
        ))}

        {SECTIONS.map((section) => (
          <div key={section.title} className="flex shrink-0 items-center gap-2 md:flex-col md:items-stretch">
            <span className="mx-1 h-10 w-px shrink-0 bg-line md:mx-0 md:h-px md:w-full" />
            <p className="hidden px-1 text-[10px] font-medium uppercase tracking-wide text-muted md:block">
              {section.title}
            </p>
            {section.items.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onPointerDown={(event) => {
                  pending.current = {
                    preset,
                    startX: event.clientX,
                    startY: event.clientY,
                    pointerId: event.pointerId,
                    touch: event.pointerType === "touch",
                    moved: false,
                  };
                }}
                className={cx(
                  "flex w-16 shrink-0 touch-none select-none flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] transition-colors md:w-full",
                  armedId === preset.id
                    ? "border-brand bg-brand-soft text-brand"
                    : "border-transparent text-muted hover:bg-brand-soft",
                )}
              >
                <Glyph preset={preset} size="size-6" />
                {preset.label}
              </button>
            ))}
          </div>
        ))}
      </div>

      {drag && (
        <div
          className="pointer-events-none fixed z-50 text-brand"
          style={{ left: drag.x, top: drag.y, transform: "translate(-50%, -50%)" }}
        >
          <Glyph preset={drag.preset} size="size-14" />
        </div>
      )}
    </>
  );
}