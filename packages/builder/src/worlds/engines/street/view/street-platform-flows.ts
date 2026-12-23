// Named travellers transfer through a real carriage doorway. Platform and cabin share a single visible body.
import { inFootprint } from "../../../shared/layout/index.ts";
import { fleetPassengerSeats, type TrafficPose } from "../../../shared/three/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityMapLoaded, type CityMap, type MapCover } from "../layout/city-map-data.ts";
import { PLATFORM_OVER_TRACK, WALK_Y } from "../layout/city-map-levels.ts";
import { hbfPlatformY } from "../layout/berlin-hbf-tracks.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { drawScale, type StreetScene } from "../layout/street-scene.ts";
import { stationPlatforms } from "../three/berlin-hbf-platforms.ts";
import { carCount, carLength } from "../three/train-sets.ts";
import { doorPositions } from "../three/train-car-mesh.ts";
import { DOOR_TICKS, placedFleet } from "./street-transit-consists.ts";
import { platformAccess } from "./street-platform-access.ts";
import { platformRidePose, supportedApproach, timeRide, type PlatformAccess, type PlatformDoor, type PlatformRide } from "./street-platform-path.ts";

interface Exchange extends TrafficPose {
  boarding?: number; alighting?: number; dwellSince?: number; dwellUntil?: number; priorPassengers?: string[]; priorRailSeats?: (string | null)[];
  platformRiders?: { boarding: string[]; alighting: string[] }; recentExchanges?: Exchange[]; upcomingExchange?: Exchange;
}

type Platforms = readonly MapCover[];
export interface PlatformSide { edge: number; depth: number; sign: 1 | -1; cover: MapCover }

export function platformSide(platforms: Platforms, x: number, z: number, heading: number, start = .5): PlatformSide | undefined {
  const nx = -Math.sin(heading), nz = Math.cos(heading);
  let best: PlatformSide | undefined;
  for (const sign of [1, -1] as const) {
    let edge = -1, end = -1, cover: MapCover | undefined;
    for (let s = start; s <= start + 4; s += .05) {
      const px = x + nx*s*sign, pz = z + nz*s*sign;
      const inside = platforms.find(({ box: [l,r,n,f], rings }) => px >= l && px <= r && pz >= n && pz <= f && inFootprint([px,pz], rings));
      if (inside && edge < 0) { edge = s; cover = inside; }
      if (edge >= 0) { if (inside !== cover) break; end = s; }
    }
    if (cover && end-edge > .25 && (!best || edge < best.edge)) best = { edge, depth: end-edge, sign, cover };
  }
  return best;
}

interface Candidate { id: string; door: PlatformDoor; along: number; cross: number; level: number; facing: number }

function transferIds(pose: Exchange, boarding: boolean): Set<string> {
  const now = new Set((pose.railSeats ?? pose.passengers ?? []).filter((id): id is string => typeof id === "string"));
  const prior = pose.priorRailSeats ?? pose.priorPassengers;
  const old = prior && new Set(prior.filter((id): id is string => typeof id === "string"));
  if (old) return new Set(boarding ? [...now].filter(id => !old.has(id)) : [...old].filter(id => !now.has(id)));
  const recorded = pose.platformRiders?.[boarding ? "boarding" : "alighting"];
  if (recorded?.length) return new Set(recorded);
  // Older recordings did not retain the transition ids. A full initial load still identifies every boarder.
  return boarding && now.size === pose.boarding ? now : new Set();
}

