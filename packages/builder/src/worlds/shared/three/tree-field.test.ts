import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import { pinQuality } from "../../core/index.ts";
import type { AxisView } from "../layout/index.ts";
import { loadTreeAsset, onTreeAssetLoaded, trackTreeLoad, treeAssetsPending, treeAssetVersion } from "./tree-assets.ts";
import { TreeDraws } from "./tree-draws.ts";
import { cellBand, pickTrees, TREE_CARD, TREE_LIMIT, type TreeSource } from "./tree-field.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";

afterEach(() => pinQuality(null));

const view = (scale: number): AxisView => ({ right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale, ox: 100, oy: 100, w: 200, h: 200 });

function field(count = 3): TreeSource {
  const mesh = new Float32Array(18), stride = trafficInstanceFloats;
  return {
    cells: [{ box: [-5, 5, -5, 5], floor: 0, ceiling: 6, trees: Array.from({ length: count }, (_, i) => i) },
      { box: [995, 1005, -5, 5], floor: 0, ceiling: 6, trees: [count] }],
    count: count + 1, stride,
    model: () => mesh,
    instances(day) {
      const data = new Float32Array((count + 1) * stride);
      for (let i = 0; i < count; i++) data.set([5 * (count - i) / count, 0, 0, 6, 1, 0, day], i * stride);
      return data;
    },
  };
}

test("draw one card per distant tree, skip off-screen and subpixel cells, and never fetch distant meshes", () => {
  const source = { ...field(), model: () => assert.fail("distant mesh") };
  for (const scale of [5, .55]) {
    const far = pickTrees(source, view(scale), new Set(), 100, null);
    assert.deepEqual(far.groups.map(g => [g.model, [...g.trees]]), [[TREE_CARD, [0, 1, 2]]]);
    assert.equal(TREE_CARD.length, 2 * 18);
  }
  assert.equal(pickTrees(source, view(.5), new Set(), 100, null).groups.length, 0);
});

test("asks a source for its cells once a frame, however many it has", () => {
  const base = field(), near = base.cells[0]!, cells = [near, ...Array.from({ length: 500 }, () => ({ ...near, trees: [] }))];
  let asked = 0;
  const source: TreeSource = { ...base, get cells() { asked++; return cells; } };
  assert.ok(pickTrees(source, view(40), new Set(), 100, null).groups.length);
  assert.equal(asked, 1);
});

test("a frame that picks what the last did is the last frame, so nothing is uploaded again", () => {
  const source = field();
  const first = pickTrees(source, view(4), new Set(), 100, null);
  assert.equal(pickTrees(source, view(4), new Set(), 100, first), first);
  assert.equal(pickTrees(source, view(5), new Set(), 100, first), first);
  const hidden = pickTrees(source, view(4), new Set([1]), 100, first);
  assert.notEqual(hidden, first);
  assert.deepEqual([...hidden.groups[0]!.trees], [0, 2]);
  const later = pickTrees(source, view(4), new Set([1]), 101, hidden);
  assert.notEqual(later, hidden);
  assert.equal(later.instances[6], 101);
});

test("only the nearest 128 visible trees get meshes even when a dense cell is in view", () => {
  const source = field(256), hidden = new Set([255]);
  const first = pickTrees(source, view(15), hidden, 200, null, 0);
  const ready = pickTrees(source, view(15), hidden, 200, first, 300);
  const mesh = ready.groups.find(g => g.model !== TREE_CARD)!, cards = ready.groups.find(g => g.model === TREE_CARD)!;
  assert.equal(TREE_LIMIT, 128);
  assert.ok(mesh.trees.length > 100 && mesh.trees.length <= TREE_LIMIT);
  assert.ok(mesh.trees.every(id => id >= 127 && id < 255));
  assert.equal(new Set([...mesh.trees, ...cards.trees]).size, 255);
  assert.ok(!cards.trees.includes(255));
  assert.ok(cards.trees.includes(mesh.trees[0]!), "the outer ring has already begun to fade");
  assert.ok(!cards.trees.includes(254), "the nearest tree draws only once");
  assert.equal(pickTrees(source, view(15), hidden, 200, ready, 320), ready);
});

test("a field of gardens keeps more meshes, and only from above", () => {
  const source = { ...field(256), limitFromAbove: 192 }, low: AxisView = { ...view(15), front: [0, .5, Math.sqrt(.75)], down: [0, -Math.sqrt(.75), .5] };
  const meshes = (from: AxisView): number => {
    const first = pickTrees(source, from, new Set(), 200, null, 0), ready = pickTrees(source, from, new Set(), 200, first, 300);
    return ready.groups.find(g => g.model !== TREE_CARD)!.trees.length;
  };
  assert.ok(meshes(view(15)) > TREE_LIMIT && meshes(view(15)) <= 192);
  assert.ok(meshes(low) <= TREE_LIMIT);
});

