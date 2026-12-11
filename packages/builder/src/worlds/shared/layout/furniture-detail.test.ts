import { strict as assert } from "node:assert";
import { test } from "vitest";
import { anchorsOnly, citySolids } from "./city-solids.ts";
import { books, diningChair, floorLamp, patternedRug, pottedPlant, table, tint } from "./furniture-detail.ts";
import { fridge, kitchenRun } from "./kitchen-detail.ts";

const span = (points: readonly (readonly number[])[], axis: number): [number, number] =>
  [Math.min(...points.map((p) => p[axis]!)), Math.max(...points.map((p) => p[axis]!))];

test("a colour tints darker or lighter within range", () => {
  assert.equal(tint("#808080", .5), "#404040");
  assert.equal(tint("#c0c0c0", 2), "#ffffff");
});

test("a table stands on four legs under its board, and a chair's back turns with its heading", () => {
  const m = citySolids();
  table(m, 0, 0, 1.2, .8, .78, "#c69d6d");
  const thin = (f: (typeof m.faces)[number]): boolean => [0, 2].every((axis) => { const [a, b] = span(f.points, axis); return b - a < .06; });
  const legs = m.faces.filter((f) => thin(f) && span(f.points, 1)[0] < .2);
  assert.ok(legs.length >= 16, "four legs of four sides: " + legs.length);
  assert.ok(Math.abs(span(m.faces.flatMap((f) => f.points), 1)[1] - .78) < 1e-9, "the board's top is at its height");
  // Facing +z the back stands toward -z; turned to face -z it stands toward +z.
  const back = (heading: number): number => {
    const c = citySolids();
    diningChair(c, 0, 0, heading, "#7a5236", "#b5875b");
    const high = c.faces.flatMap((f) => f.points).filter((p) => p[1]! > .8);
    return high.reduce((sum, p) => sum + p[2]!, 0) / high.length;
  };
  assert.ok(back(Math.PI / 2) < -.15 && back(-Math.PI / 2) > .15);
});

test("books fill their shelf without passing its end, and a run keeps to its length", () => {
  const m = citySolids();
  books(m, -.5, .5, 1, 0, .25, .3, -7);
  const xs = span(m.faces.flatMap((f) => f.points), 0);
  assert.ok(xs[0] >= -.5 - 1e-9 && xs[1] <= .5 + 1e-9 && m.faces.length > 60, "books " + xs + " " + m.faces.length);
  const k = citySolids();
  kitchenRun(k, { x: 0, back: -1, length: 2.4, carcass: "#3f5a66", worktop: "#c49a66", sink: true, hob: true });
  fridge(k, 1.6, -1, .7, 1.7, .7);
  const kx = span(k.faces.flatMap((f) => f.points), 0), kz = span(k.faces.flatMap((f) => f.points), 2);
  assert.ok(kx[0] >= -1.23 && kx[1] <= 1.96 && kz[0] >= -1 - 1e-9 && kz[1] <= -.25, "kitchen " + kx + " " + kz);
});

test("detail draws nothing where only anchors are wanted", () => {
  for (const draw of [
    () => table(anchorsOnly, 0, 0, 1, 1, .78, "#c69d6d"), () => diningChair(anchorsOnly, 0, 0, 0, "#000000", "#ffffff"),
    () => floorLamp(anchorsOnly, 0, 0), () => pottedPlant(anchorsOnly, 0, 0), () => patternedRug(anchorsOnly, 0, 0, 2, 1, "#91aaa0"),
  ]) draw();
  assert.equal(anchorsOnly.faces.length, 0);
});
