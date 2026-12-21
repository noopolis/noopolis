// The red-light window rooms of a city's signature night windows, each where its city.json group maps one
// (`night.windows[].rooms`: an OpenStreetMap node and its position). A room takes the ground-floor bay of the facade the
// point stands at: the nearest wall of a house or shop that fronts one of the group's streets. The shader draws that
// bay as a red window door (facade-shader.ts), the backdrop builds the small room behind it (red-room-boxes.ts, near by
// red-room-furniture.ts), and a figure stands or sits in it after dusk (red-window-figures.ts). Nothing names a city.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { cityById } from "./city-registry.ts";
import { closestOnSegment, FRONT_REACH, frontsSegment, type Segment } from "./city-map-night-windows-geometry.ts";
import { RED_DOOR, redDoorHalf, takesRedDoor, wallBay, wallStyle } from "./facade-bays.ts";
import { pointInRing, ringArea } from "../../../shared/layout/index.ts";
import type { Point2 } from "./street-path-types.ts";

/** What the person in an open window does: stands in the doorway, leans on the frame, looks at a phone standing or on the
 * stool, fixes her hair at the mirror, knocks on the glass, chats through the door left ajar, or sets the curtain. */
export type WindowPose = "doorway" | "lean" | "phone" | "stool" | "mirror" | "knock" | "chat" | "curtain";
// Each pose and how often it shows, as press photographs of the windows show them.
const POSES: readonly (readonly [WindowPose, number])[] = [["doorway", 3], ["lean", 3], ["stool", 3], ["phone", 2], ["mirror", 2],
  ["chat", 2], ["knock", 1], ["curtain", 1]];
export const WINDOW_POSES: readonly WindowPose[] = POSES.map(([pose]) => pose);

export interface WindowRoom {
  // "win.<building>.<edge>.<column>": one room per bay.
  id: string;
  osm: number;
  building: number;
  edge: number;
  column: number;
  bay: number;
  // The bay's middle on the facade line, the outward normal and the wall's direction.
  x: number;
  z: number;
  nx: number;
  nz: number;
  ax: number;
  az: number;
  // The building's floor, the door's sill and head over the ground, and its half width.
  floor: number;
  sill: number;
  head: number;
  half: number;
  // The curtain drawn across the glass and the light turned down: no one shows.
  drawn: boolean;
  pose: WindowPose;
}

// How far a mapped point may stand from the wall it marks, in units (some 7 m: nodes sit inside the house behind it).
const REACH = 3;
// A wall that does not front one of the group's streets counts this much farther away.
const SIDE_PENALTY = 2.5;
// The share of rooms with the curtain drawn.
const DRAWN = 0.3;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The pose and curtain of a room, seeded by its id. */
export function roomMood(id: string): Pick<WindowRoom, "drawn" | "pose"> {
  let roll = hash(id + ":pose") * POSES.reduce((sum, [, weight]) => sum + weight, 0), pose = POSES[0]![0];
  for (const [each, weight] of POSES) if ((roll -= weight) < 0) { pose = each; break; }
  return { drawn: hash(id + ":drawn") < DRAWN, pose };
}

const segmentsOf = (map: CityMap, names: readonly string[]): Segment[] => map.ways
  .filter((way) => way.name && names.includes(way.name))
  .flatMap((way) => way.points.slice(1).map((point, i): Segment => [way.points[i]!, point]));

interface Wall { building: MapBuilding; edge: number; a: Point2; b: Point2; t: number }

