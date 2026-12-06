"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Image as ImageGlyph } from "lucide-react";
import { useRef, useState } from "react";
import { Spinner, cx } from "@/components/ui";

type Props = {
  hasImage: boolean;
  visible: boolean;
  opacity: number;
  busy: boolean;
  message: string | null;
  onVisible: (value: boolean) => void;
  onOpacity: (value: number) => void;
  onUpload: (file: File, resizeMap: boolean) => void;
  onRemove: () => void;
};

export function ReferenceControls({
  hasImage,
  visible,
  opacity,
  busy,
  message,
  onVisible,
  onOpacity,
  onUpload,
  onRemove,
}: Props) {
  const [open, setOpen] = useState(false);
  const [resize, setResize] = useState(true);
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="pointer-events-auto relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={cx(
          "flex h-11 items-center gap-2 rounded-2xl border px-3.5 text-sm shadow-lg backdrop-blur transition-colors",
          hasImage && visible
            ? "border-brand bg-brand-soft text-brand"
            : "border-line bg-surface/95 text-muted hover:bg-brand-soft",
        )}
      >
        <ImageGlyph className="size-4" />
        <span className="hidden sm:inline">Reference map</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 top-14 z-40 w-72 origin-top-right rounded-2xl border border-line bg-surface p-4 shadow-xl"
          >
            <p className="text-sm font-semibold">Reference map</p>
            <p className="mt-1 text-xs text-muted">
              Upload an image of your campus map and trace over it. Only editors see it.
            </p>

            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onUpload(file, resize);
                event.target.value = "";
              }}
            />

            {!hasImage && (
              <label className="mt-3 flex items-center gap-2 text-xs text-muted">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={resize}
                  onChange={(event) => setResize(event.target.checked)}
                />
                Match the map shape to this image
              </label>
            )}

            {hasImage && (
              <div className="mt-3 space-y-3">
                <label className="flex items-center justify-between text-sm">
                  Show on the map
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={visible}
                    onChange={(event) => onVisible(event.target.checked)}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 flex justify-between">
                    Opacity <span className="text-muted">{Math.round(opacity * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round(opacity * 100)}
                    onChange={(event) => onOpacity(Number(event.target.value) / 100)}
                    className="w-full accent-brand"
                  />
                </label>
              </div>
            )}

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => input.current?.click()}
                className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-brand text-sm font-medium text-on-brand transition-colors hover:bg-brand-strong disabled:opacity-60"
              >
                {busy && <Spinner />}
                {hasImage ? "Replace image" : "Choose image"}
              </button>
              {hasImage && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onRemove}
                  className="h-10 rounded-xl border border-line px-3 text-sm text-muted transition-colors hover:text-danger disabled:opacity-60"
                >
                  Remove
                </button>
              )}
            </div>

            {message && <p className="mt-3 text-xs text-danger">{message}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}