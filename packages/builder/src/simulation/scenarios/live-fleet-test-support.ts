// Fixtures the live fleet tests share: a two-car crossing, a circulating bus with riders, and strict lookups.
import assert from "node:assert/strict";
import { stringify } from "yaml";
import type { Society } from "@noopolis/model";
import { registryWorld } from "../catalog/index.ts";
import { projectFiles } from "../export/index.ts";
import type { FrameVehicle, SimEvent, SimSample } from "../live/live-types.ts";


export interface Observation { sample: SimSample; events: SimEvent[]; vehicles?: FrameVehicle[] }

export function at<T>(items: readonly T[] | undefined, index: number): T {
  const item = items?.at(index);
  assert.ok(item !== undefined, "nothing at " + index);
  return item;
}
export function found<T>(item: T | null | undefined): T {
  assert.ok(item !== undefined && item !== null, "not found");
  return item;
}

export function crossingFiles(blocked = false) {
  const project: Society = registryWorld("organization/press-shift");
  const trip = (id: string, origin: string, target: string, driver: string, start: number[], finish: number[]) => ({
    from: origin, to: target, mode: "car", direction: "one_way", travel_ticks: 2,
    clearance: { [driver]: blocked && driver === "mara" ? { blocked: true } : {
      body: id, path: [[0, ...start], [1, ...finish]],
    } },
  });
  const east = [0, 0, 4, 0], north = [4, 0, 0, 0];
  found(project.worldFiles).Simfile = stringify({
    simfile_version: "0.2", name: "crossing-cars", spawnfile: "./Spawnfile", clock: { seed: "cars", tick: "1m" },
    places: { origin: {}, garage: {}, work: {}, station: {} }, presence: { mara: "origin", kit: "garage" },
    bodies: { "car:mara": { place: "origin", at: east, size: [1, 1, 1] },
      "car:kit": { place: "garage", at: north, size: [1, 1, 1] } },
    routes: { east: trip("car:mara", "origin", "work", "mara", east, [8, 0, 4, 0]),
      north: trip("car:kit", "garage", "station", "kit", north, [4, 0, 8, 0]) },
    rules: { drive: { fire: "once", when: { event: "clock.sync" }, do: [
      { action: "move", agent: "mara", to: "work", route: "east" },
      { action: "move", agent: "kit", to: "station", route: "north" },
    ] } },
  });
  project.liveDecisions = [];
  project.liveSession = { ticks: 6, anchors: { origin: "desk", garage: "desk", work: "press", station: "press" } };
  return projectFiles(project);
}

export function serviceFiles() {
  const project: Society = registryWorld("organization/press-shift");
  const stops = ["north", "east", "south", "west"].map((id, index) => ({
    id, dwell_ticks: 1, travel_ticks: 2,
    path: [0, .5, 1].map(p => {
      const turn = (index + p) * Math.PI / 2;
      return [p, 6 * Math.cos(turn), 0, 6 * Math.sin(turn), turn + Math.PI / 2];
    }),
  }));
  found(project.worldFiles).Simfile = stringify({
    simfile_version: "0.2", name: "scheduled-commute", spawnfile: "./Spawnfile", clock: { seed: "scheduled", tick: "1m" },
    places: { desk: {}, press: {} }, presence: { mara: "desk", kit: "desk" },
    services: { circle: { mode: "bus", stops } },
    bodies: { "bus:circle": { at: at(at(stops, 0).path, 0).slice(1), size: [2, 1, 1], service: { line: "circle", start: "north" } } },
    routes: { morning: { from: "desk", to: "press", travel_ticks: 1,
      ride: { line: "circle", board: "east", alight: "west", access_ticks: 2, exit_ticks: 2 } } },
    rules: { morning: { when: { event: "clock.sync" }, fire: "once", do: [
      { action: "move", agent: "kit", to: "press", route: "morning", with: ["mara"] },
    ] } },
  });
  project.liveSession = { ticks: 25 };
  project.liveDecisions = [];
  return projectFiles(project);
}
