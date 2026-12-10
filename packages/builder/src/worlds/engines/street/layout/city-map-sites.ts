// Where each place of a world on a real city's map stands: the building chosen for it in the add form, the city's anchor for it (a named landmark, open space or
// house number), an address in its description or, for a place the map cannot place by name, a free building of the
// right kind near its district. A society laid onto an area of the city (`mapArea`) binds inside that area only
// (city-map-area.ts).
import type { MapArea } from "@noopolis/model";
import type { CityPlace } from "../../../shared/layout/index.ts";
import { areaRing, districtShares, holdsRooms, insideArea, openGround, suits } from "./city-map-area.ts";
import type { CityMap, MapBuilding, MapCover } from "./city-map-data.ts";
import { lineIndex, ringArea, ringCentre } from "./city-map-plane.ts";
import type { City } from "./city-registry.ts";
import type { Point2 } from "./street-path-types.ts";

// A place on the map: the building it occupies, or the open ground (a square, a garden) it is.
export interface MapSite { place: CityPlace; building?: MapBuilding; cover?: MapCover; ring: Point2[] }

const homely = (b: MapBuilding): boolean => (b.use === "house" || b.use === "shop") && !b.outline && b.partOf === undefined && b.top > 3;
const civic = (b: MapBuilding): boolean => b.use !== "houseboat" && b.use !== "ruin" && b.use !== "works" && !b.outline &&
  b.partOf === undefined && b.top > 3 && ringArea(b.rings[0] ?? []) > 12;

// A building raised off the ground (a tower's setback section, a room over a passage) has no street door of its own.
const grounded = (map: CityMap, b: MapBuilding): boolean =>
  b.base - (map.hasTerrain ? map.groundOffset(b.centre[0], b.centre[1]) : 0) < 1;

export function mapSites(city: City, map: CityMap, places: Iterable<CityPlace>, descriptions: (place: CityPlace) => string,
  mapArea?: MapArea, chosen: (place: CityPlace) => number | undefined = () => undefined): Map<string, MapSite> {
  const sites = new Map<string, MapSite>(), taken = new Set<number>(), anchors = city.definition.anchors;
  // Inside the society's area, when it has one.
  const area = mapArea && areaRing(city, mapArea), within = (p: Point2): boolean => !area || insideArea(area, p);
  const streets = new Map<string, Point2[][]>();
  for (const way of map.ways) if (way.name) {
    const pieces = streets.get(way.name);
    if (pieces) pieces.push(way.points);
    else streets.set(way.name, [way.points]);
  }
  const canals = new Map<string, Point2[][]>();
  for (const canal of map.canals) if (canal.name) canals.set(canal.name, [...canals.get(canal.name) ?? [], canal.points]);
  const named = new Map<string, MapBuilding>(), covers = new Map<string, MapCover>();
  for (const b of map.buildings) if (b.name && !b.hidden && !named.has(b.name)) named.set(b.name, b);
  for (const c of map.cover) if (c.name && (!covers.has(c.name) || ringArea(c.rings[0] ?? []) > ringArea(covers.get(c.name)!.rings[0] ?? []))) covers.set(c.name, c);

  const claim = (place: CityPlace, building: MapBuilding): void => {
    if (!within(building.centre)) return;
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
    const water = canals.get(street), line = chain(water ?? pieces, city.numbering);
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
  // "Singel 140", "Oudezijds Voorburgwal 57" or "Unter den Linden 40" anywhere in a description.
  function addressIn(text: string): MapBuilding | undefined {
    for (const match of text.matchAll(/((?:\p{Lu}[\p{L}\p{N}'’.-]*\s(?:(?:den|der|des|de|van|von|am|an|auf|im|in|zu|zum|zur)\s)*)+?)(\d+)/gu)) {
      const words = match[1]!.trim().split(/\s+/);
      for (let i = 0; i < words.length; i++) {
        const street = words.slice(i).join(" ");
        if (streets.has(street)) return byAddress(street, Number(match[2]));
      }
    }
    return undefined;
  }

  const list = [...places];
  // A building chosen by hand comes first, while it stands free and inside the area.
  for (const place of list) {
    const building = map.buildings[chosen(place) ?? -1];
    const whole = building?.partOf !== undefined ? map.buildings[building.partOf] : building;
    if (whole && !whole.hidden && !taken.has(whole.index)) claim(place, whole);
  }
  for (const place of list) {
    if (sites.has(place.id)) continue;
    const anchor = anchors[place.id];
    if (anchor && "cover" in anchor) {
      const cover = covers.get(anchor.cover);
      if (cover && within(ringCentre(cover.rings[0] ?? []))) sites.set(place.id, { place, cover, ring: cover.rings[0] ?? [] });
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
  // Whatever is left settles near its district: its own places' middle, else (inside a society's area) the district's
  // share of that area, else the city's area of its id, else the city's quarters in the order districts are met.
  const districts = [...new Set(list.map((place) => place.district))];
  const shares = area && districtShares(map, area, districts, (b) => homely(b) || civic(b));
  const areas = city.areas.filter((candidate) => candidate.role === "district"), quarters = city.quarters;
  const settled = new Map<string, Point2>();
  for (const id of districts) {
    const own = list.map((place) => sites.get(place.id)).filter((site): site is MapSite => !!site && site.place.district === id);
    const named = areas.find((candidate) => candidate.id === id);
    settled.set(id, own.length ? ringCentre(own.map((site) => ringCentre(site.ring)))
      : shares?.get(id) ?? named?.at ?? quarters[settled.size % quarters.length]!);
  }
  const open = new Set<MapCover>([...sites.values()].flatMap((site) => site.cover ? [site.cover] : []));
  for (const place of list) {
    if (sites.has(place.id)) continue;
    const [x, z] = settled.get(place.district) ?? [0, 0];
    if (area && place.kind === "park") {
      const cover = openGround(map, area, [x, z], open);
      if (cover) {
        open.add(cover);
        sites.set(place.id, { place, cover, ring: cover.rings[0] ?? [] });
        continue;
      }
    }
    const kind = place.kind === "house" ? homely : civic, fits = (b: MapBuilding): boolean => kind(b) && grounded(map, b);
    // Inside an area a place takes the nearest free building of its own kind that holds its rooms, else any that holds
    // them, else any; a whole map keeps the nearest free building of its kind.
    const holds = (b: MapBuilding): boolean => fits(b) && within(b.centre) && holdsRooms(place, b);
    const passes = area ? [(b: MapBuilding): boolean => holds(b) && suits(place, b), holds, (b: MapBuilding): boolean => fits(b) && within(b.centre)] : [fits];
    for (const pass of passes)
      if (!sites.has(place.id)) for (let reach = 30; reach < 2000; reach *= 1.6) {
        const near = map.buildingsNear(x, z, reach).filter((b) => pass(b) && !taken.has(b.index))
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
