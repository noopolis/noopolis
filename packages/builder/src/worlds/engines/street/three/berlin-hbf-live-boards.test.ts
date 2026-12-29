import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { passingTrains } from "../layout/city-map-trains.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { resolveTransitCircuits, type LiveTransitVehicle } from "../layout/station-departures.ts";
import { berlinHauptbahnhofBoards } from "./berlin-hbf-boards.ts";
import { berlinHbfLiveScreenInstances } from "./berlin-hbf-live-boards.ts";
import { cityDepartureBoards, stationDepartureBoardInstances } from "./station-departure-board.ts";

const map = cityMap("berlin");
const project = berlinSociety();
const services = resolveTransitCircuits(project, 5)!;

function mockVehicles(stop: string, nextStop: string, progress: number): LiveTransitVehicle[] {
  const out: LiveTransitVehicle[] = [];
  for (const id of ["line-s3", "line-s5", "line-s7", "line-s9"]) {
    if (!services[id]) continue;
    out.push({ id: `${id}/v0`, service: id, stop, nextStop, progress });
  }
  return out;
}

describe("Berlin Hauptbahnhof live boards and analog clocks", () => {
  it("emits zero boards or clocks in Default and Pixel looks", () => {
    assert.deepEqual(berlinHauptbahnhofBoards(map, "current"), []);
    assert.deepEqual(berlinHauptbahnhofBoards(map, "pixel"), []);
    const ctx = {
      cityId: "berlin", map, services, vehicles: mockVehicles("alexanderplatz", "hackescher-markt", 0.2), scenery: [],
      renderTick: 0, tickSeconds: 5, simSecondsOfDay: 12 * 3600,
    };
    assert.deepEqual(berlinHbfLiveScreenInstances(ctx, null, "current"), []);
    assert.deepEqual(berlinHbfLiveScreenInstances(ctx, null, "pixel"), []);
  });

  it("populates Gl. 15, Gl. 16, both hall master boards and live clocks, and updates when time advances", () => {
    const t0 = berlinHbfLiveScreenInstances({
      cityId: "berlin", map, services, vehicles: mockVehicles("jannowitzbrucke", "alexanderplatz", 0.1), scenery: passingTrains(map),
      renderTick: 0, tickSeconds: 5, simSecondsOfDay: 12 * 3600,
    }, null, "detailed");
    const t1 = berlinHbfLiveScreenInstances({
      cityId: "berlin", map, services, vehicles: mockVehicles("friedrichstrasse", "hauptbahnhof", 0.85), scenery: passingTrains(map),
      renderTick: 24, tickSeconds: 5, simSecondsOfDay: 12 * 3600 + 120,
    }, null, "detailed");

    const byId = (list: typeof t0, id: string) => list.find((item) => item.id === id);
    const gl15_0 = byId(t0, "departure-board/berlin-hbf-gl15");
    const gl15_1 = byId(t1, "departure-board/berlin-hbf-gl15");
    const master0 = byId(t0, "hbf-master-board/north-0");
    const master1 = byId(t1, "hbf-master-board/north-0");
    const clk0 = byId(t0, "hbf-clock/plaza-south");
    const clk1 = byId(t1, "hbf-clock/plaza-south");

    assert.ok(gl15_0 && gl15_1, "Gl. 15 live board exists");
    assert.ok(master0 && master1, "Hall master board exists");
    assert.ok(clk0 && clk1, "Plaza live clock exists");
    assert.notEqual(gl15_0.mesh, gl15_1.mesh, "Gl. 15 live board updates after 120 s");
    assert.notEqual(master0.mesh, master1.mesh, "Hall master board updates after 120 s");
    assert.notEqual(clk0.mesh, clk1.mesh, "Plaza live clock updates after 120 s");

    const tiefClocks = berlinHbfLiveScreenInstances({
      cityId: "berlin", map, services, vehicles: [], scenery: [],
      renderTick: 0, tickSeconds: 5, simSecondsOfDay: 12 * 3600,
    }, 0, "detailed");
    assert.ok(tiefClocks.some((i) => i.id.startsWith("hbf-clock/tief-")), "Tiefbahnhof has live clocks");
  });

  it("keeps a clock's dial, marks and hands far enough apart to read across the hall", () => {
    const [clock] = berlinHbfLiveScreenInstances({
      cityId: "berlin", map, services, vehicles: [], scenery: [], renderTick: 0, tickSeconds: 5, simSecondsOfDay: 12 * 3600,
    }, null, "detailed").filter((item) => item.id === "hbf-clock/hall-south");
    const v = clock!.mesh.vertices, front = new Set<number>();
    for (let i = 2; i < v.length; i += 6) if (v[i]! > 0) front.add(Math.round(v[i]! * CITY_UNIT * 1000));
    const layers = [...front].sort((a, b) => a - b).slice(-6);
    assert.ok(layers.at(-1)! - layers[0]! >= 45, `hands stand clear of the dial (mm): ${layers.join(" ")}`);
  });

  it("draws a frame's boards and clocks again without building one of them anew", () => {
    const vehicles = mockVehicles("friedrichstrasse", "hauptbahnhof", 0.5);
    const ctx = {
      cityId: "berlin", map, services, vehicles, scenery: [], renderTick: 7, tickSeconds: 5, simSecondsOfDay: 12 * 3600 + 35,
    };
    // Both Berlin stations share one cache for their departure boards.
    const frame = () => [
      ...stationDepartureBoardInstances(cityDepartureBoards("berlin", map), services, vehicles, 7, 5),
      ...berlinHbfLiveScreenInstances(ctx, null, "detailed"),
      ...berlinHbfLiveScreenInstances(ctx, 0, "detailed"),
    ];
    const first = frame(), second = frame();
    assert.ok(first.filter((item) => item.id.startsWith("departure-board/")).length >= 8, "both stations have boards");
    assert.deepEqual(second.filter((item, i) => item.mesh !== first[i]!.mesh).map((item) => item.id), []);
  });
});