test("plants under crowns are left out from high above alone", () => {
  const cell = { box: [0, 10, 0, 10], floor: 0, ceiling: 1, trees: [0], own: [52, 5], underCrowns: true } as const;
  assert.equal(cellBand(view(12), cell), -1);
  assert.ok(cellBand(view(12), { ...cell, underCrowns: false }) >= 0);
  assert.equal(cellBand({ ...view(100), h: 780 }, cell), -1);
  assert.ok(cellBand({ ...view(140), h: 780 }, cell) >= 0);
  assert.ok(cellBand({ ...view(12), front: [0, .5, Math.sqrt(.75)], down: [0, -Math.sqrt(.75), .5] }, cell) >= 0);
});

test("a loaded species fades in even with a stationary camera, and both instance streams update on zoom", async () => {
  const revision = treeAssetVersion(), base = field();
  const source = { ...base, model: () => treeAssetVersion() === revision ? TREE_CARD : base.model(0, 0, 0) };
  const first = pickTrees(source, view(12), new Set(), 100, null, 0);
  const loaded = loadTreeAsset("elm");
  assert.ok(treeAssetsPending());
  await loaded;
  assert.ok(!treeAssetsPending());
  const start = pickTrees(source, view(12), new Set(), 100, first, 1);
  assert.equal(start.groups[0]!.model, TREE_CARD);
  assert.ok(start.fading);
  const half = pickTrees(source, view(12), new Set(), 100, start, 111);
  assert.equal(half.groups.length, 2);
  const draws = new TreeDraws();
  for (const draw of draws.draw(half)) assert.equal(draw.getAttribute("itemIdle").getW(0), .5);
  const zoom = pickTrees(source, view(8.25), new Set(), 100, half, 221);
  for (const draw of draws.draw(zoom)) assert.equal(draw.getAttribute("itemIdle").getW(0), .25);
  assert.ok(!zoom.fading);
  const ready = pickTrees(source, view(12), new Set(), 100, zoom, 250);
  assert.equal(ready.groups.length, 1);
  assert.notEqual(ready.groups[0]!.model, TREE_CARD);
  draws.dispose();
});

test("crossing the mesh limit by one tree leaves the rest of the outer ring in transition", () => {
  const source = field(129);
  const pick = (hidden: number[], now: number) => pickTrees(source, view(16), new Set(hidden), 200, null, now);
  pick([], 0);
  const ring = (hidden: number[]) => {
    const mesh = pick(hidden, 300).groups.find(g => g.model !== TREE_CARD)!;
    return mesh.coverage![mesh.trees.indexOf(16)]!;
  };
  assert.ok(Math.abs(ring([]) - ring([0])) <= 1);
});

test("street perspective selects by eye distance within a cell, even when the map origin is far away", () => {
  const source = field();
  const data = source.instances(200);
  for (const [i, z] of [68, 89, 98].entries()) data.set([300, 0, z], i * source.stride);
  const street = { ...source, cells: [{ ...source.cells[0]!, box: [296, 304, 64, 102] as const }], instances: () => data };
  const eye: AxisView = { ...view(1), down: [0, -1, 0], front: [0, 0, 1], perspective: { eye: [300, 3, 100], focal: 100, near: .1, far: 250 } };
  const first = pickTrees(street, eye, new Set(), 200, null, 0);
  const drawn = pickTrees(street, eye, new Set(), 200, first, 300);
  const mesh = drawn.groups.find(g => g.model !== TREE_CARD)!, cards = drawn.groups.find(g => g.model === TREE_CARD)!;
  assert.deepEqual([...mesh.trees], [1, 2]);
  assert.deepEqual([...cards.trees], [0, 1]);
  assert.equal(cards.coverage![1], mesh.coverage![0]);
  assert.ok(mesh.coverage![0]! > 0 && mesh.coverage![0]! < 16);
});

test("turning past the same trees keeps the buffers and shadow key when only their order of distance changes", () => {
  const source = field(), eye = view(15);
  const loaded = pickTrees(source, eye, new Set(), 200, null, 0);
  const drawn = pickTrees(source, eye, new Set(), 200, loaded, 300);
  const moved = pickTrees(source, { ...eye, ox: 25 }, new Set(), 200, drawn, 320);
  assert.equal(moved, drawn);
});

