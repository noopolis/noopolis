// The through trains of the city's timetable at Friedrichstraße: they stop at the main station only and run through here.
import type { RailService } from "@noopolis/model";
import { departureAt, runFront } from "./city-map-trains.ts";
import type { StationDeparture } from "./station-departures.ts";
import type { SceneryTrain } from "./street-router-types.ts";

/** Where a through train runs in the station: its track, and how far along its path the middle of the hall is. */
export interface HallPass { readonly track: string; readonly along: number }
export interface PassingTrain extends StationDeparture { readonly track: string }

// A through train's length and half the hall's, in map units.
const TRAIN = 75, HALF_HALL = 32;
const LINES: Partial<Record<RailService, string>> = { "high-speed": "ICE", intercity: "IC", sprinter: "RE" };

/** The tick after its start at which the front of a train has run `along`: its run goes only forwards. */
function frontAt(train: SceneryTrain, along: number): number {
  let early = 0, late = 1;
  const past = (time: number): boolean => { const front = runFront(train, TRAIN, time); return front === null || front >= along; };
  while (!past(late)) late *= 2;
  for (let i = 0; i < 30; i++) { const middle = (early + late) / 2; if (past(middle)) late = middle; else early = middle; }
  return late;
}

/** The next trains that run through the hall, soonest first; `pass` tells where a train does so, if it does. */
export function hallPassings(
  trains: readonly SceneryTrain[], pass: (train: SceneryTrain) => HallPass | undefined, renderTick: number, tickSeconds: number,
): PassingTrain[] {
  const out: PassingTrain[] = [];
  for (const train of trains) {
    const run = pass(train);
    if (!run) continue;
    const along = train.reverse ? train.path.length - run.along : run.along;
    const enters = frontAt(train, along - HALF_HALL), leaves = frontAt(train, along + HALF_HALL + TRAIN);
    const first = Math.max(0, Math.ceil((renderTick - leaves) / train.headway));
    for (let number = first; number < first + 3; number++) {
      const service = departureAt(train, number * train.headway).service;
      const remainingTicks = Math.max(0, number * train.headway + enters - renderTick), remainingSeconds = remainingTicks * tickSeconds;
      const atPlatform = remainingTicks === 0;
      out.push({
        vehicleId: `${train.id}/${number}`, serviceId: service, stopId: "friedrichstrasse", line: LINES[service] ?? "RE", track: run.track,
        destination: "Zug fährt durch", remainingTicks, remainingSeconds, atPlatform,
        minutes: atPlatform || remainingSeconds < 20 ? 0 : Math.max(1, Math.ceil(remainingSeconds / 60)), status: "on_time", delayMinutes: 0,
      });
    }
  }
  return out.sort((a, b) => a.remainingSeconds - b.remainingSeconds || a.vehicleId.localeCompare(b.vehicleId));
}
