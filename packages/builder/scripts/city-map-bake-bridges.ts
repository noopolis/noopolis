// Enrich the clipped map without changing the indexes used by roofs, traffic and settlement.
// A bridge may be mapped as one outline, several parallel ways, and separate moving and fixed spans.
import { cityProjection } from "@noopolis/model";
import {
  decodeRuns, eachRingGroup, encodeRun, WAY_BRIDGE, type BridgeData, type BridgeSpan, type CityMapFile,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import { projectOnSegment } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { elementGeometry, type Element } from "./city-map-bake-elements.ts";
import { centroid, clipLine, pointInPolygon, signedArea, type P } from "./city-map-geometry.ts";
import { underground } from "./city-map-tags.ts";

const distance = (p: P, line: P[]): number =>
  Math.min(...line.slice(1).map((b, i) => projectOnSegment(p, line[i]!, b).distance));

// Match rings independent of winding and starting vertex. Both sets of points are on the baked map grid.
const key = (ring: P[]): string => [...new Set(ring.map(String))].sort().join(";");

// Only borrow an outline's width for a straight way centred between its edges. Side paths
// and lanes near the rim of a shared deck must keep their own widths.
function crossSection(a: P, b: P, middle: P, ring: P[]): [number, number] | undefined {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  if (length < 2) return undefined;
  const at = (offset: number): P => [middle[0] - dz * offset / length, middle[1] + dx * offset / length];
  const runs = clipLine([at(-12), at(12)], signedArea(ring) > 0 ? ring : [...ring].reverse());
  if (runs.length !== 1) return undefined;
  const [left, right] = runs[0]!;
  if (!left || !right) return undefined;
  const reach = (p: P): number => Math.hypot(p[0] - middle[0], p[1] - middle[1]);
  const width = reach(left) + reach(right);
  if (width > 6 || width < .6) return undefined;
  return [-Math.round(reach(left) * 100) / 100, Math.round(reach(right) * 100) / 100];
}

// OSM uses bascule for both buried and overhead counterweights. Keep the historical
// construction data on the mapped outline. Moving and fixed ways can share one outline.
const designs: Record<number, Pick<BridgeSpan, "overhead" | "paint" | "bowstring">> = {
  563515435: { overhead: "single", paint: "iron" },   // Aluminiumbrug
  889265362: { overhead: "single", paint: "yellow" }, // Nijlpaardenbrug
  901514627: { overhead: "single", paint: "split" },  // Pelikaanbrug
  901506663: { bowstring: true },                     // Mr. J.J. van der Veldebrug
};

export function bakeBridges(map: CityMapFile, elements: Element[]): BridgeData {
  const projection = cityProjection([map.origin[0]!, map.origin[1]!]);
  const { line, ring, closed } = elementGeometry(({ lat, lon }) => projection.point([lat, lon]));
  const sources = elements.filter(e => e.tags?.["bridge"] && e.tags["highway"] && e.geometry)
    .map(e => ({ points: line(e.geometry), tags: e.tags! }));
  const areas = elements.filter(e => e.tags?.["man_made"] === "bridge" && closed(e))
    .map(e => ({ id: e.id, points: ring(e.geometry), tags: e.tags! }));
  const spans = decodeRuns(map.ways.points).map((points, i) => ({ points, i }))
    .filter(({ points, i }) => (map.ways.flags[i]! & WAY_BRIDGE) && points.length > 1);
  const data: BridgeData = { ways: {}, hidden: [], piers: {} };
  for (const { points, i } of spans) {
    // At a clipped end only the portion inside the city has to coincide.
    const source = sources.find(s => points.every(p => distance(p, s.points) < .15));
    const a = points[0]!, b = points.at(-1)!;
    const middle: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const area = areas.find(s => pointInPolygon(middle, s.points));
    const edges = area && points.every(p => projectOnSegment(p, a, b).distance < .2)
      ? crossSection(a, b, middle, area.points) : undefined;
    const width = edges && !map.ways.width[i] && Math.abs(edges[0] + edges[1]) <= .45
      ? Math.round((edges[1] - edges[0]) * 100) / 100 : undefined;
    const tags = source?.tags, structure = tags?.["bridge:structure"] ?? area?.tags["bridge:structure"];
    const movable = tags?.["bridge:movable"] ?? (tags?.["bridge"] === "movable" ? area?.tags["bridge:movable"] ?? "yes" : undefined);
    const name = tags?.["bridge:name"] ?? area?.tags["name"];
    const surface = tags?.["highway"] === "cycleway" ? tags["surface"] : undefined;
    const design = area && designs[area.id];
    const id = area?.tags["wikidata"];
    const overhead = id === "Q1344400" || id === "Q43270481" ? "double" : id === "Q19884251" || movable === "drawbridge" ? "single" : design?.overhead;
    if (width || structure || movable || name || surface || map.ways.width[i]) data.ways[i] = {
      ...(width && { width }), ...(id === "Q1344400" && { festoon: true }),
      ...(surface && { surface }),
      ...(structure && { structure }), ...(movable && { movable }), ...(name && { name }), ...(movable && overhead && { overhead }),
      ...(movable && overhead && edges && { edges }), ...(movable && design?.paint && { paint: design.paint }),
      ...(!movable && design?.bowstring && { bowstring: true }),
    };
  }

  const footprints = new Map<string, number>();
  for (const [i, rings] of [...eachRingGroup(map.buildings.rings)].entries()) if (rings[0]) footprints.set(key(rings[0]), i);
  for (const e of elements) {
    const t = e.tags;
    if (!t || !closed(e)) continue;
    const support = t["bridge:support"];
    if (!support && !(t["building"] && (underground(t) || t["layer"] === "0" || t["amenity"] === "shelter"))) continue;
    const outline = ring(e.geometry), centre = centroid(outline);
    const building = footprints.get(key(outline));
    // Keep real bridge houses. Only lower storeys and transit shelters inside the deck were baked as houses.
    if (!support) {
      if (building === undefined) continue;
      const deck = areas.find(s => pointInPolygon(centre, s.points));
      if ((underground(t) && (deck || spans.some(s => distance(centre, s.points) < 1))) ||
          (deck?.tags["bridge"] === "viaduct" && (t["layer"] === "0" || t["amenity"] === "shelter")))
        data.hidden.push(building);
      continue;
    }
    const nearest = spans.map(s => ({ i: s.i, d: distance(centre, s.points) })).sort((a, b) => a.d - b.d)[0];
    if (!nearest || nearest.d > 5 || outline.length < 3) continue;
    if (building !== undefined) data.hidden.push(building);
    if (support === "pier" || support === "pivot_pier") encodeRun(outline, data.piers[nearest.i] ??= []);
  }
  data.hidden.sort((a, b) => a - b);
  return data;
}
