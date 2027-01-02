// Named travellers transfer through a real carriage doorway. Platform and cabin share a single visible body.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { StationWindow } from "./street-station-window.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import { fleetPassengerSeats, type TrafficPose } from "../../../shared/three/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityMapLoaded, type CityMap, type MapCover } from "../layout/city-map-data.ts";
import { PLATFORM_OVER_TRACK, WALK_Y } from "../layout/city-map-levels.ts";
import { hbfPlatformY } from "../layout/berlin-hbf-tracks.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { birHakeimFlight, birHakeimRiderReach, BIR_HAKEIM_PLAN, onBirHakeimPlatform } from "../layout/paris-bir-hakeim-plan.ts";
import { BIR_HAKEIM_PLATFORM_LIP_M, BIR_HAKEIM_TRACK_OFFSET_M, worldToBirHakeimLocal, type BirHakeimTrackFrame } from "../layout/paris-bir-hakeim-track.ts";
import { drawScale, type StreetScene } from "../layout/street-scene.ts";
import { stationPlatforms } from "../three/berlin-hbf-platforms.ts";
import { transitSetOf } from "../three/transit-sets.ts";
import { carCount, carLength, setLength } from "../three/train-sets.ts";
import { birHakeimHall } from "../three/station-place-paris.ts";
import { doorPositions } from "../three/train-car-mesh.ts";
import { DOOR_TICKS, placedFleet } from "./street-transit-consists.ts";
import { mappedFlights, platformAccess, type PlatformFlight } from "./street-platform-access.ts";
import { DOOR_REACH_M, platformSide } from "./street-platform-side.ts";
import { platformRidePose, rideBox, supportedApproach, timeRide, type PlatformAccess, type PlatformDoor, type PlatformRide } from "./street-platform-path.ts";

interface Exchange extends TrafficPose {
  boarding?: number; alighting?: number; dwellSince?: number; dwellUntil?: number; priorPassengers?: string[]; priorRailSeats?: (string | null)[];
  platformRiders?: { boarding: string[]; alighting: string[] }; recentExchanges?: Exchange[]; upcomingExchange?: Exchange;
}

type Platforms = readonly MapCover[];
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

// The authored hall a train stands in, if any.
function hallOf(pose: TrafficPose, map: CityMap): BirHakeimTrackFrame | null {
  const hall = pose.service === "line-m6" && pose.at ? birHakeimHall(map) : null;
  return hall && Math.abs(worldToBirHakeimLocal(hall, pose.at![0]!, pose.at![2]!)[0]) < hall.halfLenM ? hall : null;
}

// Where a platform starts and how far back riders may stand, in metres from the middle of the carriage.
function platformReach(hall: BirHakeimTrackFrame | null, x: number, z: number, edge: number, depth: number): { edge: number; depth: number } {
  if (!hall) return { edge, depth };
  const [s] = worldToBirHakeimLocal(hall, x, z), lip = BIR_HAKEIM_PLATFORM_LIP_M - BIR_HAKEIM_TRACK_OFFSET_M;
  return { edge: lip, depth: birHakeimRiderReach(s) - BIR_HAKEIM_PLATFORM_LIP_M };
}

// The flights that lead riders to and from the platforms of a map, where its stairs are drawn.
function stationFlights(map: CityMap, platforms: Platforms, hall: BirHakeimTrackFrame | null): ((ride: PlatformRide) => PlatformFlight[]) | undefined {
  if (hall) return (ride) => {
    const [, t] = worldToBirHakeimLocal(hall, ride.door.origin[0]!, ride.door.origin[2]!), side = t > 0 ? 1 : -1;
    const strip = BIR_HAKEIM_PLAN.strip, mouth = BIR_HAKEIM_PLAN.well.s0 - .35;
    // Along the strip behind the edge, and across to the flights only in front of them.
    const clear: PlatformFlight["clear"] = (a, b) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(a[0]-b[0], a[2]-b[2])*4));
      return Array.from({ length: steps + 1 }, (_, i) => worldToBirHakeimLocal(hall, a[0]+(b[0]-a[0])*i/steps, a[2]+(b[2]-a[2])*i/steps))
        .every(([s, across]) => onBirHakeimPlatform(s, across, .15) && (Math.abs(across) < strip || Math.abs(s - mouth) < .5));
    };
    return [{ steps: birHakeimFlight(hall, side, ride.boarding), clear }];
  };
  if (map.city !== "berlin") return;
  const elevation = cityRailElevation(map);
  const decks = platforms.filter(cover => {
    if (cover.rings.length < 2 || elevation.platformYAt(cover) === undefined) return false;
    const [left,right,near,far] = cover.box;
    return !elevation.inLandmarkDeck((left+right)/2,(near+far)/2);
  });
  return (ride) => mappedFlights(ride, decks);
}

export function platformRides(...args: Parameters<typeof rideSteps>): PlatformRide[] {
  return finishSteps(rideSteps(...args));
}

