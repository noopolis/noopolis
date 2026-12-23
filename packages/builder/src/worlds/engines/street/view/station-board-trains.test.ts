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
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { computePlatformDepartures, resolveTransitCircuits, type LiveTransitVehicle, type PlatformDepartureSpec } from "../layout/station-departures.ts";
import { berlinFriedrichstrasseBoards } from "../three/city-departure-boards.ts";
import { cityStationScreenPlacements } from "../three/station-screens-cities.ts";
import { doorPositions } from "../three/train-car-mesh.ts";
import { carLength } from "../three/train-sets.ts";
import { DOOR_REACH_M, platformSide } from "./street-platform-side.ts";
import { placedFleet, stationHallTrains } from "./street-transit-consists.ts";

// Long enough for a train of every line to come from two stops away.
const TICKS = 140;
afterEach(() => pinLook(null));

interface City {
  readonly project: () => Society;
  /** For each stop with a board: the stop its trains call at next on the way to the destination the board names. */
  readonly towards: Readonly<Record<string, string>>;
  /** Boards at platforms where no train of the map opens its doors. */
  readonly unserved: readonly string[];
}

const stadtbahn = (line: string, west: string, east: string): Readonly<Record<string, string>> => ({
  [`line-${line}/friedrichstrasse ${west}`]: "hauptbahnhof", [`line-${line}/friedrichstrasse-r ${east}`]: "hackescher-markt-r",
});

const CITIES: Readonly<Record<string, City>> = {
  paris: {
    project: parisSociety,
    towards: {
      "line-m6/dupleix Étoile": "bir-hakeim", "line-m6/bir-hakeim Étoile": "passy", "line-m6/bir-hakeim-r Nation": "dupleix",
      "line-m6/passy-r Nation": "bir-hakeim-r", "line-m5/gare-d-austerlitz Bobigny": "quai-de-la-rapee-r",
    },
    unserved: ["m5-gare-d-austerlitz-p1-0", "m5-gare-d-austerlitz-p1-1", "m6-passy-p1-0", "m6-passy-p1-1"].map((id) => `paris-siel-${id}`),
  },
  amsterdam: {
    project: amsterdamSociety,
    towards: {
      "line-ic-direct/centraal-station Amsterdam Centraal": "ic-direct-edge-east",
      "line-sprinter-zaandam/centraal-station Amsterdam Centraal": "sprinter-zaandam-edge-east",
      "line-sprinter-zaandam/centraal-station-r Zaandam": "sprinter-zaandam-edge-west",
    },
    unserved: ["ams-cta-p2-0", "ams-cta-p7-2"],
  },
  tokyo: {
    project: tokyoSociety,
    towards: { "line-jr-jy/tokyo Shinagawa": "yurakucho", "line-jr-jy/tokyo-r Ueno": "kanda-r" },
    unserved: ["tokyo-atos-p0-1", "tokyo-atos-p0-2", "tokyo-atos-p4-2", "tokyo-atos-p5-2"],
  },
  berlin: {
    project: berlinSociety,
    towards: { ...stadtbahn("s3", "Spandau", "Erkner"), ...stadtbahn("s5", "Westkreuz", "Strausberg Nord"),
      ...stadtbahn("s7", "Potsdam Hbf", "Ahrensfelde"), ...stadtbahn("s9", "Spandau", "Flughafen BER") },
    unserved: [],
  },
};

type Train = LiveTransitVehicle & Pick<FrameVehicle, "at">;

/** The platforms the train standing at a stop opens its doors to. */
function platformsServed(cityId: string, map: CityMap, platforms: readonly MapCover[], vehicle: Train, vehicleModel: string | undefined): Set<MapCover> {
  const [x = 0, y = 0, z = 0, heading = 0] = vehicle.at ?? [], open = new Set<MapCover>();
  const [pose] = stationHallTrains([{ ...vehicle, at: [x, y, z], heading, vehicleModel, scale: PEOPLE_SCALE } as TrafficPose], map);
  const fleet = pose && placedFleet(pose, cityId, map);
  if (!fleet) return open;
  const { set, unit } = fleet, wall = set.width / 2;
  for (const car of fleet.cars) for (const along of doorPositions(set, carLength(set, car.index))) {
    const at = along * unit, side = platformSide(platforms, car.at[0]! + at * Math.cos(car.heading), car.at[2]! + at * Math.sin(car.heading), car.heading, wall * unit);
    if (side && side.edge / unit - wall <= DOOR_REACH_M) open.add(side.cover);
  }
  return open;
}