test("the visibility cache preserves past picks and responds to a changing far plane", () => {
  const source = { ...field(1), cells: [{ box: [-5, 5, -45, -35] as const, floor: 0, ceiling: 4, trees: [0] }] };
  const at = (far: number): AxisView => ({
    ...view(10), down: [0,-1,0], front: [0,0,1], perspective: { eye: [0,0,0], near: .1, focal: 200, far },
  });
  const first = pickTrees(source, at(60), new Set(), 100, null)!;
  const second = pickTrees(source, at(30), new Set(), 100, first)!;
  assert.equal(first.groups.length, 1);
  assert.equal(second.groups.length, 0);
  assert.equal(pickTrees(source, at(55), new Set(), 100, first), first);
  assert.equal(pickTrees(source, at(10), new Set(), 100, second), second);
});

test("onTreeAssetLoaded notifies once a tracked tree load finishes and stops after unsubscribe", async () => {
  let calls = 0;
  const stop = onTreeAssetLoaded(() => { calls++; });
  await trackTreeLoad(Promise.resolve());
  assert.equal(calls, 1);
  stop();
  await trackTreeLoad(Promise.resolve());
  assert.equal(calls, 1);
});

test("plants under crowns stay in winter and fade smoothly over altitude in summer without jumping at 60 m", () => {
  const mesh = new Float32Array(18), stride = trafficInstanceFloats;
  const source: TreeSource = {
    cells: [{ box: [-5, 5, -5, 5], floor: 0, ceiling: 1, trees: [0], own: [52, 5], underCrowns: true }],
    count: 1, stride, model: () => mesh,
    instances: () => new Float32Array(stride),
  };
  const aerial = (metres: number): AxisView => ({
    right: [1, 0, 0], down: [0, -0.45 / Math.hypot(1, 0.45), 1 / Math.hypot(1, 0.45)],
    front: [0, 1 / Math.hypot(1, 0.45), 0.45 / Math.hypot(1, 0.45)],
    scale: 30, ox: 640, oy: 360, w: 1280, h: 720,
    perspective: { eye: [0, metres / 2.4, metres * 0.45 / 2.4], focal: 848, near: 0.1, far: 400 },
  });
  // Winter (day 20): covered bushes stay at full coverage all the way from 50 m to 80 m.
  for (const m of [50, 60, 61, 80]) {
    const picked = pickTrees(source, aerial(m), new Set(), 20, null, 500);
    assert.equal(picked.groups.length, 1, `winter ${m}m must stay`);
    assert.equal(picked.groups[0]!.coverage![0], 16, `winter ${m}m full coverage`);
  }
  // Summer (day 170): smooth fade from 50 m to 80 m, at most 2/16 change per metre, reaching 0 above band.
  const shares: number[] = [];
  for (let m = 50; m <= 80; m++) {
    const picked = pickTrees(source, aerial(m), new Set(), 170, null, 500);
    shares.push(picked.groups.length ? picked.groups[0]!.coverage![0]! : 0);
  }
  assert.ok(shares[0]! >= 12, `50m starts mostly visible (${shares[0]})`);
  assert.equal(shares.at(-1), 0, "80m fully culled");
  for (let i = 1; i < shares.length; i++) {
    const drop = shares[i - 1]! - shares[i]!;
    assert.ok(drop >= 0 && drop <= 2, `1m step ${49 + i}->${50 + i}m jumped by ${drop}`);
  }
});

test("phone tier caps aerial tree meshes to the smaller phone limit", () => {
  const source: TreeSource = { ...field(256), limitFromAbove: 112, phoneLimitFromAbove: 56 };
  pinQuality("low");
  const first = pickTrees(source, view(15), new Set(), 200, null, 0);
  const ready = pickTrees(source, view(15), new Set(), 200, first, 300);
  const mesh = ready.groups.find((g) => g.model !== TREE_CARD)!;
  assert.ok(mesh.trees.length <= 56, `phone meshes ${mesh.trees.length} <= 56`);
});

