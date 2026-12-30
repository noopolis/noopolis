import assert from "node:assert/strict";
import { test } from "vitest";
import { RawShaderMaterial, type Mesh, type Object3D } from "three";
import { setRenderLook } from "../../core/index.ts";
import { bedMotion, linenAt, linenFrame, type LinenPlan, type PlacedBed } from "../layout/index.ts";
import { flatDetail, flatPreload, FlatLayer } from "./flat-detail.ts";
import { FlatRoom } from "./flat-room.ts";
import { Fabric } from "./linen-geometry.ts";
import { coverPatches, drape, hamper } from "./linen-cover.ts";
import { mattress, pillows, weights } from "./linen-pad.ts";
import { trafficInstances } from "./traffic-models.ts";

const berths: PlacedBed[] = [-1, 1].map(side => ({ id: String(side), at: [side * .37, .45, .34], heading: -Math.PI / 2, scale: 1,
  cover: { id: "-1", edge: side, length: 1.81, width: 1.86, height: .31, offset: side * .37 } }));
const plan: LinenPlan = { berths, keeper: berths[0]!, habit: "make", start: 452, replace: 562 };

function sample(exit: number, roll: number, seconds = 0, m = 410) {
  const state = linenAt(plan, m);
  const loads = weights(state, new Map(berths.map(b => [b.id, { ...bedMotion(b.cover, b.id, m, exit), roll }])));
  const sheet: number[][] = [], pad: number[][] = [], cases: number[][] = [];
  mattress((x, y, z) => pad.push([x, y, z]), 1.86, loads, 0);
  pillows((x, y, z) => cases.push([x, y, z]), loads, 1.86, state.straight);
  drape((x, y, z) => sheet.push([x, y, z]), 1.86, state, loads, seconds);
  return { sheet, pad, cases };
}

function height(points: number[][], x: number, z: number, radius = .045) {
  return Math.max(...points.filter(p => Math.hypot(p[0]! - x, p[2]! - z) < radius).map(p => p[1]!));
}

test("weight sinks the mattress and the pillow, turning and breathing move the sheet and exit casts it off", () => {
  const back = sample(0, 0), side = sample(0, 1), breath = sample(0, 0, 1), left = sample(1, 0), made = sample(1, 0, 0, 500);
  assert.ok(height(back.cases, -.37, .02) < height(made.cases, -.37, .02) - .014);
  assert.ok(height(back.pad, .37, .48) < height(made.pad, .37, .48) - .027);
  const chest = (frame: typeof back) => height(frame.sheet, .37, .49);
  assert.ok(chest(back) > .25 && chest(side) > chest(back) + .04);
  assert.ok(chest(breath) > chest(back));
  assert.ok(Math.min(...left.sheet.map(p => p[2]!)) > .58);
  assert.deepEqual(left, sample(1, 0, 250, 451));
  assert.ok(chest(made) < .07);
});

test("only the open near Detailed room loads the close surfaces", () => {
  try {
    for (const look of ["current", "pixel", "detailed"] as const) {
      setRenderLook(look);
      assert.equal(flatDetail(2.5), look === "detailed");
      assert.equal(flatDetail(9.5), false);
      assert.equal(flatDetail(9.5, true), look === "detailed");
      assert.equal(flatDetail(10.5, true), false);
      assert.equal(flatDetail(50), false);
      assert.equal(flatPreload(13.5), look === "detailed");
      assert.equal(flatPreload(25), false);
    }
  } finally { setRenderLook("current"); }
});

test("ten visits reuse each grid through a turn, then release the whole bed", () => {
  const material = new RawShaderMaterial();
  const traffic = trafficInstances(berths.map(b => ({ id: b.id, mode: "walk", posture: "sleeping", at: b.at,
    bed: bedMotion(b.cover, b.id, 420) })), "modern", {}, undefined, () => "person");
  const flat = { beds: [linenAt({ ...plan, habit: "wash" }, 420)], fixtures: [], near: true };
  for (let i = 0; i < 10; i++) {
    const room = new FlatRoom(), parts: Object3D[] = [], again: Object3D[] = [];
    room.update(flat, traffic, [], 0);
    room.emit(parts, material);
    let freed = 0, bytes = 0;
    for (const part of parts as Mesh[]) {
      const g = part.geometry;
      g.addEventListener("dispose", () => freed++);
      for (const a of Object.values(g.attributes)) bytes += a.array.byteLength;
      bytes += g.index!.array.byteLength;
      assert.ok(g.getAttribute("position").array.every(Number.isFinite));
    }
    assert.ok(bytes > 0 && bytes < 1024 * 1024);
    room.update(flat, traffic, [], 1);
    room.emit(again, material);
    assert.equal(parts.length, 3);
    assert.ok(parts.every((part, j) => part === again[j]));
    room.dispose();
    assert.equal(freed, parts.length);
  }
  material.dispose();
});

