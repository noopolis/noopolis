import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { passingTrains, runFront } from "../layout/city-map-trains.ts";
import { hallPassings } from "../layout/berlin-friedrichstrasse-passing.ts";
import { berlinFriedrichstrasseLiveInstances, CLOCK_POSTS, friedrichstrasseTrack } from "./berlin-friedrichstrasse-live.ts";

const map = cityMap("berlin"), scenery = passingTrains(map);
const context = (renderTick: number, minute: number) => ({
  cityId: "berlin", map, services: undefined, vehicles: [], scenery, renderTick, tickSeconds: 5, simSecondsOfDay: minute * 60,
});

describe("Friedrichstraße's clocks and screens over the regional platforms", () => {
  it("stay out of the Default and Pixel looks", () => {
    for (const look of ["current", "pixel"] as const) assert.deepEqual(berlinFriedrichstrasseLiveInstances(context(0, 720), look), []);
  });

  it("show the time that runs, and a train on every screen", () => {
    const now = berlinFriedrichstrasseLiveInstances(context(0, 720), "detailed"), later = berlinFriedrichstrasseLiveInstances(context(24, 722), "detailed");
    assert.equal(now.filter(({ id }) => id.includes("clock")).length, CLOCK_POSTS.length + 2);
    assert.equal(now.filter(({ id }) => id.startsWith("departure-board/")).length, 4);
    now.forEach((item, i) => assert.notEqual(item.mesh, later[i]!.mesh, `${item.id} stands still`));
  });

  it("shine white by day and calmer after dark", () => {
    const glare = (minute: number): number => Math.max(...berlinFriedrichstrasseLiveInstances(context(0, minute), "detailed")
      .filter(({ id }) => id.startsWith("departure-board/")).flatMap(({ mesh }) => mesh!.vertices.filter((_, i) => i % 6 === 5).map((blue) => -3 - blue)));
    // Past 1.5 the shader takes a lit letter for car paint, and white turns yellow.
    assert.ok(glare(720) > 1.2 && glare(720) < 1.5, `noon ${glare(720)}`);
    assert.ok(glare(1320) < 0.7, `22:00 ${glare(1320)}`);
  });

  it("announce a train just as its front comes into the hall", () => {
    const [next] = hallPassings(scenery, friedrichstrasseTrack, 0, 5).filter(({ atPlatform }) => !atPlatform);
    assert.ok(next, "a train is announced");
    const train = scenery.find(({ id }) => next.vehicleId.startsWith(id + "/"))!, pass = friedrichstrasseTrack(train)!;
    const number = Number(next.vehicleId.split("/").at(-1)), middle = train.reverse ? train.path.length - pass.along : pass.along;
    const front = runFront(train, 75, next.remainingTicks - number * train.headway)!;
    assert.ok(Math.abs(front - (middle - 32)) < 0.5, `front at ${front}, hall from ${middle - 32}`);
  });
});
