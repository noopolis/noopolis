import { test } from "vitest";
import assert from "node:assert/strict";
import { matesOf, restPlaceOf, type Resting } from "./body-rest-acting.ts";

// Two people on one sofa facing +x (turn [1, 0]): +z is each one's right.
const sitter = (id: string, z: number, more: Partial<Resting> = {}): Resting =>
  ({ id, at: [0, .5, z], scale: 1.2, turn: [1, 0], posture: "seated", rest: { kind: "sofa" }, ...more });

test("two sofa sitters side by side are mates, each on the other's side, the gap in model units", () => {
  const mates = matesOf([sitter("mara", 0), sitter("julian", .9)]);
  assert.deepEqual(mates.get("mara"), { id: "julian", side: 1, gap: .75 });
  assert.deepEqual(mates.get("julian"), { id: "mara", side: -1, gap: .75 });
});

test("only the nearest sitter on the same sofa, facing the same way, is a mate", () => {
  assert.equal(matesOf([sitter("a", 0), sitter("b", .9, { turn: [-1, 0] })]).size, 0, "facing each other");
  assert.equal(matesOf([sitter("a", 0), sitter("b", 2)]).size, 0, "beyond a sofa's length");
  assert.equal(matesOf([sitter("a", 0), sitter("b", .9, { at: [.4, .5, .9] })]).size, 0, "one ahead of the other");
  assert.equal(matesOf([sitter("a", 0), sitter("b", .9, { at: [0, .8, .9] })]).size, 0, "on another seat height");
  assert.equal(matesOf([sitter("a", 0), sitter("b", .9, { rest: { kind: "chair" } })]).size, 0, "on a chair");
  assert.equal(matesOf([sitter("a", 0), sitter("b", -.6), sitter("c", 1)]).get("a")?.id, "b");
});

test("furniture measures reach the acting in the body's own units, and standing bodies pose only at a stove", () => {
  assert.deepEqual(restPlaceOf("seated", { kind: "sofa", back: .5, front: 1 }, 2), { kind: "sofa", back: .25, front: .5 });
  assert.deepEqual(restPlaceOf("seated", undefined, 1), { kind: "chair" });
  assert.deepEqual(restPlaceOf("seated", { kind: "stove", top: 1 }, 1), { kind: "chair" });
  assert.deepEqual(restPlaceOf("sleeping", { kind: "sofa" }, 1), { kind: "bed" });
  assert.deepEqual(restPlaceOf("working", { kind: "stove", top: 1.5 }, 2), { kind: "stove", top: .75 });
  assert.equal(restPlaceOf("working", { kind: "table" }, 1), undefined);
  assert.equal(restPlaceOf("standing", undefined, 1), undefined);
});
