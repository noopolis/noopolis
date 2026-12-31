import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { PEOPLE_SCALE, ROAD_Y } from "./city-map-levels.ts";
import { noteStop, standAtStop, stopAhead, stopsAfterJump, stopWords, type DueStop } from "./street-bus-stops.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock, type RoadTrafficPose } from "./street-traffic-placement.ts";

const nodes: number[] = [], links: number[] = [];
for (let i = 0; i <= 10; i++) { nodes.push(i * 50, 0); if (i) links.push(i - 1, i); }

it("a late bus keeps the stop it still has to make, stands there as long as asked and then forgets it", () => {
  const stops: DueStop[] = [];
  for (const tick of [10, 11, 12, 13]) noteStop(stops, { stop: "zoo", stopName: "Zoo" }, 40, tick);
  noteStop(stops, {}, 60, 14);
  assert.equal(stops.length, 1);
  assert.equal(stopAhead(stops, 30), 10);
  assert.deepEqual(stopWords(stops), { stop: undefined, stopName: undefined, nextStop: "zoo", nextStopName: "Zoo" });
  assert.deepEqual(stopsAfterJump(stops), [], "a jump puts the bus on its timetable, which has left this stop");
  let stood = 0;
  while (stops.length && stood < 100) { standAtStop(stops, 40, true, .5, 1); stood += .5; if (stops.length) assert.equal(stopWords(stops).stop, "zoo"); }
  assert.equal(stood, 3);
  assert.equal(stopAhead(stops, 40), Infinity);
});

it("a bus held up by traffic dwells at its stop when it gets there and catches up without a jump", () => {
  const laneZ = .56 * PEOPLE_SCALE, clock = roadClock();
  const view = buildSessionRoadTraffic({ signals: [] as never, road: { nodes: nodes.join(","), links: links.join(",") } })!;
  // Its timetable: 6 m/s, at the stop from second 20 to second 30. Another vehicle stands in its lane until second 24.
  const planned = (s: number): number => 150 + 2.5 * (s < 20 ? s : s < 30 ? 20 : s - 10);
  let stood = 0, before = 150, last = 0, lateBy = 0;
  for (let j = 0; j <= 100 * 15; j++) {
    const s = j / 15, t = s / 15;
    const bus: RoadTrafficPose = { id: "line-bus/1", mode: "bus", at: [planned(s), ROAD_Y, laneZ], heading: 0, scale: PEOPLE_SCALE, ...(s >= 20 && s < 30 && { stop: "zoo", stopName: "Zoo" }) };
    const other: RoadTrafficPose = { id: "line-bus/2", mode: "bus", at: [185, ROAD_Y, laneZ], heading: 0, scale: PEOPLE_SCALE, waiting: true };
    const road = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: { from: 0, every: 60, counts: { car: Array(16).fill(0) } } } });
    const out = appendRoadTrafficPoses(view, s < 24 ? [bus, other] : [bus], { seed: "late", ...road }, [-1e6, 1e6, -1e6, 1e6], road.tick, PEOPLE_SCALE, "city").find((p) => p.id === bus.id)!;
    const x = out.at![0]!;
    assert.ok(Math.abs(x - before) * CITY_UNIT < 25 / 15, `jumped ${((x - before) * CITY_UNIT).toFixed(1)} m at second ${s.toFixed(1)}`);
    if ((out as { stop?: unknown }).stop) { stood += 1 / 15; assert.ok(Math.abs(x - 200) * CITY_UNIT < 3, `at its stop at ${x.toFixed(1)}`); }
    if (s === 23) lateBy = (planned(s) - x) * CITY_UNIT;
    before = x; last = planned(s) - x;
  }
  assert.ok(lateBy > 10, `the other bus held it up by ${lateBy.toFixed(1)} m`);
  assert.ok(stood > 9 && stood < 12, `stood ${stood.toFixed(1)} s of 10`);
  assert.ok(Math.abs(last) * CITY_UNIT < 3, `still ${(last * CITY_UNIT).toFixed(1)} m behind`);
});

it("a bus that ends where another one stands queues behind it on its line, not beside it on the pavement", () => {
  const laneZ = .56 * PEOPLE_SCALE, clock = roadClock(), at = (x: number, id: string): RoadTrafficPose => ({ id, mode: "bus", at: [x, ROAD_Y, laneZ], heading: 0, scale: PEOPLE_SCALE, waiting: true });
  const view = buildSessionRoadTraffic({ signals: [] as never, road: { nodes: nodes.join(","), links: links.join(","), halves: links.map(() => "4").join("") } })!;
  const road = clock({ renderTick: 0, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: { from: 0, every: 60, counts: { car: Array(16).fill(0) } } } });
  const out = appendRoadTrafficPoses(view, [at(200, "line-bus/1"), at(198, "line-bus/2")], { seed: "queue", ...road }, [-1e6, 1e6, -1e6, 1e6], road.tick, PEOPLE_SCALE, "city");
  const [first, second] = ["line-bus/1", "line-bus/2"].map((id) => out.find((p) => p.id === id)!.at!);
  assert.ok(Math.abs(second![2]! - laneZ) < .05, `it stands ${((second![2]! - laneZ) * CITY_UNIT).toFixed(1)} m beside its line`);
  assert.ok((first![0]! - second![0]!) * CITY_UNIT > 8.4, `only ${((first![0]! - second![0]!) * CITY_UNIT).toFixed(1)} m behind`);
});
