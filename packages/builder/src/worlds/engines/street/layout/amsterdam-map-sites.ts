// Where each place of an Amsterdam world stands on the real map: a named landmark, a house number on a named street
// or, for a place the map cannot place by name, a free building of the right kind in its district's quarter.
import type { CityPlace } from "../../../shared/layout/city-layout-types.ts";
import type { AmsterdamMap, MapBuilding, MapCover } from "./amsterdam-map-data.ts";
import { projectOnLine, ringArea, ringCentre } from "./amsterdam-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

// A place on the map: the building it occupies, or the open ground (a square, a garden) it is.
export interface MapSite { place: CityPlace; building?: MapBuilding; cover?: MapCover; ring: Point2[] }

type Anchor = { building: string } | { cover: string } | { street: string; number: number };

// The Amsterdam reference society's places, at their real addresses or landmarks.
const anchors: Readonly<Record<string, Anchor>> = {
  "oude-kerk": { building: "Oude Kerk" },
  "cafe-t-mandje": { street: "Zeedijk", number: 63 },
  "zeedijk-press": { street: "Zeedijk", number: 40 },
  "warmoesstraat-care": { street: "Warmoesstraat", number: 100 },
  stadhuis: { building: "Koninklijk Paleis" },
  "gvb-dispatch": { street: "Prins Hendrikkade", number: 20 },
  "kalverstraat-market": { street: "Kalverstraat", number: 20 },
  "dam-square": { cover: "Dam" },
  "herengracht-bank": { street: "Herengracht", number: 300 },
  "keizersgracht-filmhuis": { street: "Keizersgracht", number: 320 },
  "reestraat-bakery": { street: "Reestraat", number: 10 },
  "prinsengracht-school": { street: "Prinsengracht", number: 300 },
  noordermarkt: { street: "Noordermarkt", number: 20 },
  "brouwersgracht-fietsen": { street: "Brouwersgracht", number: 100 },
  "jordaan-school": { street: "Elandsstraat", number: 40 },
  "karthuizer-hofje": { building: "Karthuizerhof" },
  "hortus-botanicus": { cover: "Hortus Botanicus" },
  "plantage-library": { street: "Plantage Middenlaan", number: 30 },
  "artis-hall": { building: "oude hoofdgebouw Artis" },
  "plantage-clinic": { street: "Plantage Middenlaan", number: 60 },
};

// The quarters a district with no address settles in, in the order districts are met.
const quarters: readonly Point2[] = [[-380, -120], [-200, 120], [130, -20], [-20, -120], [520, 300], [280, 180], [-120, 420], [150, 460]];

const homely = (b: MapBuilding): boolean => (b.use === "house" || b.use === "shop") && !b.outline && b.partOf === undefined && b.top > 3;
const civic = (b: MapBuilding): boolean => b.use !== "houseboat" && b.use !== "ruin" && b.use !== "works" && !b.outline &&
  b.partOf === undefined && b.top > 3 && ringArea(b.rings[0] ?? []) > 12;

