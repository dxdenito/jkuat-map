"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Layers, Maximize, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { cx } from "@/components/ui";
import { LAYERS, type LayerKey, type LayerState } from "@/lib/map/layers";

type Props = {
  layers: LayerState;
  onToggleLayer: (key: LayerKey) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
};

const buttonClass =
  "flex size-11 items-center justify-center rounded-2xl border border-line bg-surface/95 shadow-md backdrop-blur transition-colors hover:bg-brand-soft";

export function MapControls({ layers, onToggleLayer, onZoomIn, onZoomOut, onFit }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <div className="absolute right-3 top-[calc(env(safe-area-inset-top)+5rem)] z-20 flex flex-col gap-2 md:right-4">
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label="Map layers"
          aria-expanded={open}
          className={cx(buttonClass, open && "bg-brand-soft")}
        >
          <Layers className="size-[18px]" />
        </button>
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -4 }}
              transition={{ duration: 0.14 }}
              className="absolute right-14 top-0 w-60 origin-top-right rounded-2xl border border-line bg-surface p-2 shadow-xl"
            >
              {LAYERS.map((layer) => (
                <button
                  key={layer.key}
                  type="button"
                  onClick={() => onToggleLayer(layer.key)}
                  className="flex h-10 w-full items-center gap-3 rounded-xl px-2.5 text-left text-sm transition-colors hover:bg-brand-soft"
                >
                  <span
                    className={cx(
                      "flex size-5 shrink-0 items-center justify-center rounded-md border",
                      layers[layer.key]
                        ? "border-brand bg-brand text-on-brand"
                        : "border-line bg-surface",
                    )}
                  >
                    {layers[layer.key] && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                  {layer.label}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <button type="button" onClick={onZoomIn} aria-label="Zoom in" className={buttonClass}>
        <Plus className="size-[18px]" />
      </button>
      <button type="button" onClick={onZoomOut} aria-label="Zoom out" className={buttonClass}>
        <Minus className="size-[18px]" />
      </button>
      <button type="button" onClick={onFit} aria-label="Show the whole campus" className={buttonClass}>
        <Maximize className="size-[18px]" />
      </button>
    </div>
  );
}