import assert from "node:assert/strict";
import { test } from "vitest";
import { applausesOn, emptySociety } from "@noopolis/model";
import type { StreetScene } from "../layout/street-scene.ts";
import type { WindowSpot } from "../three/facade-window-spots.ts";
import { neighbourPose, neighboursFor, neighbourStage, streetApplause, type Neighbour } from "./street-applause.ts";
import { windowLeaves, type OpenedWindow } from "./window-leaves.ts";

const almagro = { timeZone: "America/Argentina/Buenos_Aires", city: "buenos-aires-almagro" };
const spot = (i: number): WindowSpot => ({ id: `b${i}`, building: i, at: [i, 3, 0], heading: 0, out: [1, 0], balcony: i % 2 === 0, storey: 2,
  reach: i * .2, wall: [i, 3, 0], half: .25, sill: .3, head: 1.12, slide: false, tight: false });
const spots = Array.from({ length: 200 }, (_, i) => spot(i));
const joined = (people: readonly Neighbour[], t: number): number => people.filter((n) => n.join <= t && t <= n.leave).length;

test("one or two start, the block joins within a minute or so, claps at a peak, then goes back in by turns", () => {
  const occasion = applausesOn(almagro, "2020-03-25")[0]!;
  const people = neighboursFor(spots, occasion);
  assert.ok(people.length > 140, `${people.length} of ${spots.length} lit windows join`);
  // The build-up: two alone just before the hour, a few soon after, nearly everyone within about a minute and a half.
  assert.equal(joined(people, 0), 2, "two start it");
  assert.ok(joined(people, 12) < people.length * .25, "the block has not joined yet");
  const peak = joined(people, 100);
  assert.ok(peak > people.length * .85, `${peak} clapping at the peak`);
  // The fade: by the end most have gone in, and all soon after.
  assert.ok(joined(people, 175) < peak * .6 && joined(people, 175) > 0, "they go in by turns");
  assert.equal(joined(people, 240), 0);
  // Out of step: joins spread over the minute.
  assert.ok(new Set(people.map((n) => Math.round(n.join))).size > 40);
  assert.ok(people.some((n) => n.act === "cheer") && people.some((n) => n.act === "applaud"));
  assert.ok(!people.some((n) => n.act === "pots"), "Buenos Aires clapped and cheered; pots were for the cacerolazos");
});

test("a neighbour steps from the room to the window, opens it, leans out to clap, shuts it and steps back in", () => {
  const people = neighboursFor(spots, applausesOn(almagro, "2020-03-25")[0]!);
  const framed = people.find((n) => !n.spot.balcony && n.join > 10)!;
  assert.equal(neighbourPose(framed, framed.appear - .1, 1), undefined, "indoors before");
  assert.equal(neighbourPose(framed, framed.leave + 3, 1), undefined, "indoors after");
  const act = (t: number): string => (neighbourPose(framed, t, 1)!["rest"] as { act: string }).act;
  assert.equal(act(framed.join - .5), "window", "looks out before joining");
  assert.ok(["applaud", "cheer"].includes(act((framed.join + framed.leave) / 2)));
  const mid = neighbourPose(framed, (framed.join + framed.leave) / 2, 1)!;
  assert.deepEqual(mid.at?.map((n) => +n.toFixed(6)), [framed.spot.at[0] + .12, framed.spot.at[1], framed.spot.at[2]], "up at the open window's sill");
  assert.ok((neighbourPose(framed, framed.appear + .3, 1)!.at?.[0] ?? 0) < framed.spot.at[0], "comes from the back of the room");
  assert.ok((mid.scale ?? 1) * 1.22 <= framed.spot.head, "the head clears the window's top");
  // The window opens once they reach it, before they join, and they lean out over the sill; then it shuts behind them.
  const stage = (t: number) => neighbourStage(framed, t)!, sill = (t: number) => (neighbourPose(framed, t, 1)!["rest"] as { sill?: number }).sill;
  assert.deepEqual([stage(framed.appear + .5).open, sill(framed.appear + .5)], [0, undefined], "shut while they come to it");
  assert.equal(stage(framed.join - .2).open, 1, "open before they clap");
  assert.ok(sill((framed.join + framed.leave) / 2)! > 0, "leaning out over the sill");
  assert.ok(stage(framed.leave + 1.6).open < 1 && stage(framed.leave + 1.6).open > 0, "shutting it after");
  assert.equal(sill(framed.leave + .1), undefined, "back in from the sill to shut it");
});

test("a window's casements swing out from the wall, a block's sash slides behind its fixed half", () => {
  const w: OpenedWindow = { wall: [0, 3, 0], out: [1, 0], half: .3, lo: .3, hi: 1.12, slide: false };
  const shut = windowLeaves("w", w, 0), open = windowLeaves("w", w, 1);
  assert.equal(shut.length, 2);
  // Shut, each leaf runs along the wall from its jamb; open, it points out from the wall.
  for (const leaf of shut) assert.ok(Math.abs(Math.cos(leaf.heading ?? 0)) < 1e-9);
  for (const leaf of open) assert.ok(Math.cos(leaf.heading ?? 0) > .75, "swung out from the wall");
  assert.ok(open.every((leaf) => (leaf.at?.[1] ?? 0) >= 3.3 - .1), "hung in the window, not below it");
  const sash = windowLeaves("b", { ...w, slide: true }, 1);
  assert.ok(sash.every((leaf) => (leaf.at?.[2] ?? 0) <= 0), "the sash slid over to the fixed half");
});

test("a custom with pots gives some neighbours a pan", () => {
  const occasion = applausesOn({ timeZone: "Europe/London" }, "2020-04-02")[0]!;
  assert.ok(neighboursFor(spots, occasion).some((n) => n.act === "pots"));
});

test("constructing streetApplause does not trigger lazy house floor planning", () => {
  let levelsRead = 0;
  const frame = {
    get levels(): number[] {
      levelsRead++;
      return [0, 3];
    },
  };
  const city = {
    mapCity: "athens",
    places: new Map([["home-1", { kind: "house", floor: 0, building: { x: 10, z: 20, frame } }]]),
  } as unknown as StreetScene;
  const applause = streetApplause(city, emptySociety("athens"), 1);
  assert.equal(levelsRead, 0, "house frame.levels is not read during mount");
  assert.deepEqual(applause.poses(600, 0), []);
  assert.equal(levelsRead, 0, "house frame.levels stays unread when no applause occasion applies");
});