export function mapSites(map: AmsterdamMap, places: Iterable<CityPlace>, descriptions: (place: CityPlace) => string): Map<string, MapSite> {
  const sites = new Map<string, MapSite>(), taken = new Set<number>();
  const streets = new Map<string, Point2[][]>();
  for (const way of map.ways) if (way.name) {
    const pieces = streets.get(way.name);
    if (pieces) pieces.push(way.points);
    else streets.set(way.name, [way.points]);
  }
  const canals = new Map<string, Point2[][]>();
  for (const canal of map.canals) if (canal.name) canals.set(canal.name, [...canals.get(canal.name) ?? [], canal.points]);
  const named = new Map<string, MapBuilding>(), covers = new Map<string, MapCover>();
  for (const b of map.buildings) if (b.name && !named.has(b.name)) named.set(b.name, b);
  for (const c of map.cover) if (c.name && (!covers.has(c.name) || ringArea(c.rings[0] ?? []) > ringArea(covers.get(c.name)!.rings[0] ?? []))) covers.set(c.name, c);

  const claim = (place: CityPlace, building: MapBuilding): void => {
    taken.add(building.index);
    for (const part of building.parts ?? []) taken.add(part);
    sites.set(place.id, { place, building, ring: building.rings[0] ?? [] });
  };

  // The buildings fronting a street, on the odd or the even side, in house-number order from the street's start.
  const fronting = new Map<string, MapBuilding[][]>();
  function frontage(street: string): MapBuilding[][] | undefined {
    const cached = fronting.get(street);
    if (cached) return cached;
    const pieces = streets.get(street);
    if (!pieces) return undefined;
    // A canal's two quays share its name: number along the water, the side telling odd from even.
    const water = canals.get(street), line = chain(water ?? pieces);
    const sides: [{ b: MapBuilding; at: number }[], { b: MapBuilding; at: number }[]] = [[], []];
    const [l, r, n, f] = line.reduce(([a, b, c, d], [x, z]) => [Math.min(a, x), Math.max(b, x), Math.min(c, z), Math.max(d, z)],
      [Infinity, -Infinity, Infinity, -Infinity]);
    const seen = new Set<MapBuilding>();
    for (const b of map.buildingsNear((l + r) / 2, (n + f) / 2, Math.max(r - l, f - n) / 2 + 12)) {
      if (seen.has(b) || !homely(b)) continue;
      seen.add(b);
      const hit = projectOnLine(b.centre, line);
      if (hit.distance > (water ? 40 : 30)) continue;
      // The facade, not the centre, meets the street: a canal house is deep but stands on the quay.
      const ring = b.rings[0] ?? [];
      if (!pieces.some((piece) => ring.some((p) => projectOnLine(p, piece).distance <= 7.5))) continue;
      const a = line[hit.segment]!, c = line[hit.segment + 1] ?? a;
      const side = (c[0] - a[0]) * (b.centre[1] - a[1]) - (c[1] - a[1]) * (b.centre[0] - a[0]) > 0 ? 1 : 0;
      sides[side].push({ b, at: hit.segment + hit.t });
    }
    const ordered = sides.map((list) => list.sort((p, q) => p.at - q.at).map(({ b }) => b));
    fronting.set(street, ordered);
    return ordered;
  }
  function byAddress(street: string, number: number): MapBuilding | undefined {
    const sides = frontage(street);
    const side = sides?.[number % 2 ? 0 : 1]?.length ? sides[number % 2 ? 0 : 1] : sides?.[number % 2 ? 1 : 0];
    if (!side?.length) return undefined;
    const wanted = Math.min(side.length - 1, Math.floor((number - 1) / 2));
    for (let step = 0; step < side.length; step++)
      for (const i of [wanted + step, wanted - step]) {
        const b = side[i];
        if (b && !taken.has(b.index)) return b;
      }
    return undefined;
  }
  // "Singel 140" or "Oudezijds Voorburgwal 57" anywhere in a description.
  function addressIn(text: string): MapBuilding | undefined {
    for (const match of text.matchAll(/((?:[A-Z][\w'’.-]*\s)+?)(\d+)/g)) {
      const words = match[1]!.trim().split(/\s+/);
      for (let i = 0; i < words.length; i++) {
        const street = words.slice(i).join(" ");
        if (streets.has(street)) return byAddress(street, Number(match[2]));
      }
    }
    return undefined;
  }

  const list = [...places];
  for (const place of list) {
    const anchor = anchors[place.id];
    if (anchor && "cover" in anchor) {
      const cover = covers.get(anchor.cover);
      if (cover) sites.set(place.id, { place, cover, ring: cover.rings[0] ?? [] });
      continue;
    }
    const building = !anchor ? named.get(place.name) : "building" in anchor ? named.get(anchor.building) : byAddress(anchor.street, anchor.number);
    if (building && !taken.has(building.index)) claim(place, building);
  }
  for (const place of list) {
    if (sites.has(place.id)) continue;
    const building = addressIn(descriptions(place));
    if (building) claim(place, building);
  }
  // Whatever is left settles near its district's quarter, its district placed by first appearance.
  const districts = [...new Set(list.map((place) => place.district))];
  const settled = new Map<string, Point2>();
  for (const id of districts) {
    const own = list.map((place) => sites.get(place.id)).filter((site): site is MapSite => !!site && site.place.district === id);
    settled.set(id, own.length ? ringCentre(own.map((site) => ringCentre(site.ring))) : quarters[settled.size % quarters.length]!);
  }
  for (const place of list) {
    if (sites.has(place.id)) continue;
    const [x, z] = settled.get(place.district) ?? quarters[0]!;
    const fits = place.kind === "house" ? homely : civic;
    for (let reach = 30; reach < 2000; reach *= 1.6) {
      const near = map.buildingsNear(x, z, reach).filter((b) => fits(b) && !taken.has(b.index))
        .sort((a, b) => Math.hypot(a.centre[0] - x, a.centre[1] - z) - Math.hypot(b.centre[0] - x, b.centre[1] - z) || a.index - b.index);
      if (near[0]) {
        claim(place, near[0]);
        break;
      }
    }
  }
  return sites;
}

/** The groups a transit line serves, by their centres: one per district, or, in a one-district world, up to four
 *  stretches of it along its longer side, so even a small world gets a line between two stops. */
export function stopGroups(sites: readonly MapSite[]): Map<string, Point2> {
  const byDistrict = new Map<string, Point2[]>();
  for (const site of sites) byDistrict.set(site.place.district, [...byDistrict.get(site.place.district) ?? [], ringCentre(site.ring)]);
  if (byDistrict.size > 1) return new Map([...byDistrict].map(([id, points]) => [id, ringCentre(points)]));
  const centres = sites.map((site) => ringCentre(site.ring));
  const spread = (axis: 0 | 1): number => Math.max(...centres.map((p) => p[axis])) - Math.min(...centres.map((p) => p[axis]));
  const axis = spread(0) >= spread(1) ? 0 : 1, sorted = [...centres].sort((a, b) => a[axis] - b[axis]);
  const parts = Math.min(4, sorted.length), groups = new Map<string, Point2>();
  for (let i = 0; i < parts; i++)
    groups.set("part-" + (i + 1), ringCentre(sorted.slice(Math.floor(i * sorted.length / parts), Math.floor((i + 1) * sorted.length / parts))));
  return groups;
}

// Where house numbers start: Amsterdam numbers its streets from the end nearest the IJ.
const numbering: Point2 = [0, -400];
const fromStart = (p: Point2): number => Math.hypot(p[0] - numbering[0], p[1] - numbering[1]);

// Street pieces joined end to end into one line from the end where its numbers start.
function chain(pieces: readonly Point2[][]): Point2[] {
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