function* rideSteps(pose: Exchange, city: string, map: CityMap, platforms: Platforms, secondsPerTick: number): WorkSteps<PlatformRide[]> {
  const boarding = transferIds(pose, true), alighting = transferIds(pose, false);
  if (!boarding.size && !alighting.size) return [];
  const fleet = placedFleet(pose, city, map);
  if (!fleet?.set.leaves) return [];
  const hall = hallOf(pose, map);
  const standsOn = (ride: PlatformRide): boolean => {
    if (hall) return supportedApproach(ride, (x, z) => onBirHakeimPlatform(...worldToBirHakeimLocal(hall, x, z), .1));
    const [west,east,,,north,south] = rideBox(ride);
    const close = platforms.filter(({ box: [l,r,n,f] }) => l < east+1 && r > west-1 && n < south+1 && f > north-1);
    return supportedApproach(ride, (x, z) => close.some(({ box: [l,r,n,f], rings }) => x >= l && x <= r && z >= n && z <= f && inFootprint([x,z], rings)));
  };
  const { set, unit } = fleet, old = { ...pose, railSeats: pose.priorRailSeats, passengers: pose.priorPassengers ?? pose.platformRiders?.alighting ?? [] };
  const rides: PlatformRide[] = [], reserved: PlatformAccess[] = [];
  const duration = Math.max(1, Number(pose.dwellUntil ?? Number(pose.dwellSince) + 2) - Number(pose.dwellSince)) * secondsPerTick;

  for (const car of fleet.cars) {
    const doors: PlatformDoor[] = [];
    for (const along of doorPositions(set, carLength(set, car.index))) {
      const x = car.at[0]! + along * unit * Math.cos(car.heading), z = car.at[2]! + along * unit * Math.sin(car.heading);
      const wall = set.width / 2, side = platformSide(platforms, x, z, car.heading, wall * unit);
      if (!side || side.edge/unit - wall > DOOR_REACH_M) continue;
      const ground = hbfPlatformY(side.cover) ?? cityRailElevation(map).platformYAt(side.cover) ?? (fleet.kind === "tram" ? WALK_Y : car.at[1]! + PLATFORM_OVER_TRACK);
      if (Math.abs(ground - car.at[1]! - set.floor*unit) > .55*unit) continue;
      doors.push({ origin: car.at, heading: car.heading, unit, along, wall, floor: set.floor,
        platform: (ground-car.at[1]!)/unit, sign: side.sign, ...platformReach(hall, x, z, side.edge/unit, side.depth/unit) });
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
          if (!standsOn(ride)) {
            ride.approach *= -1;
            time = timeRide(ride);
            if (!standsOn(ride)) continue;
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
  const flights = rides.length ? stationFlights(map, platforms, hall) : undefined;
  if (flights) for (const ride of rides) {
    // Every new route sees the stairs and crossings reserved by earlier travellers.
    yield;
    const after = (ride.start + timeRide(ride).end)/(ride.secondsScale ?? 1);
    ride.access = platformAccess(ride, flights(ride), secondsPerTick, after, reserved, rides);
  }
  return rides;
}

export function createPlatformFlows(city: Parameters<typeof createPlatformSteps>[0]) {
  const steps = createPlatformSteps(city);
  return (...args: Parameters<typeof steps>) => finishSteps(steps(...args));
}

export function createPlatformSteps(city: Pick<StreetScene, "mapCity" | "mapArea" | "residentScale" | "bodyScale">) {
  const cache = new Map<string, { key: string; rides: PlatformRide[] }>();
  let platforms: Platforms | undefined;
  return function* (walkers: StreetPose[], vehicles: readonly TrafficPose[], tick: number, secondsPerTick: number, near?: StationWindow) {
    const flows: StreetPose[] = [], ids = new Set<string>();
    let observed: Set<string> | undefined;
    const frameVehicles: TrafficPose[] = [];
    for (const body of vehicles) {
      const v: Exchange = body, walkingPassengers: string[] = [];
      if (!v.id || !city.mapCity || !cityMapLoaded(city.mapCity)) { frameVehicles.push(v); continue; }
      const map = cityMapFor(city.mapCity, city.mapArea);
      platforms ??= stationPlatforms(map);
      for (const exchange of [v.upcomingExchange ?? v, ...(v.recentExchanges ?? [])]) {
        if (!exchange?.at || !Number.isFinite(exchange.dwellSince)) continue;
        const future = exchange === v.upcomingExchange, prior = !future && exchange !== v;
        const pose = prior || future ? { ...v, ...exchange, at: exchange.at.slice(0,3), heading: exchange.at[3] } : v;
        if (near) {
          const fleet = transitSetOf(city.mapCity, pose.vehicleModel, pose.mode, pose.scale ?? 1);
          if (!fleet) continue;
          // Even on a bend, no door is farther from the train position than the full set.
          const reach = setLength(fleet.set) * fleet.unit, [x, , z] = exchange.at;
          if (x !== undefined && z !== undefined && !near(x - reach, x + reach, z - reach, z + reach)) continue;
        }
        const slot = prior ? v.id + "/exit/" + String(exchange.stop) : v.id;
        const key = JSON.stringify([exchange.stop, exchange.dwellSince, exchange.dwellUntil, exchange.boarding, exchange.alighting,
          secondsPerTick, pose.at, pose.heading, pose.railSeats ?? pose.passengers, pose.priorRailSeats ?? pose.priorPassengers]);
        let item = cache.get(slot);
        if (item?.key !== key) {
          const rides = yield* rideSteps(pose, city.mapCity, map, platforms, secondsPerTick);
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
      frameVehicles.push(walkingPassengers.length ? { ...v, walkingPassengers } : v);
    }
    return { walkers: flows.length ? [...walkers.filter(w => !ids.has(w.id)), ...flows] : walkers, vehicles: frameVehicles };
  };
}
