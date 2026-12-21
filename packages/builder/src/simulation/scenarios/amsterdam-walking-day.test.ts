// Independent audit of recorded positions crossing a line normal to the street, both directions.
// Amsterdam Crowdmonitor, weekdays 2 to 13 October 2023, hourly medians in local time.
// https://api.data.amsterdam.nl/v1/crowdmonitor/passanten/?periode=uur&sensor=GACM-04
import assert from "node:assert/strict";
import { parse } from "yaml";
import { test } from "vitest";
import { validateSociety, type SimWorld } from "@noopolis/model";
import { populations } from "../../worlds/contract/index.ts";
import { amsterdamSociety } from "../cities/index.ts";
import { engineModule, prepareSession, type LiveSession, type SessionInput } from "../live/index.ts";
import { hourlyWalkers } from "../live/walking-demand.ts";

const times = [8, 12, 17, 23];
// Also keep the readings here so that changing the release rates cannot move the goalposts.
const references = {
  "GACM-04": [915.5, 3274.5, 3953, 907],
  "GACM-01": [121, 2667.5, 3585.5, 129.5],
  "CMSA-GAWW-22": [570.5, 1038, 1506.5, 482],
  "GACM-02": [108.5, 2702.5, 3517.5, 131],
  "GACM-03": [207.5, 1238.5, 1572.5, 197],
  "CMSA-GAWW-21": [779, 2934, 3993, 1861],
};

test("a full Amsterdam day conserves every person and matches pedestrian hours", { timeout: 1_800_000 }, async () => {
  const { input, error } = prepareSession(validateSociety(amsterdamSociety()));
  assert.ok(input, error);
  const engine: { createSession(source: SessionInput): LiveSession } =
    await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const world = parse(input.world) as SimWorld;
  const visitors = Object.entries(world.cohorts ?? {}).filter(([id]) => id.startsWith("independent-visitors-habit"));
  const sights = new Set(visitors.flatMap(([, cohort]) => cohort.goals?.flatMap(g =>
    g.at && typeof g.at === "object" ? Object.keys(g.at) : []) ?? []));
  assert.ok(visitors.length && sights.size);
  let visitorsAtSights = 0;
  const session = engine.createSession(input);
  const day = populations.preset("amsterdam-centre")!.walkingDay!;
  const target = hourlyWalkers(day, 230000);
  const counters = day.streets.map(({ sensor, line }) => ({
    id: sensor, line, actual: times.map(() => 0),
  }));
  const hours = target.map(() => ({ frames: 0, walkers: 0, travelling: 0 }));
  while (!session.done) {
    const { frame } = session.step();
    const crowd = frame.crowd!;
    const detail = crowd.detail!;
    const hour = Math.floor(detail.clock!.minute / 60) % 24, index = times.indexOf(hour);
    const total = Object.values(crowd.at).reduce((a, b) => a + b, crowd.travelling);
    assert.equal(total, 230000, "population at tick " + frame.tick);
    if (detail.clock!.minute === 11 * 60 + 30) {
      for (const [id] of visitors) {
        const stays = detail.stays[id]!;
        for (let member = 0; member < stays.length; member++)
          if (sights.has(detail.places[stays.charCodeAt(member) - 1]!)) visitorsAtSights++;
      }
    }
    hours[hour]!.frames++;
    hours[hour]!.travelling += crowd.travelling;
    for (const { path, members } of detail.walks) {
      hours[hour]!.walkers += members.length;
      if (index < 0) continue;
      for (let j = 2; j < path.length; j += 2) for (const counter of counters) {
        const [x, z, dx, dz] = counter.line;
        const u = path[j - 2]! - x, v = path[j - 1]! - z;
        const a = u * dx + v * dz, b = (path[j]! - x) * dx + (path[j + 1]! - z) * dz;
        if ((a >= 0) === (b >= 0)) continue;
        const t = a / (a - b);
        const offset = (u + t * (path[j]! - path[j - 2]!)) * dz - (v + t * (path[j + 1]! - path[j - 1]!)) * dx;
        if (Math.abs(offset) <= 4) counter.actual[index]! += members.length;
      }
    }
  }
  console.info("Walking day", hours.map(({ frames, walkers, travelling }, h) => ({
    hour: h, mean: Math.round(walkers / frames), expected: target[h], atPlaces: Math.round(230000 - travelling / frames),
  })));
  console.info("Amsterdam crossings", counters.map(({ id, actual }) => [id, ...actual]));
  const check = (name: string, value: number, ref: number) =>
    assert.ok(Math.abs(value / ref - 1) <= 0.15, name + " observed " + value + " expected " + ref);
  for (const [h, { frames, walkers }] of hours.entries()) {
    assert.equal(frames, 240);
    check("hour " + h, walkers / frames, target[h]!);
  }
  for (const [id, expected] of Object.entries(references)) {
    const actual = counters.find(c => c.id === id)!.actual;
    for (const [i, hour] of times.entries()) check(id + " at " + hour, actual[i]!, expected[i]!);
  }
  assert.ok(visitorsAtSights > 0, "visitors without a planner reach their scheduled city venues by 11:30");
  const quiet = counters.find(c => c.id === "quiet")!.actual;
  const mixed = counters.find(c => c.id === "CMSA-GAWW-22")!.actual;
  for (const [i, hour] of times.entries()) assert.ok(quiet[i]! < mixed[i]! / 3, "quiet canal at " + hour);
});
