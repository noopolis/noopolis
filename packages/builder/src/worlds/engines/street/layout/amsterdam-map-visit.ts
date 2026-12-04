// Any building of the Amsterdam map opened for a look inside, the way a place opens: its floors laid out on its real
// footprint by the same footprint floor system (frame, storeys from its height, rooms cut from the outline) and
// furnished by what it is. Homes get flats, shops a shop floor with stock rooms above, offices offices, churches one
// tall nave, houseboats one small cabin floor, works a workshop or stores, stations a concourse (Centraal Station
// also its platform level). No one lives there: a visit is a view only and never reaches the simulation.
import { citySolids } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { earClip, inFootprint, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { planFootprint, storeysOf } from "../../../shared/layout/footprint-plan.ts";
import { frameBox } from "../../../shared/layout/place-frame.ts";
import type { AmsterdamMap, MapBuilding } from "./amsterdam-map-data.ts";
import { WALK_Y } from "./amsterdam-map-levels.ts";
import { pickMapBuilding, prismOf, type Vec3 } from "./amsterdam-map-pick.ts";
import { drawMapBuilding, eaveOf } from "./amsterdam-map-places.ts";
import { nearestOnRing } from "./amsterdam-map-plane.ts";
import { grandStation, STATIONSPLEIN, stationFixtures } from "./amsterdam-map-station.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetBuilding, StreetRoom } from "./street-scene.ts";

const PREFIX = "map/", BASE = .34;

export const mapBuildingId = (index: number): string => PREFIX + index;
export function mapBuildingIndex(id: string | null | undefined): number | undefined {
  if (!id?.startsWith(PREFIX)) return undefined;
  const index = Number(id.slice(PREFIX.length));
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}

// A building's walls and roof, as the view paints them.
export type ShellPaint = (b: MapBuilding) => [wall: Material, roof: Material];

export interface MapVisit {
  building: StreetBuilding;
  // The opened building's walls and roof, tagged with its id: what the cutaway lifts away floor by floor.
  shell: CitySolids;
}

export interface MapVisits {
  // The id of the building a view ray meets first, or null.
  pick(origin: Vec3, toward: Vec3): string | null;
  // What a building is called, for a tooltip.
  title(id: string): string | undefined;
  open(id: string): MapVisit | undefined;
}

/** The map's buildings, but for those in `skip` (the places), opened on demand. */
export function mapVisits(map: AmsterdamMap, skip: ReadonlySet<number>, paint: ShellPaint = plainPaint): MapVisits {
  const ruled = (b: MapBuilding): boolean => !!b.outline || skip.has(b.index) || (b.partOf !== undefined && skip.has(b.partOf));
  // A part opens as the whole it belongs to.
  const whole = (id: string): MapBuilding | undefined => {
    const b = map.buildings[mapBuildingIndex(id) ?? -1];
    return b?.partOf !== undefined ? map.buildings[b.partOf] : b;
  };
  return {
    pick(origin, toward) {
      const b = pickMapBuilding(map, origin, toward, ruled);
      return b ? mapBuildingId(b.partOf ?? b.index) : null;
    },
    title: (id) => { const b = whole(id); return b && nameOf(map, b); },
    open: (id) => { const b = whole(id); return b && visit(map, b, paint); },
  };
}

const plainPaint: ShellPaint = (b) => [b.use === "church" ? "#5b3a32" : "#7a3529", b.use === "church" ? "#3f4a4c" : "#3b3f45"];

const piecesOf = (map: AmsterdamMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((index) => map.buildings[index]!).filter(Boolean) : [b];

function nameOf(map: AmsterdamMap, b: MapBuilding): string {
  if (b.name) return b.name;
  const area = ringArea(b.rings[0] ?? []);
  switch (b.use) {
    case "house": return area < 40 ? "Canal house" : "Apartment block";
    case "shop": return "Shop";
    case "church": return "Church";
    case "civic": return "Office building";
    case "works": return area > 120 ? "Warehouse" : "Workshop";
    case "houseboat": return "Houseboat";
    case "station": return piecesOf(map, b).some((piece) => piece.name) ? "Station" : "Station building";
    default: return "Ruin";
  }
}

const room = (type: string, name: string, share?: number): StreetRoom => ({ type, name, people: [], ...(share && { share }) });

// One flat a floor, or more on a large floor: living room, kitchen, bedroom and bathroom in turn.
function flats(count: number): StreetRoom[] {
  const kinds: [string, string][] = [["living", "Living room"], ["kitchen", "Kitchen"], ["bedroom", "Bedroom"], ["bath", "Bathroom"]];
  return Array.from({ length: count }, (_, i) => room(...kinds[i % kinds.length]!));
}

interface Plan { floors: StreetRoom[][]; storeys?: number; rows?: 1 | 2; eave?: number; what: string }

// The floors a building gets for what it is, with how many rooms a floor holds from its area.
function planOf(b: MapBuilding, storeys: number, area: number): Plan {
  const perFloor = area < 10 ? 2 : area < 25 ? 3 : area < 60 ? 4 : Math.min(8, Math.round(area / 15));
  const each = (make: (floor: number) => StreetRoom[]): StreetRoom[][] => Array.from({ length: storeys }, (_, floor) => make(floor));
  switch (b.use) {
    case "house": return { floors: each(() => flats(perFloor)), what: "Flats" };
    case "shop": return {
      floors: each((floor) => floor === 0 ? [room("shop-floor", "Shop", 3), room("storage", "Stock room")]
        : floor === 1 ? [room("storage", "Stock room"), room("storage", "Stock room")] : flats(perFloor)),
      what: "A shop with stock rooms above",
    };
    case "civic": return {
      floors: each((floor) => floor === 0 ? [room("reception", "Reception"), room("spare-office", "Offices", 2), room("meeting", "Meeting room")]
        : [...Array.from({ length: Math.max(1, perFloor - 1) }, () => room("spare-office", "Offices")), room(floor % 2 ? "meeting" : "breakroom",
          floor % 2 ? "Meeting room" : "Break room")]),
      what: "Offices",
    };
    case "church": return { floors: [area < 20 ? [room("nave", "Nave")] : [room("nave", "Nave", 6), room("storage", "Sacristy")]], storeys: 1, rows: 1,
      what: "A church" };
    case "houseboat": return { floors: [[room("living", "Saloon"), room("bedroom", "Cabin")]], storeys: 1, what: "A houseboat" };
    case "works": return {
      floors: each((floor) => floor === 0 ? [room("workshop", "Workshop", 3), room("storage", "Stores")] : [room("storage", "Storage"), room("storage", "Storage")]),
      what: "A workshop and stores",
    };
    case "station": return grandStation(b) ? {
      floors: [[room("ticket-hall", "Ticket hall", 3), room("shop-floor", "Shops", 2), room("cafe", "Café"), room("waiting", "Waiting area", 2),
        room("passage", "West passage", 2), room("passage", "Middle passage", 2), room("passage", "East passage", 2), room("passage", "IJ passage", 2)], []],
      storeys: 2, rows: 1, eave: BASE + 5, what: "The station concourse and platforms",
    } : {
      floors: [area < 30 ? [room("ticket-hall", "Ticket hall"), room("waiting", "Waiting area")]
        : [room("ticket-hall", "Ticket hall", 2), room("waiting", "Waiting area"), room("cafe", "Kiosk")],
      ...storeys > 1 ? [[room("spare-office", "Station offices"), room("breakroom", "Staff room")]] : []],
      storeys: Math.min(2, storeys), what: "A station",
    };
    default: return { floors: [[room("storage", "Ruins")]], storeys: 1, what: "A ruin" };
  }
}

// Where the street door is: the middle of the longest outer wall with no neighbour against it.
function streetDoor(map: AmsterdamMap, b: MapBuilding, pieces: readonly MapBuilding[]): Point2 {
  const ring = b.rings[0] ?? [], own = new Set([b.index, ...pieces.map((piece) => piece.index)]);
  let best: Point2 = ring[0] ?? [0, 0], longest = -1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (length < 1e-6) continue;
    const mid: Point2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], nx = (c[1] - a[1]) / length, nz = -(c[0] - a[0]) / length;
    const out = inFootprint([mid[0] + nx * .2, mid[1] + nz * .2], b.rings) ? -1 : 1;
    const step: Point2 = [mid[0] + out * nx * .5, mid[1] + out * nz * .5];
    const free = !map.buildingsNear(step[0], step[1]).some((other) => !own.has(other.index) && !other.outline && inFootprint(step, other.rings));
    const score = length * (free ? 1 : .01);
    if (score > longest) [best, longest] = [mid, score];
  }
  return best;
}

