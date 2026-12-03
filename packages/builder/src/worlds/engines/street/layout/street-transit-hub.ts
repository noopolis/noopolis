// A transit hub is one generic off-street place for a circulating service: a
// driveway loop from the city street, a bay where riders board and alight, a
// fan of stalls where the fleet parks outside service hours, and a hall that
// leads to the sidewalk. The simulation sees only lanes, one stop, stalls and
// hours; each skin decides how the place looks (a modern bus terminal here, a
// relay station with post coaches in a Roman skin later).
import { transitSize } from "./street-transit-fleet.ts";

export const SERVICE_HOURS = { from: "06:00", to: "23:00" } as const;
export const HUB_STOP = "bus/terminal";
const STALL_STEP = (25 * Math.PI) / 180;

export type HubPose = [number, number, number, number];

export interface HubParcel {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface TransitHub {
  id: string;
  name: string;
  stop: string;
  scale: number;
  lane: number;
  roadHalf: number;
  height: number;
  x: number;
  z: number;
  zA: number;
  zB: number;
  streetX: number;
  bay: HubPose;
  stalls: HubPose[];
  island: [number, number];
  walk: [number, number, number];
  hall: { from: number; to: number; z: number };
  cross: { z: number; from: number; to: number; walkX: number };
  left: number;
  boundsLeft: number;
  parcel: HubParcel;
  flanks: HubParcel[];
}

export interface HubCity {
  id: string;
  bounds: [number, number, number, number];
  frame?: [number, number, number, number] | undefined;
  hub?: TransitHub | null | undefined;
  regions?: unknown;
  authoredServices?: Record<string, { stops?: unknown; [key: string]: unknown }> | undefined;
  publicTransport?: { buses?: unknown } | undefined;
  blocks?: { x?: number; z?: number; width?: number; depth?: number }[];
  xs?: number[];
  zs?: number[];
  width?: number;
  depth?: number;
  gap?: number;
  streetWidth?: number;
}

const unique = (values: number[]): number[] => [...new Set(values)].sort((a, b) => a - b);
const services = (city: HubCity): { stops?: unknown }[] => Object.values(city.authoredServices || {});

function hasHubStop(line: { stops?: unknown }): boolean {
  return Array.isArray(line.stops) && line.stops.some(stop =>
    stop && typeof stop === "object" && "id" in stop && (stop as { id?: unknown }).id === HUB_STOP);
}

// Buses chosen in Session get a terminal, and so does an authored timetable
// that stops in one, such as a reopened export. A composed regional scene has
// none. Every architecture reserves the same ground.
export function wantsTransitHub(city: HubCity): boolean {
  if (city.regions) return false;
  const authored = services(city);
  if (authored.length) return authored.some(hasHubStop);
  return !!city.publicTransport?.buses;
}

// The hub sits west of the first column, on the band between the first two
// cross streets, which runs right beside the railway's western platforms.
export function transitHub(city: HubCity, metro: boolean): TransitHub | null {
  if (!wantsTransitHub(city)) return null;
  const tiles = metro
    ? (city.blocks ?? []).map(b => ({ x: b.x ?? 0, z: b.z ?? 0 }))
    : (city.zs ?? []).flatMap(z => (city.xs ?? []).map(x => ({ x, z })));
  const xs = unique(tiles.map(b => b.x)), zs = unique(tiles.map(b => b.z));
  const w = metro ? (city.blocks?.[0]?.width ?? 0) : (city.width ?? 0);
  const d = metro ? (city.blocks?.[0]?.depth ?? 0) : (city.depth ?? 0);
  const gap = metro ? (city.streetWidth ?? 0) : (city.gap ?? 0);
  const scale = metro ? 1 : 0.7;
  const lane = metro ? 0.79 : 0.47, roadHalf = gap * 0.43, height = metro ? 0.079 : 0.047;
  const [length = 0, width = 0] = transitSize("bus", scale);
  const southRoad = (z: number) => z + (d + gap) / 2;
  const northRoad = (z: number) => (!metro && z === zs[0] ? city.bounds[2] + 1.65 : z - (d + gap) / 2);
  const z0 = zs[0] ?? 0, z1 = zs[1] ?? z0;
  const zA = zs.length > 1 ? southRoad(z0) : northRoad(z0);
  const zB = zs.length > 1 ? southRoad(z1) : southRoad(z0);
  const streetX = (xs[0] ?? 0) - w / 2 - gap / 2, island = 4.6 * scale;
  const x = streetX - roadHalf - island - roadHalf, z = (zA + zB) / 2;
  // Northbound on the east lane, so a bus enters from the south and leaves north.
  const bay: HubPose = [x + lane, height, z, -Math.PI / 2];
  const radius = 2.08 * length, reach = radius + length / 2;
  const room = Math.abs(zB - zA) / 2 - roadHalf - width;
  const stalls: HubPose[] = [];
  for (let i = 0; i < 5; i++) {
    const turn = Math.PI + (i - 2) * STALL_STEP;
    if (Math.abs(Math.sin(turn)) * reach > room) continue;
    stalls.push([
      +(bay[0] + radius * Math.cos(turn)).toFixed(5),
      height,
      +(bay[2] + radius * Math.sin(turn)).toFixed(5),
      +Math.atan2(Math.sin(turn), Math.cos(turn)).toFixed(5),
    ]);
  }
  // The walk crosses to a sidewalk junction that already exists: the middle path
  // of a metropolis block, or a classic block's front sidewalk.
  const islandEast = streetX - roadHalf, walkX = x + roadHalf + 0.6 * scale;
  const cityWalk = (xs[0] ?? 0) - w / 2 + (metro ? 0.47 : 0.36), crossZ = metro ? z : z + 1.08;
  const left = bay[0] - reach - 1.2 * scale;
  const parcelEast = streetX - gap / 2;
  const parcelWidth = Math.max(0, parcelEast - left);
  const parcelCenterX = (left + parcelEast) / 2;
  const hubRowIndex = zs.length > 1 ? 1 : 0;
  const parcel: HubParcel = { x: parcelCenterX, z: zs[hubRowIndex] ?? z, width: parcelWidth, depth: d };
  const flanks: HubParcel[] = zs
    .filter((_, rowIndex) => rowIndex !== hubRowIndex)
    .map(rowZ => ({ x: parcelCenterX, z: rowZ, width: parcelWidth, depth: d }));
  const boundsLeft = left - Math.max(gap / 2, 1.65);
  return {
    id: "@hub/" + city.id, name: "Bus station", stop: HUB_STOP, scale, lane, roadHalf, height,
    x, z, zA, zB, streetX, bay, stalls, island: [x + roadHalf, islandEast],
    walk: [walkX, 0.321, z], hall: { from: walkX + 0.5 * scale, to: islandEast - 0.35 * scale, z: crossZ },
    cross: { z: crossZ, from: islandEast, to: cityWalk, walkX },
    left,
    boundsLeft,
    parcel,
    flanks,
  };
}

// The hub widens the city ground to the west before any paving is drawn. The
// modern skins build a bus terminal there; the Roman skin keeps the same ground
// free for a relay station with post coaches, which it does not draw yet.
export function installTransitHub(city: HubCity, metro: boolean, roman: boolean): TransitHub | null {
  const hub = transitHub(city, metro);
  if (hub) {
    city.frame = city.bounds;
    city.bounds = [Math.min(city.bounds[0], hub.boundsLeft), city.bounds[1], city.bounds[2], city.bounds[3]];
  }
  city.hub = roman ? null : hub;
  return city.hub;
}

const parcelInside = (parcel: HubParcel, [l, r, b, t]: [number, number, number, number]): boolean =>
  parcel.width > 0 && parcel.depth > 0 &&
  parcel.x - parcel.width / 2 >= l - 1e-6 && parcel.x + parcel.width / 2 <= r + 1e-6 &&
  parcel.z - parcel.depth / 2 >= b - 1e-6 && parcel.z + parcel.depth / 2 <= t + 1e-6;

export type PlottedCity = Pick<HubCity, "bounds" | "hub" | "blocks" | "xs" | "zs" | "width" | "depth">;

// Verifies every city block and any installed transit hub sit strictly on
// plotted city land inside bounds, with no unplotted western row gaps.
export function plottedLandGrounded(city: PlottedCity): boolean {
  const [l, r, b, t] = city.bounds;
  if (!(r > l && t > b)) return false;
  const metro = !city.xs?.length;
  const parcels: HubParcel[] = metro
    ? (city.blocks ?? []).map(block => ({
        x: block.x ?? 0, z: block.z ?? 0, width: block.width ?? 0, depth: block.depth ?? 0,
      }))
    : (city.zs ?? []).flatMap(z => (city.xs ?? []).map(x => ({
        x, z, width: city.width ?? 0, depth: city.depth ?? 0,
      })));
  if (!parcels.length || !parcels.every(parcel => parcelInside(parcel, city.bounds))) return false;
  const hub = city.hub;
  if (!hub) return true;
  if (!parcelInside(hub.parcel, city.bounds)) return false;
  if (!hub.flanks.every(flank => parcelInside(flank, city.bounds))) return false;
  const rowZs = unique(parcels.map(parcel => parcel.z));
  const coveredZs = [hub.parcel.z, ...hub.flanks.map(flank => flank.z)];
  if (!rowZs.every(rowZ => coveredZs.some(cz => Math.abs(cz - rowZ) < 1e-3))) return false;
  const [length = 0] = transitSize("bus", hub.scale);
  const pLeft = hub.parcel.x - hub.parcel.width / 2;
  const pRight = hub.parcel.x + hub.parcel.width / 2;
  const pNorth = hub.parcel.z - hub.parcel.depth / 2;
  const pSouth = hub.parcel.z + hub.parcel.depth / 2;
  if (hub.bay[0] < pLeft || hub.bay[0] > pRight || hub.bay[2] < pNorth || hub.bay[2] > pSouth) return false;
  return hub.stalls.every(stall =>
    stall[0] - length / 2 >= pLeft - 1e-6 && stall[0] + length / 2 <= pRight + 1e-6 &&
    stall[2] - length / 2 >= pNorth - 1e-6 && stall[2] + length / 2 <= pSouth + 1e-6);
}
