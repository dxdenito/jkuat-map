"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Briefcase, Building2, DoorOpen, MapPin, Search, X } from "lucide-react";
import { Logo, Spinner, cx } from "@/components/ui";
import { LAYER_LABELS } from "@/lib/map/style";
import type { SearchResult } from "@/lib/map/types";

const DEBOUNCE_MS = 220;

function subtitleOf(result: SearchResult): string {
  if (result.type === "destination") {
    return [result.building_name, result.floor].filter(Boolean).join(" · ");
  }
  if (result.type === "building") return "Building";
  if (result.type === "gate") return "Gate";
  return LAYER_LABELS[result.layer ?? "other"] ?? "Facility";
}

function iconOf(result: SearchResult) {
  if (result.type === "destination") return Briefcase;
  if (result.type === "building") return Building2;
  if (result.type === "gate") return DoorOpen;
  return MapPin;
}

export function SearchBox({ onSelect }: { onSelect: (result: SearchResult) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipNext = useRef(false);

  const trimmed = query.trim();
  const searching = trimmed.length >= 2;
  const visible = searching ? results : [];

  useEffect(() => {
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/v1/public/search?q=${encodeURIComponent(trimmed)}&limit=8`,
          { signal: controller.signal },
        );
        if (res.status === 429) {
          setResults([]);
          setNotice("Searching too fast. Please wait a moment.");
          return;
        }
        if (!res.ok) throw new Error("search failed");
        setResults((await res.json()) as SearchResult[]);
        setNotice(null);
        setActive(0);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setNotice("Search is unavailable right now.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  function pick(result: SearchResult) {
    skipNext.current = true;
    setQuery(result.name);
    setOpen(false);
    inputRef.current?.blur();
    onSelect(result);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && visible.length > 0) {
      event.preventDefault();
      setActive((current) => (current + 1) % visible.length);
    } else if (event.key === "ArrowUp" && visible.length > 0) {
      event.preventDefault();
      setActive((current) => (current - 1 + visible.length) % visible.length);
    } else if (event.key === "Enter" && visible[active]) {
      event.preventDefault();
      pick(visible[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  }

  function clear() {
    setQuery("");
    setResults([]);
    setNotice(null);
    inputRef.current?.focus();
  }

  const showPanel = open && searching;

  return (
    <div className="absolute left-3 right-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-30 md:left-4 md:right-auto md:w-[24rem]">
      <div className="flex h-12 items-center gap-3 rounded-2xl border border-line bg-surface/95 px-3 shadow-lg backdrop-blur">
        <Logo size={28} />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder="Search offices, buildings, facilities"
          aria-label="Search the campus"
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
        {loading && searching ? (
          <Spinner className="size-4 text-muted" />
        ) : query ? (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={clear}
            aria-label="Clear search"
            className="text-muted transition-colors hover:text-ink"
          >
            <X className="size-4" />
          </button>
        ) : (
          <Search className="size-4 text-muted" />
        )}
      </div>

      {showPanel && (
        <div className="mt-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
          {visible.length > 0 ? (
            <ul>
              {visible.map((result, index) => {
                const Icon = iconOf(result);
                return (
                  <li key={`${result.type}-${result.id}`}>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => pick(result)}
                      className={cx(
                        "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors",
                        index === active && "bg-brand-soft",
                      )}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                        <Icon className="size-[18px]" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{result.name}</span>
                        <span className="block truncate text-xs text-muted">
                          {subtitleOf(result)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            !loading && (
              <p className="px-4 py-5 text-sm text-muted">{notice ?? "No matches found."}</p>
            )
          )}
        </div>
      )}
    </div>
  );
}