function boardsOf(cityId: string, map: CityMap, platforms: readonly MapCover[]) {
  const boards: readonly { readonly id: string; readonly at: readonly number[]; readonly spec: PlatformDepartureSpec }[] = cityId === "berlin"
    ? berlinFriedrichstrasseBoards(map)
    : cityStationScreenPlacements(cityId, map).flatMap(({ id, at, departures }) => departures ? [{ id, at, spec: departures }] : []);
  return boards.map(({ id, at, spec }) => ({ id, spec, cover: platforms.find((p) => pointInRing([at[0]!, at[2]!], p.rings[0]!)) }));
}

it.each(Object.entries(CITIES))("announces the trains of %s at the platform, for the place and at the minute they come", { timeout: 600_000 }, async (cityId, city) => {
  pinLook("detailed");
  const project = city.project(), map = cityMap(cityId), platforms = map.cover.filter((c) => c.kind === "platform");
  const boards = boardsOf(cityId, map, platforms);
  const { input, error } = prepareSession(project);
  if (!input?.minutesPerTick) throw Error(error);
  const { createSession } = await loadEngine(), session = createSession(input), seconds = input.minutesPerTick * 60;
  const circuits = resolveTransitCircuits(project, seconds), lines = input.settings.transitLines;
  const served = new Map<string, Set<MapCover>>(), next = new Map<string, string>(), arrivals = new Map<string, number>();
  const promises: { board: string; cover: MapCover | undefined; call: string; train: string; destination: string; tick: number; minutes: number }[] = [];
  for (let i = 0; i < TICKS; i++) {
    const { frame } = session.step(), vehicles = (frame.vehicles ?? []).flatMap((v): Train[] => v.service ? [{ ...v, service: v.service }] : []);
    for (const v of vehicles) {
      if (!v.stop || v.progress !== 0 || lines?.[v.service]?.underground) continue;
      const call = `${v.service}/${v.stop}`;
      if (!arrivals.has(`${v.id}/${v.stop}`)) arrivals.set(`${v.id}/${v.stop}`, frame.tick);
      if (v.nextStop) next.set(call, v.nextStop);
      if (!served.has(call)) served.set(call, platformsServed(cityId, map, platforms, v, lines?.[v.service]?.vehicleModel));
    }
    for (const { id, spec, cover } of boards) for (const d of computePlatformDepartures(spec, circuits, vehicles, frame.tick, seconds, 1)) {
      promises.push({ board: id, cover, call: `${d.serviceId}/${d.stopId}`, train: `${d.vehicleId}/${d.stopId}`, destination: d.destination, tick: frame.tick, minutes: d.minutes });
    }
  }
  expect(boards.filter(({ id }) => promises.filter(({ board }) => board === id).length < TICKS).map(({ id }) => id), "boards without a train at some time").toEqual([]);
  const opensAt = (cover: MapCover | undefined): string[] => [...served].filter(([, covers]) => cover && covers.has(cover)).map(([call]) => call);
  expect(boards.filter((board) => !opensAt(board.cover).length).map((board) => board.id)).toEqual(city.unserved);

  // Whoever opens doors beside a board is on one of the platform's boards.
  for (const { id, cover } of boards) {
    const listed = boards.filter((b) => b.cover === cover).flatMap(({ spec }) => (spec.services ?? []).flatMap((service) => spec.stopIds.map((stop) => `${service}/${stop}`)));
    for (const call of opensAt(cover)) expect(listed, id).toContain(call);
  }
  // And whoever a board names opens its doors there, unless no train does.
  for (const { board, cover, call } of promises) if (!city.unserved.includes(board)) expect(opensAt(cover), board).toContain(call);
  expect(Object.fromEntries(promises.map(({ call, destination }) => [`${call} ${destination}`, next.get(call)]))).toEqual(city.towards);

  const late = promises.flatMap(({ train, tick, minutes }) => {
    const came = arrivals.get(train);
    return came === undefined || came < tick ? [] : [Math.ceil((came - tick) * seconds / 60) - minutes];
  });
  expect(late.length).toBeGreaterThan(20);
  expect(Math.max(...late.map(Math.abs)), "minutes off").toBeLessThanOrEqual(1);
});