function visit(map: AmsterdamMap, b: MapBuilding, paint: ShellPaint): MapVisit | undefined {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return undefined;
  const id = mapBuildingId(b.index), pieces = piecesOf(map, b), area = ringArea(outer);
  const top = b.use === "houseboat" ? prismOf(b)[1] : Math.max(...pieces.map((piece) => piece.top));
  const floor = b.use === "houseboat" ? prismOf(b)[0] + .04 : BASE + Math.min(...pieces.map((piece) => piece.base));
  const eave = b.use === "houseboat" ? top : Math.max(...pieces.map(eaveOf));
  const plan = planOf(b, storeysOf(floor, eave), area);
  const door = grandStation(b) ? nearestOnRing(STATIONSPLEIN, outer).at : streetDoor(map, b, pieces), kind = b.use === "house" || b.use === "houseboat" ? "house" : "office";
  const footprint = planFootprint({
    rings: b.rings, door, base: floor, eave: plan.eave ?? eave, kind,
    floors: plan.floors, spare: () => room("storage", "Storage"), ...(plan.storeys && { storeys: plan.storeys }), ...(plan.rows && { rows: plan.rows }),
  });
  const { frame } = footprint;
  if (b.use === "station" && grandStation(b)) frame.fixtures = stationFixtures(map, b, frame, footprint.floors[0] ?? []);
  const shell = citySolids();
  shell.tag(id);
  // Walls reach at least the top floor's ceiling, so no roof lies across a floor (a train shed under the platforms).
  const roofline = frame.levels.at(-1) ?? top, raised = (piece: MapBuilding): number => Math.max(piece.top, roofline + .1);
  if (b.parts?.length) drawParts(shell, b, pieces, raised, paint);
  else drawMapBuilding(shell, { ...b, top: b.use === "houseboat" ? top : raised(b) }, ...paint(b));
  const [l, r, n, f] = frameBox(frame), x = (l + r) / 2, z = (n + f) / 2;
  const name = nameOf(map, b);
  const building: StreetBuilding = {
    id, name, kind, use: b.use, members: [], plan: { floors: footprint.floors }, frame, district: "", x, z, side: 1, childSkin: null,
    shell: { width: r - l, depth: f - n, base: floor, height: Math.max(1, top - floor), first: 0, end: 0 },
    entrance: [door[0], WALK_Y, door[1]], anchor: [x, top + .4, z], unitSites: [], visit: plan.what,
  };
  return { building, shell };
}

// A building mapped in parts: each part's walls where they face out of the whole (not the walls between parts,
// which would stand across its floors), up to `top`, and its roof.
function drawParts(m: CitySolids, b: MapBuilding, pieces: readonly MapBuilding[], top: (piece: MapBuilding) => number, paint: ShellPaint): void {
  for (const piece of pieces) {
    const [wall, roof] = paint(piece), height = top(piece);
    for (const ring of piece.rings) ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (length < 1e-6) return;
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, nx = (c[1] - a[1]) / length * .15, nz = -(c[0] - a[0]) / length * .15;
      if (inFootprint([mx + nx, mz + nz], b.rings) && inFootprint([mx - nx, mz - nz], b.rings)) return;
      m.face([[a[0], piece.base, a[1]], [c[0], piece.base, c[1]], [c[0], height, c[1]], [a[0], height, a[1]]], wall);
    });
    for (const [p, q, r] of earClip(piece.rings[0] ?? [])) m.face([[p[0], height, p[1]], [q[0], height, q[1]], [r[0], height, r[1]]], roof);
  }
}
