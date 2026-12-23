// The live boards of the platforms against the trains of a real session: a board names only trains that open their
// doors beside it, in the direction they go, at the minute they come. Nightly only: it compiles and plays four cities.
import { afterEach, expect, it } from "vitest";
import type { Society } from "@noopolis/model";
import { pinLook } from "../../../core/index.ts";
import { pointInRing } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import { amsterdamSociety, berlinSociety, parisSociety, tokyoSociety } from "../../../../simulation/cities/index.ts";
import { prepareSession, type FrameVehicle } from "../../../../simulation/live/index.ts";
import { loadEngine } from "../../../../simulation/world/world-test-support.ts";
import { cityMap, type CityMap, type MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { computePlatformDepartures, resolveTransitCircuits, type LiveTransitVehicle, type PlatformDepartureSpec } from "../layout/station-departures.ts";
import { berlinFriedrichstrasseBoards } from "../three/city-departure-boards.ts";
import { cityStationScreenPlacements } from "../three/station-screens-cities.ts";
import { doorPositions } from "../three/train-car-mesh.ts";
import { carLength } from "../three/train-sets.ts";
import { DOOR_REACH_M, platformSide } from "./street-platform-side.ts";
import { placedFleet, stationHallTrains } from "./street-transit-consists.ts";

afterEach(() => pinLook(null));

interface City {
  readonly project: () => Society;
  /** Long enough for a train of every line to come from two stops away. */
  readonly ticks: number;
  /** How far the mapped edge may lie from the train that stops there, in metres, where the map draws the platform too narrow. */
  readonly gapM?: number;
  /** For each stop with a board: the stop its trains call at next on the way to the destination the board names. */
  readonly towards: Readonly<Record<string, string>>;
  /** Boards at platforms where no train of the map opens its doors: they name no train. */
  readonly unserved: readonly string[];
}

const stadtbahn = (line: string, west: string, east: string): Readonly<Record<string, string>> => ({
  [`line-${line}/friedrichstrasse ${west}`]: "hauptbahnhof", [`line-${line}/friedrichstrasse-r ${east}`]: "hackescher-markt-r",
});

const CITIES: Readonly<Record<string, City>> = {
  paris: {
    project: parisSociety, ticks: 140, gapM: 1.2,
    towards: {
      "line-m6/dupleix Étoile": "bir-hakeim", "line-m6/bir-hakeim Étoile": "passy", "line-m6/bir-hakeim-r Nation": "dupleix",
      "line-m6/passy-r Nation": "bir-hakeim-r", "line-m5/gare-d-austerlitz Bobigny": "quai-de-la-rapee-r",
    },
    unserved: [],
  },
  amsterdam: {
    project: amsterdamSociety, ticks: 400,
    towards: {
      "line-ic-direct/centraal-station Amsterdam Centraal": "ic-direct-edge-east",
    },
    unserved: ["ams-cta-p2-0", "ams-cta-p7-2"],
  },
  tokyo: {
    project: tokyoSociety, ticks: 140, gapM: 2.2,
    towards: {
      "line-jr-jy/tokyo Shinagawa": "yurakucho", "line-jr-jy/tokyo-r Ueno": "kanda-r",
      "line-jr-jk/tokyo Ofuna": "yurakucho", "line-jr-jk/tokyo-r Omiya": "kanda-r", "line-jr-jc/tokyo Takao": "kanda",
    },
    unserved: [],
  },
  berlin: {
    project: berlinSociety, ticks: 140,
    towards: { ...stadtbahn("s3", "Spandau", "Erkner"), ...stadtbahn("s5", "Westkreuz", "Strausberg Nord"),
      ...stadtbahn("s7", "Potsdam Hbf", "Ahrensfelde"), ...stadtbahn("s9", "Spandau", "Flughafen BER") },
    unserved: [],
  },
};

type Train = LiveTransitVehicle & Pick<FrameVehicle, "at">;

interface Call {
  /** The platforms the train standing at a stop has its doors at. */
  readonly open: ReadonlySet<MapCover>;
  readonly cars: readonly { readonly at: readonly number[]; readonly heading: number }[];
}

function callOf(cityId: string, map: CityMap, platforms: readonly MapCover[], vehicle: Train, vehicleModel: string | undefined, gapM = DOOR_REACH_M): Call {
  const [x = 0, y = 0, z = 0, heading = 0] = vehicle.at ?? [], open = new Set<MapCover>();
  const [pose] = stationHallTrains([{ ...vehicle, at: [x, y, z], heading, vehicleModel, scale: PEOPLE_SCALE } as TrafficPose], map);
  const fleet = pose && placedFleet(pose, cityId, map);
  if (!fleet) return { open, cars: [] };
  const { set, unit } = fleet, wall = set.width / 2;
  for (const car of fleet.cars) for (const along of doorPositions(set, carLength(set, car.index))) {
    const at = along * unit, side = platformSide(platforms, car.at[0]! + at * Math.cos(car.heading), car.at[2]! + at * Math.sin(car.heading), car.heading, wall * unit);
    if (side && side.edge / unit - wall <= gapM) open.add(side.cover);
  }
  return { open, cars: fleet.cars };
}

/** How far a point lies to the side of the car of the train nearest to it. */
function besideTrain({ cars }: Call, at: readonly number[]): number {
  const [nearest] = cars.map((car) => {
    const dx = at[0]! - car.at[0]!, dz = at[2]! - car.at[2]!, cos = Math.cos(car.heading), sin = Math.sin(car.heading);
    return { along: Math.abs(dx * cos + dz * sin), side: Math.abs(dz * cos - dx * sin) };
  }).sort((a, b) => a.along - b.along);
  return nearest?.side ?? Infinity;
}

function boardsOf(cityId: string, map: CityMap, platforms: readonly MapCover[]) {
  const boards: readonly { readonly id: string; readonly at: readonly number[]; readonly spec: PlatformDepartureSpec }[] = cityId === "berlin"
    ? berlinFriedrichstrasseBoards(map)
    : cityStationScreenPlacements(cityId, map).flatMap(({ id, at, departures }) => departures ? [{ id, at, spec: departures }] : []);
  return boards.map(({ id, at, spec }) => ({ id, at, spec, cover: platforms.find((p) => pointInRing([at[0]!, at[2]!], p.rings[0]!)) }));
}

it.each(Object.entries(CITIES))("announces the trains of %s at the platform, for the place and at the minute they come", { timeout: 600_000 }, async (cityId, city) => {
  pinLook("detailed");
  const project = city.project(), map = cityMap(cityId), platforms = map.cover.filter((c) => c.kind === "platform");
  const boards = boardsOf(cityId, map, platforms);
  const { input, error } = prepareSession(project);
  if (!input?.minutesPerTick) throw Error(error);
  const { createSession } = await loadEngine(), session = createSession(input), seconds = input.minutesPerTick * 60;
  const circuits = resolveTransitCircuits(project, seconds), lines = input.settings.transitLines;
  const served = new Map<string, Call>(), next = new Map<string, string>(), arrivals = new Map<string, number[]>(), standing = new Map<string, string>(), departed = new Set<string>(), held: { vehicle: string; tick: number }[] = [];
  const promises: { board: string; cover: MapCover | undefined; call: string; train: string; destination: string; tick: number; minutes: number; vehicle: string; timed: boolean }[] = [];
  for (let i = 0; i < city.ticks; i++) {
    const { frame } = session.step(), vehicles = (frame.vehicles ?? []).flatMap((v): Train[] => v.service ? [{ ...v, service: v.service }] : []);
    for (const v of vehicles) {
      if (v.waiting && !v.stop) held.push({ vehicle: v.id, tick: frame.tick });
      if (!v.stop || v.progress !== 0) { standing.delete(v.id); departed.add(v.id); continue; }
      if (lines?.[v.service]?.underground) continue;
      const call = `${v.service}/${v.stop}`;
      if (standing.get(v.id) !== v.stop) arrivals.set(`${v.id}/${v.stop}`, [...arrivals.get(`${v.id}/${v.stop}`) ?? [], frame.tick]);
      standing.set(v.id, v.stop);
      if (v.nextStop) next.set(call, v.nextStop);
      if (!served.has(call)) served.set(call, callOf(cityId, map, platforms, v, lines?.[v.service]?.vehicleModel, city.gapM));
    }
    for (const { id, spec, cover } of boards) for (const d of computePlatformDepartures(spec, circuits, vehicles, frame.tick, seconds, 1)) {
      promises.push({ board: id, cover, call: `${d.serviceId}/${d.stopId}`, train: `${d.vehicleId}/${d.stopId}`, destination: d.destination, tick: frame.tick, minutes: d.minutes, vehicle: d.vehicleId, timed: departed.has(d.vehicleId) });
    }
  }
  expect(boards.filter(({ id }) => promises.filter(({ board }) => board === id).length < city.ticks).map(({ id }) => id), "boards without a train at some time").toEqual([]);
  const opensAt = (cover: MapCover | undefined): string[] => [...served].filter(([, { open }]) => cover && open.has(cover)).map(([call]) => call);
  expect(boards.filter((board) => !opensAt(board.cover).length).map((board) => board.id)).toEqual(city.unserved);

  // Whoever opens doors beside a board is on one of the platform's boards.
  for (const { id, cover } of boards) {
    const listed = boards.filter((b) => b.cover === cover).flatMap(({ spec }) => (spec.services ?? []).flatMap((service) => spec.stopIds.map((stop) => `${service}/${stop}`)));
    for (const call of opensAt(cover)) expect(listed, id).toContain(call);
  }
  // And whoever a board names opens its doors there. A board without trains names none.
  for (const { board, cover, call } of promises) expect(opensAt(cover), board).toContain(call);
  // Where each track of a platform has its own board, the board hangs on the side its trains stop at.
  for (const { board, call } of promises) {
    const { at, cover, spec } = boards.find(({ id }) => id === board)!, train = served.get(call)!;
    for (const other of boards) {
      if (other.cover !== cover || other.spec.stopIds.some((stop) => spec.stopIds.includes(stop)) && other.spec.services?.some((s) => spec.services?.includes(s))) continue;
      if (Math.hypot(other.at[0]! - at[0]!, other.at[2]! - at[2]!) * CITY_UNIT < 4) expect(besideTrain(train, at), `${board} beside ${other.id}`).toBeLessThan(besideTrain(train, other.at));
    }
  }
  expect(Object.fromEntries(promises.map(({ call, destination }) => [`${call} ${destination}`, next.get(call)]))).toEqual(city.towards);

  // A train that a session opens with at its terminus does not say yet when it leaves; its minutes count from its first
  // run. And no board can know that a train will have to stop behind another one on the way.
  const late = promises.flatMap(({ train, tick, minutes, vehicle, timed }) => {
    const came = minutes && timed ? arrivals.get(train)?.find((at) => at >= tick) : undefined;
    return came === undefined || held.some((stop) => stop.vehicle === vehicle && stop.tick >= tick && stop.tick <= came) ? [] : [Math.ceil((came - tick) * seconds / 60) - minutes];
  });
  expect(late.length).toBeGreaterThan(20);
  expect(Math.max(...late.map(Math.abs)), "minutes off").toBeLessThanOrEqual(1);
});