test("aerial screen-point LOD drops small trees and bushes earlier, shares budget, and keeps views below 12 m unchanged", () => {
  const nearTree = new Float32Array(18), nearBush = new Float32Array(36), farBush = new Float32Array(18);
  const stride = trafficInstanceFloats;
  // 20 tall trees (height 6 u), 20 short yard trees (height 2 u), and 1400 bushes (height 0.5 u).
  const makeSource = (bushCount: number): TreeSource => {
    const treesCount = 40, count = treesCount + bushCount;
    const data = new Float32Array(count * stride);
    for (let i = 0; i < 20; i++) data.set([(i % 5) - 2, 0.3, Math.floor(i / 5) - 2, 6, 1, 0], i * stride);
    for (let i = 20; i < 40; i++) data.set([((i - 20) % 5) - 2, 0.3, Math.floor((i - 20) / 5) - 2, 2, 1, 0], i * stride);
    for (let i = 40; i < count; i++) data.set([((i - 40) % 10) - 5, 0.3, Math.floor((i - 40) / 10) * 0.1 - 2, 0.5, 1, 0], i * stride);
    return {
      cells: [
        { box: [-6, 6, -6, 6], floor: 0.3, ceiling: 6.3, trees: Array.from({ length: treesCount }, (_, i) => i) },
        ...(bushCount ? [{ box: [-6, 6, -6, 6] as const, floor: 0.3, ceiling: 0.8, trees: Array.from({ length: bushCount }, (_, i) => treesCount + i), own: [34, 5] as const }] : []),
      ],
      count, stride,
      limitFromAbove: 20, phoneLimitFromAbove: 6,
      screenPointsFromAbove: [155, 225, 110, 220, 300],
      model: (tree, lod) => tree < treesCount ? nearTree : (lod === 1 ? farBush : nearBush),
      instances: () => data,
    };
  };
  const aerial = (metres: number): AxisView => ({
    right: [1, 0, 0], down: [0, -0.45 / Math.hypot(1, 0.45), 1 / Math.hypot(1, 0.45)],
    front: [0, 1 / Math.hypot(1, 0.45), 0.45 / Math.hypot(1, 0.45)],
    scale: 38, ox: 720, oy: 450, w: 1440, h: 900,
    perspective: { eye: [0, 0.3 + metres / 2.4, metres * 0.45 / 2.4], focal: 1060, near: 0.1, far: 600 },
  });
  // At 60 m (~38 px/u): tall trees (~228 px) keep near meshes, short trees (~76 px) drop to cards, bushes (~19 px) use farBush.
  const noBushes = makeSource(0), withBushes = makeSource(1400);
  const pick = (src: TreeSource, v: AxisView) => {
    const f1 = pickTrees(src, v, new Set(), 170, null, 0);
    return pickTrees(src, v, new Set(), 170, f1, 500);
  };
  const a0 = pick(noBushes, aerial(60));
  const mesh0 = a0.groups.find((g) => g.model === nearTree)!;
  assert.ok(mesh0.trees.length > 0 && mesh0.trees.every((id) => id < 20), "short yard trees must drop to cards from 60 m");

  const a1 = pick(withBushes, aerial(60));
  const mesh1 = a1.groups.find((g) => g.model === nearTree);
  assert.ok(!a1.groups.some((g) => g.model === nearBush), "small bushes must use far model from 60 m");
  assert.ok(a1.groups.some((g) => g.model === farBush), "small bushes still draw with far model");
  assert.ok((mesh1?.trees.length ?? 0) < mesh0.trees.length, "visible bush cells must reduce the shared aerial tree mesh budget");

  // Below 12 m (10 m eye height): nothing changes, short trees and bushes both keep their near models.
  const low = pick(withBushes, aerial(10));
  const lowMesh = low.groups.find((g) => g.model === nearTree)!;
  assert.ok(lowMesh.trees.some((id) => id >= 20), "below 12 m short trees keep near meshes");
  assert.ok(low.groups.some((g) => g.model === nearBush), "below 12 m bushes keep near models");
});

test("coverage-only fade ticks keep TreeDraws shadow generation stable", () => {
  const base = field(), cached = base.instances(170);
  const source: TreeSource = { ...base, instances: () => cached };
  const draws = new TreeDraws();
  const f0 = pickTrees(source, view(10), new Set(), 170, null, 0);
  const f1 = pickTrees(source, view(10), new Set(), 170, f0, 50);
  const f2 = pickTrees(source, view(10), new Set(), 170, f1, 100);
  draws.draw(f1);
  const gen = draws.generation;
  draws.draw(f2);
  assert.equal(draws.generation, gen, "1/16 coverage tick on identical trees must not invalidate shadow map");
  const hidden = pickTrees(source, view(10), new Set([0]), 170, f2, 120);
  draws.draw(hidden);
  assert.equal(draws.generation, gen + 1, "changing visible trees must still invalidate shadow map");
  draws.dispose();
});