export function platformRides(pose: Exchange, city: string, map: CityMap, platforms: Platforms, secondsPerTick: number): PlatformRide[] {
  const fleet = placedFleet(pose, city, map);
  if (!fleet?.set.leaves) return [];
  const { set, unit } = fleet, old = { ...pose, railSeats: pose.priorRailSeats, passengers: pose.priorPassengers ?? pose.platformRiders?.alighting ?? [] };
  const boarding = transferIds(pose, true), alighting = transferIds(pose, false);
  const rides: PlatformRide[] = [], reserved: PlatformAccess[] = [];
  const duration = Math.max(1, Number(pose.dwellUntil ?? Number(pose.dwellSince) + 2) - Number(pose.dwellSince)) * secondsPerTick;

  for (const car of fleet.cars) {
    const doors: PlatformDoor[] = [];
    for (const along of doorPositions(set, carLength(set, car.index))) {
      const x = car.at[0]! + along * unit * Math.cos(car.heading), z = car.at[2]! + along * unit * Math.sin(car.heading);
      const wall = set.width / 2, side = platformSide(platforms, x, z, car.heading, wall * unit);
      if (!side || side.edge/unit - wall > .65) continue;
      const ground = hbfPlatformY(side.cover) ?? cityRailElevation(map).platformYAt(side.cover) ?? (fleet.kind === "tram" ? WALK_Y : car.at[1]! + PLATFORM_OVER_TRACK);
      if (Math.abs(ground - car.at[1]! - set.floor*unit) > .55*unit) continue;
      doors.push({ origin: car.at, heading: car.heading, unit, along, wall, floor: set.floor,
        platform: (ground-car.at[1]!)/unit, sign: side.sign, edge: side.edge/unit, depth: side.depth/unit });
    }
    if (!doors.length) continue;
    const departures = new Map<PlatformDoor, number>();
    const carRides: PlatformRide[] = [];
    let last = 0;
    for (const entering of [false, true]) {
      const candidates = new Map<PlatformDoor, Candidate[]>();
      const ids = entering ? boarding : alighting;
      if (!ids.size) continue;
      for (const seat of fleetPassengerSeats(entering ? pose : old, car.index, carCount(set), car.mesh)) {
        if (!ids.has(seat.id) || Math.abs(seat.floor-set.floor) > .35) continue;
        const door = doors.reduce((a,b) => Math.abs(a.along-seat.along) < Math.abs(b.along-seat.along) ? a : b);
        const list = candidates.get(door) ?? [];
        list.push({ id: seat.id, along: seat.along, cross: seat.cross, level: seat.level, facing: seat.heading, door });
        candidates.set(door, list);
      }
      for (const [door, list] of candidates) {
        list.sort((a,b) => Math.abs(a.along-door.along) - Math.abs(b.along-door.along));
        let nextCrossing = 0;
        for (const [i,candidate] of (pose.railSeats ? list : list.slice(0,1)).entries()) {
          const variant = (car.index*7 + (door.along > 0 ? 3 : 0) + i*2) % 5;
          const ride: PlatformRide = { ...candidate, boarding: entering, start: variant*.09, lane: entering ? 1.85 : 1.05,
            approach: (entering ? 1.15+variant*.08 : 2.3+variant*.13) * (i%2 ? -1 : 1) * (1+Math.floor(i/2)*.55), pace: 1.32+variant*.045 };
          let time = timeRide(ride);
          const supported = (x: number, z: number) => platforms.some(({ box: [l,r,n,f], rings }) =>
            x >= l && x <= r && z >= n && z <= f && inFootprint([x,z], rings));
          if (!supportedApproach(ride, supported)) {
            ride.approach *= -1;
            time = timeRide(ride);
            if (!supportedApproach(ride, supported)) continue;
          }
          ride.start = Math.max(ride.start, nextCrossing - time.crosses);
          if (entering) ride.start = Math.max(ride.start, (departures.get(door) ?? 0) - time.clears);
          else departures.set(door, ride.start + time.clears + 1.20);
          nextCrossing = ride.start + time.crosses + .85;
          carRides.push(ride);
          last = Math.max(last, ride.start + time.end);
        }
      }
    }
    const opening = DOOR_TICKS*secondsPerTick;
    const rate = Math.max(1, last/Math.max(.1, duration - opening*2));
    for (const ride of carRides) {
      ride.secondsScale = rate; ride.start += opening*rate;
      rides.push(ride);
    }
  }
  if (map.city === "berlin") {
    const elevation = cityRailElevation(map);
    const stairDecks = platforms.filter(cover => {
      if (cover.rings.length < 2 || elevation.platformYAt(cover) === undefined) return false;
      const [left,right,near,far] = cover.box;
      return !elevation.inLandmarkDeck((left+right)/2,(near+far)/2);
    });
    for (const ride of rides) {
      const after = (ride.start + timeRide(ride).end)/(ride.secondsScale ?? 1);
      ride.access = platformAccess(ride, stairDecks, secondsPerTick, after, reserved, rides);
    }
  }
  return rides;
}

export function createPlatformFlows(city: Pick<StreetScene, "mapCity" | "mapArea" | "residentScale" | "bodyScale">) {
  const cache = new Map<string, { key: string; rides: PlatformRide[] }>();
  let platforms: Platforms | undefined;
  return (walkers: StreetPose[], vehicles: readonly TrafficPose[], tick: number, secondsPerTick: number) => {
    const flows: StreetPose[] = [], ids = new Set<string>();
    let observed: Set<string> | undefined;
    const frameVehicles = vehicles.map((body): TrafficPose => {
      const v: Exchange = body, walkingPassengers: string[] = [];
      if (!v.id || !city.mapCity || !cityMapLoaded(city.mapCity)) return v;
      const map = cityMapFor(city.mapCity, city.mapArea);
      platforms ??= stationPlatforms(map);
      for (const exchange of [v.upcomingExchange ?? v, ...(v.recentExchanges ?? [])]) {
        if (!exchange?.at || !Number.isFinite(exchange.dwellSince)) continue;
        const future = exchange === v.upcomingExchange, prior = !future && exchange !== v;
        const pose = prior || future ? { ...v, ...exchange, at: exchange.at.slice(0,3), heading: exchange.at[3] } : v;
        const slot = prior ? v.id + "/exit/" + String(exchange.stop) : v.id;
        const key = JSON.stringify([exchange.stop, exchange.dwellSince, exchange.dwellUntil, exchange.boarding, exchange.alighting,
          secondsPerTick, pose.at, pose.heading, pose.railSeats ?? pose.passengers, pose.priorRailSeats ?? pose.priorPassengers]);
        let item = cache.get(slot);
        if (item?.key !== key) {
          const rides = platformRides(pose, city.mapCity, map, platforms, secondsPerTick);
          item = { key, rides };
          if (rides.length) cache.set(slot, item);
        }
        const elapsed = (tick - Number(exchange.dwellSince))*secondsPerTick;
        for (const ride of item.rides) {
          if ((!ride.boarding && future) || (prior && ride.boarding) || ids.has(ride.id)) continue;
          if (prior && !ride.access) {
            observed ??= new Set(walkers.map(w => w.id));
            if (observed.has(ride.id)) continue;
          }
          const flow = platformRidePose(ride, elapsed, drawScale(city));
          if (!flow) continue;
          flows.push(flow); ids.add(flow.id); walkingPassengers.push(flow.id);
        }
      }
      return walkingPassengers.length ? { ...v, walkingPassengers } : v;
    });
    return { walkers: flows.length ? [...walkers.filter(w => !ids.has(w.id)), ...flows] : walkers, vehicles: frameVehicles };
  };
}
