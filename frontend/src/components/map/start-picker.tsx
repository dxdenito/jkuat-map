"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { searchPlaces, type Place } from "@/lib/map/local-search";

export function StartPicker({
  places,
  onPick,
}: {
  places: Place[];
  onPick: (place: Place) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = useMemo(() => searchPlaces(places, query), [places, query]);

  return (
    <div className="mt-3">
      <div className="flex h-11 items-center gap-2 rounded-xl border border-line bg-bg px-3">
        <Search className="size-4 shrink-0 text-muted" />
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search for where you are"
          aria-label="Search for your starting place"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
      </div>
      {matches.length > 0 && (
        <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line">
          {matches.map((place) => (
            <li key={place.key}>
              <button
                type="button"
                onClick={() => onPick(place)}
                className="flex w-full flex-col px-3.5 py-2.5 text-left transition-colors hover:bg-brand-soft"
              >
                <span className="truncate text-sm font-medium">{place.label}</span>
                <span className="truncate text-xs text-muted">{place.subtitle}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {query.trim() !== "" && matches.length === 0 && (
        <p className="mt-2 text-sm text-muted">No matching places.</p>
      )}
    </div>
  );
}