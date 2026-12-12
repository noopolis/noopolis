import assert from "node:assert/strict";
import { test } from "vitest";
import { applausesOn } from "@noopolis/model";
import type { WindowSpot } from "../three/facade-window-spots.ts";
import { neighbourPose, neighboursFor, type Neighbour } from "./street-applause.ts";

const almagro = { timeZone: "America/Argentina/Buenos_Aires", city: "buenos-aires-almagro" };
const spot = (i: number): WindowSpot => ({ id: `b${i}`, building: i, at: [i, 3, 0], heading: 0, out: [1, 0], balcony: i % 2 === 0, storey: 2,
  reach: i * .2, wall: [i, 3, 0], half: .25, head: 1.12, tight: false });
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

test("a neighbour steps from the room to the window, looks out, claps, and steps back in", () => {
  const people = neighboursFor(spots, applausesOn(almagro, "2020-03-25")[0]!);
  const framed = people.find((n) => !n.spot.balcony && n.join > 10)!;
  assert.equal(neighbourPose(framed, framed.appear - .1, 1), undefined, "indoors before");
  assert.equal(neighbourPose(framed, framed.leave + 2, 1), undefined, "indoors after");
  const act = (t: number): string => (neighbourPose(framed, t, 1)!["rest"] as { act: string }).act;
  assert.equal(act(framed.join - .5), "window", "looks out before joining");
  assert.ok(["applaud", "cheer"].includes(act((framed.join + framed.leave) / 2)));
  const mid = neighbourPose(framed, (framed.join + framed.leave) / 2, 1)!;
  assert.deepEqual(mid.at, framed.spot.at, "at the window");
  assert.ok((neighbourPose(framed, framed.appear + .3, 1)!.at?.[0] ?? 0) < framed.spot.at[0], "comes from the back of the room");
  assert.ok((mid.scale ?? 1) * 1.22 <= framed.spot.head, "the head clears the window's top");
});

test("a custom with pots gives some neighbours a pan", () => {
  const occasion = applausesOn({ timeZone: "Europe/London" }, "2020-04-02")[0]!;
  assert.ok(neighboursFor(spots, occasion).some((n) => n.act === "pots"));
});
