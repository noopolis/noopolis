// House numbers along a city's named streets. The buildings fronting a street are numbered along it from the end
// nearest the city's `numbering` point, odd on one side and even on the other, so "Singel 140" finds a building
// (city-map-sites.ts) and a building finds its own "Pijlsteeg 7" (the add form's building list).
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { lineIndex, ringArea } from "./city-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

// A building a household or a shop can take: drawn, whole and tall enough to live in.
export const homely = (b: MapBuilding): boolean => (b.use === "house" || b.use === "shop") && !b.outline && !b.hidden
  && b.partOf === undefined && (b.rings[0]?.length ?? 0) >= 3 && ringArea(b.rings[0] ?? []) > 0 && (b.mapped ?? b.top) > 3;

export interface Address { street: string; number: number }

export interface StreetNumbers {
  // The named streets, each as its mapped pieces.
  readonly streets: ReadonlyMap<string, Point2[][]>;
  // The buildings fronting a street, on the odd and the even side, in house-number order.
  frontage(street: string): MapBuilding[][] | undefined;
  // The number a building has on a street, if it fronts it.
  numberOn(street: string, b: MapBuilding): number | undefined;
}

const numbered = new WeakMap<CityMap, StreetNumbers>();

/** The house numbers of a map's streets, worked out street by street as they are asked for. */
export function streetNumbers(map: CityMap, numbering: Point2): StreetNumbers {
  const known = numbered.get(map);
  if (known) return known;
  const streets = new Map<string, Point2[][]>();
  for (const way of map.ways) if (way.name) streets.set(way.name, [...streets.get(way.name) ?? [], way.points]);
  const canals = new Map<string, Point2[][]>();
  for (const canal of map.canals) if (canal.name) canals.set(canal.name, [...canals.get(canal.name) ?? [], canal.points]);
  const fronting = new Map<string, MapBuilding[][]>(), numbers = new Map<string, Map<number, number>>();
  function frontage(street: string): MapBuilding[][] | undefined {
    const cached = fronting.get(street);
    if (cached) return cached;
    const pieces = streets.get(street);
    if (!pieces) return undefined;
    // A canal's two quays share its name: number along the water, the side telling odd from even.
    const water = canals.get(street), line = chain(water ?? pieces, numbering);
    const sides: [{ b: MapBuilding; at: number }[], { b: MapBuilding; at: number }[]] = [[], []];
    const [l, r, n, f] = line.reduce(([a, b, c, d], [x, z]) => [Math.min(a, x), Math.max(b, x), Math.min(c, z), Math.max(d, z)],
      [Infinity, -Infinity, Infinity, -Infinity]);
    const seen = new Set<MapBuilding>(), along = lineIndex([line]), quay = lineIndex(pieces);
    for (const b of map.buildingsNear((l + r) / 2, (n + f) / 2, Math.max(r - l, f - n) / 2 + 12)) {
      if (seen.has(b) || !homely(b)) continue;
      seen.add(b);
      const hit = along.near(b.centre, water ? 40 : 30);
      if (!hit) continue;
      // The facade, not the centre, meets the street: a canal house is deep but stands on the quay.
      if (!(b.rings[0] ?? []).some((p) => quay.near(p, 7.5))) continue;
      const a = line[hit.segment]!, c = line[hit.segment + 1] ?? a;
      const side = (c[0] - a[0]) * (b.centre[1] - a[1]) - (c[1] - a[1]) * (b.centre[0] - a[0]) > 0 ? 1 : 0;
      sides[side].push({ b, at: hit.segment + hit.t });
    }
    const ordered = sides.map((list) => list.sort((p, q) => p.at - q.at).map(({ b }) => b));
    fronting.set(street, ordered);
    return ordered;
  }
  function numberOn(street: string, b: MapBuilding): number | undefined {
    let byIndex = numbers.get(street);
    if (!byIndex) {
      byIndex = new Map();
      // Odd numbers run along the first side, even along the second: 1, 3, 5 and 2, 4, 6.
      for (const [side, list] of (frontage(street) ?? []).entries()) list.forEach((each, i) => byIndex!.set(each.index, 2 * i + 1 + side));
      numbers.set(street, byIndex);
    }
    return byIndex.get(b.index);
  }
  const made = { streets, frontage, numberOn };
  numbered.set(map, made);
  return made;
}

// Street pieces joined end to end into one line from the end where its numbers start, the end nearest the city's
// `numbering` point (Amsterdam numbers its streets from the end nearest the IJ).
function chain(pieces: readonly Point2[][], numbering: Point2): Point2[] {
  const fromStart = (p: Point2): number => Math.hypot(p[0] - numbering[0], p[1] - numbering[1]);
  const left = pieces.map((piece) => [...piece]);
  const ends = left.flatMap((piece) => [piece[0]!, piece.at(-1)!]);
  let start = ends[0]!;
  for (const p of ends) if (fromStart(p) < fromStart(start)) start = p;
  const line: Point2[] = [];
  let at = start;
  while (left.length) {
    let best = 0, flip = false, gap = Infinity;
    left.forEach((piece, i) => {
      const a = Math.hypot(piece[0]![0] - at[0], piece[0]![1] - at[1]), b = Math.hypot(piece.at(-1)![0] - at[0], piece.at(-1)![1] - at[1]);
      if (a < gap) [best, flip, gap] = [i, false, a];
      if (b < gap) [best, flip, gap] = [i, true, b];
    });
    const [piece] = left.splice(best, 1);
    const points = flip ? piece!.reverse() : piece!;
    line.push(...points);
    at = points.at(-1)!;
  }
  return line;
}
