// Folds the sheets of a car and looks at them: steel keeps its length and breaks along lines, sheets part only where they
// end, a bumper loses its hold on one side, and what stands behind the crumple zone stays.
import assert from "node:assert/strict";
import { test } from "vitest";
import { crash, type CrashThing } from "./car-crash.ts";
import { CarFolds, type CarPanel } from "./car-panels.ts";
import type { CarBody } from "./car-shell.ts";

const body: CarBody = { half: .8125, nose: 1.94, tail: -1.95, mass: 1040, axles: [1.13, -1.38], track: 1.37 };
const wall: CrashThing = { at: [0, 1], half: [4, 1], heading: 0 }, post: CrashThing = { at: [0, 0], radius: .09 };
const folds = (thing: CrashThing, kmh: number, x = 0, seed = 7): CarFolds => new CarFolds(crash({ cars: [{ body, at: [x, -8], heading: 0, speed: kmh / 3.6 }], things: [thing], seed }).cars[0]!.wreck, body);
const go = (f: CarFolds, panel: CarPanel, x: number, y: number, z: number): [number, number, number] => { const out: [number, number, number] = [0, 0, 0]; f.move(panel, x, y, z, out); return [x + out[0], y + out[1], z + out[2]]; };

test("a bonnet pushed back stands up in a ridge and stays about as long as it was", () => {
  for (const [thing, kmh, x] of [[wall, 48, 0], [wall, 30, 0], [post, 45, .3]] as const) {
    const f = folds(thing, kmh, x), line = Array.from({ length: 61 }, (_, i) => go(f, "bonnet", f.front.hit, .85, .95 + .85 * i / 60)), long = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[1] - line[i]![1], p[2] - line[i]![2]), 0), high = Math.max(...line.map(([, y]) => y)) - .85;
    assert.ok(high > .1 && high < .32, `at ${kmh} km/h it stands ${high.toFixed(2)} m up`);
    assert.ok(long > .85 * .72 && long < .85 * 1.15, `it is ${long.toFixed(2)} m long, before .85 m`);
  }
});

test("it folds along few straight lines and is flat between them", () => {
  const f = folds(wall, 48), at = (z: number): number => go(f, "bonnet", .2, .85, z)[1];
  let breaks = 0;
  for (let z = .97; z < 1.78; z += .01) if (Math.abs(at(z + .01) - 2 * at(z) + at(z - .01)) > .003) breaks++;
  assert.ok(breaks >= 3 && breaks <= 10, `${breaks} places where the slope breaks`);
});

test("the cabin stays, the bumper follows what it met, and one end of it comes loose and hangs", () => {
  const f = folds(wall, 48);
  assert.deepEqual(go(f, "inner", .3, .8, .7), [.3, .8, .7]);
  assert.ok(Math.abs(go(f, "front-bumper", 0, .45, 1.93)[2] - (1.93 - f.front.most)) < .04);
  assert.ok(f.front.loose !== 0);
  const u = f.front.loose * .7, end = go(f, "front-loose", u, .20, 1.75), arm = go(f, "front-loose", u, .5, 1.33);
  assert.ok(end[1] < .12 && end[1] > 0 && Math.abs(end[0]) > .8, `its end lies at ${end.map((v) => v.toFixed(2)).join()}`);
  assert.ok(Math.abs(arm[1] - .5) < .05);
  assert.equal(folds(wall, 12).front.loose, 0, "a slow bump leaves it on");
});

test("every place of the outside belongs to one sheet", () => {
  const f = folds(wall, 48);
  assert.deepEqual([[0, .85, 1.4], [.75, .7, 1.2], [.8, .6, 0], [.8, .7, -1], [0, .8, -1.85], [0, .4, 1.9], [0, .4, -1.9], [0, 1.4, 0]].map(([x, y, z]) => f.panel(x!, y!, z!)), ["bonnet", "wing", "door", "quarter", "hatch", "front-bumper", "rear-bumper", "inner"]);
});