// The wall a mapped point marks: the nearest edge of a house or shop that can hold a red door, a street front first.
function wallAt(map: CityMap, p: Point2, uses: ReadonlySet<string>, streets: readonly Segment[]): Wall | undefined {
  let best: Wall | undefined, score = Infinity;
  for (const building of map.buildingsNear(p[0], p[1], REACH + 1)) {
    if (!uses.has(building.use) || building.outline || building.hidden || !takesRedDoor(wallStyle(outlineOf(map, building)))) continue;
    const ring = building.rings[0] ?? [];
    for (let edge = 0; edge < ring.length; edge++) {
      const a = ring[edge]!, b = ring[(edge + 1) % ring.length]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.7) continue;
      const c = closestOnSegment(p, [a, b]), gap = Math.hypot(c[0] - p[0], c[1] - p[1]);
      if (gap > REACH) continue;
      const fronting = frontsSegment(a, b, streets, FRONT_REACH * 1.5);
      const value = gap + (fronting ? 0 : SIDE_PENALTY);
      if (value < score) [best, score] = [{ building, edge, a, b, t: Math.hypot(c[0] - a[0], c[1] - a[1]) / length }, value];
    }
  }
  return best;
}

const outlineOf = (map: CityMap, building: MapBuilding): MapBuilding =>
  building.partOf === undefined ? building : map.buildings[building.partOf] ?? building;

function roomOn(map: CityMap, wall: Wall, osm: number): WindowRoom {
  const { building, edge, a, b, t } = wall;
  const outline = outlineOf(map, building), ring = building.rings[0] ?? [];
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  const bay = wallBay(wallStyle(outline), length, Math.abs(ringArea(ring)));
  const count = Math.max(1, Math.round(length / bay));
  const column = Math.min(count - 1, Math.max(0, Math.floor(t * length / bay)));
  const ax = dx / length, az = dz / length, middle = (column + 0.5) * bay;
  // Outward, whichever way the footprint runs: the side the building is not on.
  const cx = a[0] + ax * middle, cz = a[1] + az * middle, out = pointInRing([cx - az * 0.05, cz + ax * 0.05], ring) ? 1 : -1;
  const floor = GROUND_Y + building.base, id = "win." + building.index + "." + edge + "." + column;
  return { id, osm, building: building.index, edge, column, bay, x: cx, z: cz, nx: az * out, nz: -ax * out, ax, az,
    floor, sill: floor + RED_DOOR.sill, head: floor + RED_DOOR.head, half: redDoorHalf(bay), ...roomMood(id) };
}

const cache = new WeakMap<CityMap, WindowRoom[]>();

/** Every mapped window room of the map, one per bay, in the order the city lists them; cached on the map. */
export function windowRooms(map: CityMap): WindowRoom[] {
  const hit = cache.get(map);
  if (hit) return hit;
  const city = cityById(map.city), rooms: WindowRoom[] = [], taken = new Set<string>();
  for (const group of city.definition.night.windows) {
    if (!group.rooms) continue;
    const uses = new Set(group.uses), streets = segmentsOf(map, group.streets);
    for (const { osm, at } of group.rooms) {
      const wall = wallAt(map, city.projection.point(at), uses, streets);
      if (!wall) continue;
      const room = roomOn(map, wall, osm);
      if (taken.has(room.id)) continue;
      taken.add(room.id);
      rooms.push(room);
    }
  }
  cache.set(map, rooms);
  return rooms;
}

/** Whether any of the city's night-window groups maps its rooms one by one. */
export const mapsWindowRooms = (map: CityMap): boolean => cityById(map.city).definition.night.windows.some((group) => !!group.rooms);

const byBuilding = new WeakMap<CityMap, Map<number, WindowRoom[]>>();

/** The map's window rooms by building index; cached on the map. */
export function windowRoomsByBuilding(map: CityMap): ReadonlyMap<number, readonly WindowRoom[]> {
  const hit = byBuilding.get(map);
  if (hit) return hit;
  const out = new Map<number, WindowRoom[]>();
  for (const room of windowRooms(map)) out.set(room.building, [...out.get(room.building) ?? [], room]);
  byBuilding.set(map, out);
  return out;
}

/** The red columns of a building's rooms, by edge. */
export function roomColumns(rooms: readonly WindowRoom[] | undefined): Map<number, Set<number>> | undefined {
  if (!rooms?.length) return undefined;
  const edges = new Map<number, Set<number>>();
  for (const room of rooms) edges.set(room.edge, (edges.get(room.edge) ?? new Set<number>()).add(room.column));
  return edges;
}
