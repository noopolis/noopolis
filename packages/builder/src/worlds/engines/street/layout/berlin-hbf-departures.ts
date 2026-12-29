// Every train that calls at Berlin Hauptbahnhof as the simulation runs it, each once: the live S-Bahn circuits, which
// turn here on track 16, and the through trains of the city's timetable on the track they really stop at.
import type { RailService } from "@noopolis/model";
import { hbfTrackOffset, hbfTrackPosition, HBF_TRACKS } from "./berlin-hbf-tracks.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "./berlin-landmark-hauptbahnhof-frame.ts";
import type { CityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { departureAt, platformWindow } from "./city-map-trains.ts";
import { computePlatformDepartures, type LiveTransitVehicle, type ServiceCircuit, type StationDeparture } from "./station-departures.ts";
import type { SceneryTrain } from "./street-router-types.ts";

/** What runs on a track of the station: S-Bahn at platform A, regional and long distance trains at B and C. */
export type HbfTrain = "suburban" | "regional" | "long-distance";
export interface HbfDeparture extends StationDeparture { readonly track: string }

export const HBF_SBAHN_SERVICES = ["line-s3", "line-s5", "line-s7", "line-s9"] as const;
/** The track where the live S-Bahn circuits stop and turn. */
export const HBF_SBAHN_TRACK = "16";

// The circuits turn at this station and leave to the east.
const TERMINI: Readonly<Record<string, readonly [string, string, string]>> = {
  "line-s3": ["Erkner", "Friedrichstrasse - Hackescher Markt - Alexanderplatz -", "Ostbahnhof - Ostkreuz - Karlshorst - Erkner"],
  "line-s5": ["Strausberg Nord", "Friedrichstrasse - Alexanderplatz - Ostbahnhof -", "Lichtenberg - Mahlsdorf - Strausberg Nord"],
  "line-s7": ["Ahrensfelde", "Friedrichstrasse - Alexanderplatz - Ostbahnhof -", "Lichtenberg - Springpfuhl - Marzahn - Ahrensfelde"],
  "line-s9": ["Flughafen BER", "Friedrichstrasse - Alexanderplatz - Ostbahnhof -", "Treptower Park - Schoeneweide - Flughafen BER"],
};
const LABELS: Readonly<Record<HbfTrain, string>> = { suburban: "S", regional: "RE", "long-distance": "ICE" };

const trackCache = new WeakMap<SceneryTrain, string | null>();

/** The station track a through train stops at, undefined where it does not call at this station. */
export function hbfTrackOf(map: CityMap, train: SceneryTrain): string | undefined {
  let track = trackCache.get(train);
  if (track === undefined) {
    const building = map.city === "berlin" ? findHauptbahnhof(map) : undefined;
    track = null;
    if (building) {
      const [x, , z] = train.path.atDistance(train.stop).at, [s, t] = hauptbahnhofFrame(building).fromWorld(x, z);
      const [a, off] = hbfTrackPosition(s * CITY_UNIT, t * CITY_UNIT);
      track = Math.abs(a) > 100 ? null : HBF_TRACKS.find((name) => Math.abs(hbfTrackOffset(name, a) - off) < 2) ?? null;
    }
    trackCache.set(train, track);
  }
  return track ?? undefined;
}

/** What a service of the timetable is on a track of this station. */
export function hbfTrainOn(track: string, service: RailService): HbfTrain {
  if (track === "15" || track === "16") return "suburban";
  return service === "high-speed" ? "long-distance" : "regional";
}

/** The next trains to leave, soonest first. */
export function hbfDepartures(
  map: CityMap,
  services: Readonly<Record<string, ServiceCircuit>> | undefined,
  vehicles: Iterable<LiveTransitVehicle>,
  scenery: readonly SceneryTrain[],
  renderTick: number,
  tickSeconds: number,
): HbfDeparture[] {
  const live = computePlatformDepartures({
    stationId: "berlin-hauptbahnhof", platformLabel: "Abfahrt", stopIds: ["hauptbahnhof"], services: HBF_SBAHN_SERVICES,
    formatService: (id) => {
      const [destination, first, second] = TERMINI[id]!;
      return { line: id.replace(/^line-/, "").toUpperCase(), destination, viaLines: [first, second] };
    },
  }, services, vehicles, renderTick, tickSeconds, 12);
  const out: HbfDeparture[] = live.map((departure) => ({ ...departure, track: HBF_SBAHN_TRACK }));
  for (const train of scenery) {
    const track = hbfTrackOf(map, train);
    if (!track) continue;
    const [arrive, leave] = platformWindow(train), current = departureAt(train, renderTick).number;
    for (let number = Math.max(0, current - 1); number < current + 3; number++) {
      const time = renderTick - number * train.headway;
      if (time >= leave) continue;
      const service = departureAt(train, number * train.headway).service, remainingTicks = Math.max(0, arrive - time);
      const remainingSeconds = remainingTicks * tickSeconds, atPlatform = remainingTicks === 0;
      out.push({
        vehicleId: `${train.id}/${number}`, serviceId: service, stopId: "hauptbahnhof", line: LABELS[hbfTrainOn(track, service)],
        destination: train.reverse ? "Spandau" : "Ostbahnhof", remainingTicks, remainingSeconds, atPlatform, track,
        minutes: atPlatform || remainingSeconds < 20 ? 0 : Math.max(1, Math.ceil(remainingSeconds / 60)), status: "on_time", delayMinutes: 0,
      });
    }
  }
  return out.sort((a, b) => a.remainingSeconds - b.remainingSeconds || a.track.localeCompare(b.track) || a.vehicleId.localeCompare(b.vehicleId));
}
