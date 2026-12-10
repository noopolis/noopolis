import { test } from "vitest";
import assert from "node:assert/strict";
import { bodyLookIds, bodyLookResolver } from "@noopolis/model";
import { lookModel } from "./body-look-models.ts";
import { trafficInstances } from "./traffic-models.ts";

test("every look but the robot has a plain and a near model with its gait, on its feet", () => {
  for (const look of bodyLookIds) {
    const model = lookModel(look, "agent-7");
    if (look === "robot") { assert.equal(model, undefined); continue; }
    assert.ok(model, look);
    assert.ok(model.mid.gait && model.near.gait, look + " has a gait");
    assert.ok(model.near.faces.length >= model.mid.faces.length, look + " is more detailed close up");
    assert.ok(model.mid.faces.length < 220, look + " stays light for crowds: " + model.mid.faces.length + " faces");
    const lowest = Math.min(...model.mid.faces.flatMap((face) => face.points.map((p) => p[1] ?? 0)));
    assert.ok(lowest > -.02, look + " stands on the ground");
    for (const pose of ["seated", "sleeping"] as const) assert.ok(lookModel(look, "agent-7", pose)?.mid.faces.length, look + " " + pose);
  }
});

test("the same id always wears the same variant, and people vary", () => {
  assert.equal(lookModel("person", "a")?.mid, lookModel("person", "a")?.mid);
  const shapes = new Set(Array.from({ length: 200 }, (_, i) => lookModel("person", "p" + i)?.mid));
  assert.ok(shapes.size >= 20 && shapes.size <= 24, String(shapes.size));
  const paints = new Set(Array.from({ length: 200 }, (_, i) => String(lookModel("dog", "d" + i)?.ink)));
  assert.ok(paints.size >= 5);
});

test("walkers wear the world's looks; without a mix they stay robots", () => {
  const poses = [{ id: "a", mode: "walk", at: [0, 0, 0] as [number, number, number], moving: true, stride: .4 }];
  const [robot] = trafficInstances(poses);
  assert.equal(robot?.body?.look, undefined);
  const looks = bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "cat" }] });
  const [cat] = trafficInstances(poses, "modern", {}, undefined, looks);
  assert.equal(cat?.body?.look?.look, "cat");
  assert.equal(cat?.mesh, cat?.body?.look?.mid);
  assert.ok((cat?.scale ?? 1) < .5 && cat?.step !== 0);
});

test("a person rides a bike in the robot's place, and a dog leaves the robot on it", () => {
  const poses = [{ id: "bike", mode: "cycle", driver: "a", at: [0, 0, 0] as [number, number, number], moving: true }];
  const [robot] = trafficInstances(poses);
  const [person] = trafficInstances(poses, "modern", {}, undefined, bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "person" }] }));
  const [dog] = trafficInstances(poses, "modern", {}, undefined, bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "dog" }] }));
  assert.equal(person?.body?.look?.look, "person");
  assert.notEqual(person?.mesh, robot?.mesh);
  assert.equal(dog?.mesh, robot?.mesh);
});