test("all edges of the sheet connect neighbouring stitches with the top face up", () => {
  const bed = plan.keeper, state = linenAt(plan, 500);
  const material = new RawShaderMaterial(), fabric = new Fabric(coverPatches, bed, material);
  fabric.update(point => drape(point, 1.86, state, weights(state, new Map()), 0));
  const points = fabric.geometry.getAttribute("position"), index = fabric.geometry.index!;
  let up = 0;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map(n => index.getX(n)) as [number, number, number];
    for (const n of [b, c]) {
      assert.ok(Math.abs(points.getX(a) - points.getX(n)) < .05);
      assert.ok(Math.abs(points.getZ(a) - points.getZ(n)) < .075);
    }
    if (fabric.geometry.getAttribute("normal").getY(a) > .5) up++;
  }
  assert.ok(up > index.count * .27);
  fabric.dispose(); material.dispose();
});

test("the woven rim clears the bed frame on both sides, including the overhang beyond the mattress", () => {
  for (const keeper of berths) {
    const { width } = linenFrame(keeper);
    const [basket] = hamper(linenAt({ ...plan, keeper, habit: "wash" }, 480), width / 2);
    const frame = width / 2 + .066;
    assert.ok(keeper.cover.edge * basket - .153 >= frame + .018);
  }
});

test("the simple bed keeps its original sleeping and made image, folds when left and strips on wash day", () => {
  for (const look of ["current", "pixel", "detailed"] as const) {
    setRenderLook(look);
    try {
      const view = new FlatLayer();
      const snapshots = (["make", "wash", "leave"] as const).map(habit => {
        const read = (minute: number) => {
          const state = linenAt({ ...plan, habit }, minute), bodies = { traffic: [], pending: false };
          const room = view.prepare({ beds: [state], fixtures: [], near: false }, [], bodies, 0);
          assert.equal(room, undefined);
          assert.equal(bodies.pending, false);
          assert.equal(view.visible(null, false), null);
          const hidden = view.visible(null, true);
          assert.ok(!hidden?.has("bedding/-1/pad"));
          return [!!hidden?.has("bedding/-1/sheet"), bodies.traffic.length];
        };
        return [read(420), read(451), read(475), read(600)];
      });
      const original = [false, 0], folded = [true, 1], bare = [true, 0];
      if (look !== "detailed") assert.deepEqual(snapshots, Array(3).fill(Array(4).fill(original)));
      else assert.deepEqual(snapshots, [[original, folded, original, original], [original, folded, bare, original], [original, folded, folded, folded]]);
      view.dispose();
    } finally { setRenderLook("current"); }
  }
});

test("the bare ticking has shallow dimples and adjacent stitches stay close in the keeper's hands", () => {
  const state = { ...linenAt({ ...plan, habit: "wash" }, 455), gather: .81 };
  const loads = weights(state, new Map()), shades: number[] = [];
  mattress((x, _y, z, _color, shade) => {
    if (Math.abs(x) < .7 && z > 0 && z < 1.5) shades.push(shade!);
  }, 1.86, loads, 1);
  assert.ok(Math.max(...shades) - Math.min(...shades) < .02);
  const sheet: number[][] = [], stride = coverPatches[0][0] + 1;
  drape((x, y, z) => sheet.push([x, y, z]), 1.86, state, loads, 0);
  for (const [i, p] of sheet.entries()) {
    for (const j of [i % stride === 0 ? i : i - 1, i - stride]) {
      if (j >= 0) assert.ok(Math.hypot(...p.map((v, k) => v - sheet[j]![k]!)) < .011);
    }
  }
});

test("the hem spans both elbows as they move outwards halfway through a turn", () => {
  for (const roll of [-.5, 0, .5]) {
    const { sheet } = sample(0, roll, 5);
    for (const edge of [-1, 1]) {
      const row = sheet.filter(p => Math.abs(p[0]! - .606 * edge) < .02 && p[2]! >= .38 && p[2]! <= .41);
      assert.ok(row.length > 0 && row.every(p => p[1]! >= .23), edge + " at " + roll);
    }
  }
});

test("the pillow centres and the foot of the duvet follow both sleepers", () => {
  const { cases, sheet } = sample(0, 0);
  for (const side of [-1, 1]) {
    const centre = cases[(side < 0 ? 0 : 2 * 29 * 19) + 9 * 29 + 14]!;
    assert.ok(Math.abs(centre[0]! - side * .37) < .001);
    assert.ok(Math.abs(centre[2]! - .064) < .001);
    assert.ok(centre[1]! < .13);
    assert.ok(height(sheet, side * .37, 1.68, .035) > .3);
  }
});

test("the shared cover drops between occupied berths without collapsing on the shoulders", () => {
  const state = linenAt(plan, 180);
  for (const minute of [180, 190, 1415]) {
    const loads = weights(state, new Map(berths.map(b => [b.id, bedMotion(b.cover, b.id, minute)])), .709);
    const sheet: number[][] = [];
    drape((x, y, z) => sheet.push([x, y, z]), 1.86, state, loads, 0, true);
    const middle = sheet.filter(p => Math.abs(p[0]!) < .01 && p[2]! > .44 && p[2]! < .92);
    assert.ok(middle.length && Math.max(...middle.map(p => p[1]!)) < .07);
    for (const side of [-.37, .37]) assert.ok(height(sheet, side, .39) > .244);
  }
});
