import assert from "node:assert/strict";
import { test } from "vitest";
import { applausesOn } from "@noopolis/model";
import type { WindowSpot } from "../three/facade-window-spots.ts";
import { neighbourPose, neighboursFor } from "./street-applause.ts";

const almagro = { timeZone: "America/Argentina/Buenos_Aires", city: "buenos-aires-almagro" };
const spot = (i: number): WindowSpot => ({ id: `b${i}`, building: i, at: [i, 3, 0], heading: 0, out: [1, 0], balcony: i % 2 === 0, storey: 2, reach: i * .2 });
const spots = Array.from({ length: 200 }, (_, i) => spot(i));

test("neighbours come out in a ripple from the homes, clap for one to four minutes out of step, and go back in", () => {
  const occasion = applausesOn(almagro, "2020-03-25")[0]!;
  const people = neighboursFor(spots, occasion);
  assert.ok(people.length > 60 && people.length <= 140, `${people.length} of ${spots.length} windows`);
  // Ripple: those nearer the homes come out sooner on the whole.
  const near = people.filter((n) => n.spot.reach < 8), far = people.filter((n) => n.spot.reach > 22);
  const mean = (list: typeof people): number => list.reduce((s, n) => s + n.appear, 0) / list.length;
  assert.ok(mean(near) + 20 < mean(far), "the start ripples out");
  assert.ok(new Set(people.map((n) => Math.round(n.appear))).size > people.length / 3, "not all at once");
  for (const n of people) {
    assert.ok(n.leave - n.appear >= 60 && n.leave - n.appear <= 240, "one to four minutes");
    assert.ok(n.appear > -60 && n.appear < 120);
  }
  assert.ok(people.some((n) => n.act === "cheer") && people.some((n) => n.act === "applaud"));
  assert.ok(!people.some((n) => n.act === "pots"), "Buenos Aires clapped and cheered; pots were for the cacerolazos");
  const first = people[0]!;
  assert.equal(neighbourPose(first, first.appear - 1, 1), undefined, "indoors before");
  assert.equal(neighbourPose(first, first.leave + 3, 1), undefined, "indoors after");
  const mid = neighbourPose(first, (first.appear + first.leave) / 2, 1)!;
  assert.deepEqual(mid.at, first.spot.at, "in the window frame");
  assert.equal(mid.posture, "standing");
  assert.ok(["applaud", "cheer"].includes((mid["rest"] as { act: string }).act));
  const stepping = neighbourPose(first, first.appear + .3, 1)!;
  assert.ok((stepping.at?.[0] ?? 0) < first.spot.at[0], "steps out from inside the room");
});

test("a custom with pots gives some neighbours a pan", () => {
  const occasion = applausesOn({ timeZone: "Europe/London" }, "2020-04-02")[0]!;
  assert.ok(neighboursFor(spots, occasion).some((n) => n.act === "pots"));
});
