import assert from "node:assert/strict";
import { test } from "vitest";
import { bodyScaleOf } from "@noopolis/model";
import { robotSeatHeight } from "../../../shared/layout/index.ts";
import { streetPose, streetServices } from "./street-movement.ts";

test("street services stay hidden until a traffic distance is known", () => {
  assert.deepEqual(streetServices({ services: [] }, undefined, 1), []);
});

test("a seated visitor's pelvis keeps contact for each body size and street scale", () => {
  const seat = { at: [3, .7, 2] as [number, number, number], interiorScale: 1.4, posture: "seated" as const, heading: 1.2 };
  for (const age of [7, 15, 40]) for (const scale of [.8, 2]) {
    const pose = streetPose({ id: "guest", moving: false }, () => seat, {} as Parameters<typeof streetPose>[2], { age }, scale);
    const drawn = pose.scale! * (pose.child ? bodyScaleOf({ age }) : 1);
    assert.ok(Math.abs(pose.at![1]! + robotSeatHeight * drawn - (seat.at[1] + seat.interiorScale * robotSeatHeight)) < 1e-8);
    assert.equal(pose.heading, seat.heading);
  }
});
