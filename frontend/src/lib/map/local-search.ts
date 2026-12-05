import type { Snapshot } from "@/lib/map/types";

export type Place = {
  key: string;
  label: string;
  subtitle: string;
  nodeId: number;
  haystack: string;
};

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildPlaces(snapshot: Snapshot): Place[] {
  const places: Place[] = [];

  for (const building of snapshot.buildings) {
    if (building.entrance_node_id === null) continue;
    places.push({
      key: `building:${building.id}`,
      label: building.name,
      subtitle: "Building",
      nodeId: building.entrance_node_id,
      haystack: normalize([building.name, building.code, ...building.aliases].join(" ")),
    });
    for (const destination of building.destinations) {
      places.push({
        key: `destination:${destination.id}`,
        label: destination.name,
        subtitle: building.name,
        nodeId: building.entrance_node_id,
        haystack: normalize([destination.name, ...destination.aliases, building.name].join(" ")),
      });
    }
  }

  for (const node of snapshot.nodes) {
    if (node.kind !== "gate" || !node.name) continue;
    places.push({
      key: `gate:${node.id}`,
      label: node.name,
      subtitle: "Gate",
      nodeId: node.id,
      haystack: normalize(node.name),
    });
  }

  for (const feature of snapshot.features) {
    if (!feature.searchable || !feature.name || feature.access_node_id === null) continue;
    places.push({
      key: `feature:${feature.id}`,
      label: feature.name,
      subtitle: "Facility",
      nodeId: feature.access_node_id,
      haystack: normalize([feature.name, ...feature.aliases].join(" ")),
    });
  }

  return places;
}

export function searchPlaces(places: Place[], query: string, limit = 6): Place[] {
  const tokens = normalize(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return [];
  const matches: { score: number; place: Place }[] = [];
  for (const place of places) {
    if (!tokens.every((token) => place.haystack.includes(token))) continue;
    const prefix = place.haystack.startsWith(tokens[0]) ? 0 : 1;
    matches.push({ score: prefix + place.label.length / 1000, place });
  }
  matches.sort((a, b) => a.score - b.score);
  return matches.slice(0, limit).map((match) => match.place);
}