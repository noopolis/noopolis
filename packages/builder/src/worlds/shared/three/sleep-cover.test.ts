import { Mesh, RawShaderMaterial, type Object3D } from "three";
import { FlatRoom } from "./flat-room.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { bedMotion, linenAt, type LinenPlan, type PlacedBed } from "../layout/index.ts";
import { drape, coverPatches } from "./linen-cover.ts";
import { mattress, pillows, weights } from "./linen-pad.ts";
import { type Contact, type Hold, type SleeperMotion, type Support } from "./sleep-poses.ts";

function bed(contact: Contact, size: number, metre: number, phase = 1, supports?: Support[]) {
  const berths: PlacedBed[] = [-1, 1].map(side => ({ id: String(side), scale: 1, at: [0, 0, 0], heading: 0,
    cover: { edge: side, height: .3, width: 1.86, length: 1.81, id: "bed", offset: .37 * side } }));
  const plan: LinenPlan = { berths, keeper: berths[0]!, habit: "make", start: 440, replace: 550 };
  const state = linenAt(plan, 180);
  const people = new Map<string, SleeperMotion>();
  for (const b of berths) {
    const side = b.cover.edge, lane = b.cover.offset / metre;
    const to: Hold = { pose: "side", direction: side, contact, behind: side > 0 };
    const from: Hold = { pose: "back", direction: -side, contact: "apart", behind: false };
    people.set(b.id, { ...bedMotion(b.cover, b.id, 180), night: { side, lane, size, other: size, strength: 1, to, from, phase, ...(supports && { supports }) } });
  }
  const loads = weights(state, people, metre);
  const vertices: number[][] = [], pad: number[][] = [], cases: number[][] = [];
  mattress((...v) => pad.push(v.slice(0, 3) as number[]), 1.86, loads, 0);
  pillows((...v) => cases.push(v.slice(0, 3) as number[]), loads, 1.86, 0);
  const stride = coverPatches[0][0] + 1;
  drape((x, y, z) => vertices.push([x, y, z]), 1.86, state, loads, 0, true);
  assert.equal(vertices.length, stride * (coverPatches[0][1] + 1));
  return { state, loads, pad, cases, vertices, stride, at: (i: number, j: number) => vertices[(34 + i) * stride + j]! };
}

test("a turn separates pillow pressure from cover supports once per sleeper", () => {
  let reads = 0;
  const nape = { x: .28, z: .1, low: .02, get height() { reads++; return 0; } };
  const turning = bed("backs", 1, .709, .4, [nape]);
  assert.equal(reads, 2);
  const free = bed("backs", 1, .709, .4, []);
  assert.deepEqual(turning.vertices, free.vertices);
  assert.notDeepEqual(turning.cases, free.cases);
});

test("a shared cover spans close shoulders, bows between separate ones and has a turned edge", () => {
  for (const metre of [.709, 1]) {
    const close = bed("backs", 1, metre), apart = bed("apart", 1, metre);
    assert.ok(close.at(0, 6)[1]! / metre > .42);
    assert.ok(apart.at(0, 6)[1]! < close.at(0, 6)[1]! - .055);
    assert.ok(apart.at(0, 6)[1]! > .09);
    assert.ok(Math.abs(apart.at(-1, 6)[1]! + apart.at(1, 6)[1]! - 2 * apart.at(0, 6)[1]!) < .026);
    assert.ok(close.at(0, 3)[1]! - close.at(0, 0)[1]! >= .02);
  }
});

test("shoulder, hip and knee supports stay under the fabric on thin and broad bodies throughout a turn", () => {
  for (const size of [.88, 1.1]) for (const phase of [0, .2, .4, .6, .8, 1]) {
    const unit = .709, frame = bed("backs", size, unit, phase);
    for (const p of frame.loads) {
      const body = p.body!;
      const column = (x: number) => Math.round(unit * x / .983 * 34);
      const points = (x: number, z: number) => {
        let q = frame.at(column(x), 3);
        for (let j = 4; j < frame.stride; j++) {
          const v = frame.at(column(x), j);
          if (Math.abs(v[2]! - z) < Math.abs(q[2]! - z)) q = v;
        }
        return q[1]! / unit;
      };
      const limit = phase === 0 || phase === 1 ? .005 : .015;
      const shoulder = points(body.across, .064 + .285 * size * unit);
      const hip = points(body.x, .064 + .71 * size * unit);
      const knee = points(body.left.x, .064 + body.left.z * unit);
      assert.ok(shoulder + limit > (.30 + .16 * body.side) * size);
      assert.ok(hip + limit > (.254 + .083 * body.bend) * size);
      assert.ok(knee + limit > (.186 + .101 * body.bend) * size);
      assert.ok(frame.pad.some(v => Math.abs(v[0]! - p.x) < .06 && v[1]! < -.02));
    }
  }
});

test("the first fold keeps the colour, lift and position of every flat stitch", () => {
  const { state, loads } = bed("shoulder", 1.1, .709, .6, [
    { x: .21, z: .38, low: .12, height: .53 },
    { x: -.25, z: .94, low: .18, height: .37 },
  ]);
  const draw = (fold: number) => {
    const values: number[] = [];
    drape((x, y, z, rgb, shade, lift) => values.push(x, y, z, ...rgb, shade!, lift!),
      1.86, state, loads.map(p => ({ ...p, fold })), 1.7, true);
    return values;
  };
  const flat = draw(0), released = draw(1e-10);
  assert.equal(flat.length, released.length);
  let largest = 0;
  for (let i = 0; i < flat.length; i++) largest = Math.max(largest, Math.abs(flat[i]! - released[i]!));
  assert.ok(largest < 1e-8, "jump at release " + largest);
  draw(.65);
  assert.deepEqual(draw(0), flat);
});

test("the open room draws every stitch, including both ends of the folded edge", () => {
  const bed: PlacedBed = { id: "a", at: [0, .3, 0], heading: 0, scale: 1,
    cover: { edge: 1, height: .3, width: 1.86, length: 1.81, id: "a", offset: 0 } };
  const state = linenAt({ berths: [bed], keeper: bed, habit: "make", start: 440, replace: 550 }, 180);
  const flat = { near: true, beds: [state], fixtures: [] };
  const room = new FlatRoom(), material = new RawShaderMaterial(), objects: Object3D[] = [];
  try {
    room.update(flat, [], [], 0);
    room.emit(objects, material);
    const sheet = objects[1];
    assert.ok(sheet instanceof Mesh);
    const position = sheet.geometry.getAttribute("position");
    const stride = coverPatches[0][0] + 1;
    assert.equal(position.count, stride * 69);
    for (let i = 0; i < position.count; i += stride) {
      assert.ok(Math.abs(position.getX(i) - position.getX(i + stride - 1)) < .07);
      assert.ok(position.getZ(i + stride - 1) > 1.8);
      assert.ok(position.getY(i + 3) - position.getY(i) > .019);
    }
  } finally { room.dispose(); material.dispose(); }
});

test("the pillow case closes along the full perimeter", () => {
  const { cases } = bed("apart", 1, .709), count = 29 * 19;
  for (let i = 0; i < count; i++) {
    if (i < 29 || i >= count - 29 || i % 29 === 0 || i % 29 === 28) assert.deepEqual(cases[i], cases[i + count]);
  }
});

test("an empty berth leaves the duvet supported by the other sleeper through a turn", () => {
  const metre = .709;
  for (const side of [-1, 1]) for (const phase of [0, .25, .5, .75, 1]) {
    // Include the high elbow of a curled sleeper in the line of sight from the foot.
    const elbow = { x: .66 * side, z: .512, low: .39, height: .376 + .217 * phase };
    const { state, loads } = bed("apart", 1, metre, phase, [elbow]);
    const sleeper = loads.find(p => p.side === side)!;
    const vacant = weights(state, new Map(), metre).find(p => p.side !== side)!;
    const body = sleeper.body!;
    const seam: number[][] = [], empty: number[] = [];
    let index = 0;
    drape((x, y, z) => {
      if (index++ % (coverPatches[0][0] + 1) === 3) seam.push([x / metre, y / metre, (z - .064) / metre]);
      if (Math.abs(x - vacant.x) < .02) empty.push(y / metre);
    }, 1.86, state, [sleeper, vacant], 0, true);
    const gap = (p: number[]) => Math.abs(p[0]! - body.across);
    const [, height, along] = seam.sort((a, b) => gap(a) - gap(b))[0]!;
    assert.ok(along! > .36 && along! < .61, "fold at chest " + along);
    for (const [x, y, z] of seam) {
      if (Math.abs(x! - body.across) < .13) assert.ok(y! < .22 + .8 * z!, "fold obscures face " + [y, z]);
    }
    assert.ok(height! >= .26 && height! < .65, "fold over shoulder " + height);
    assert.ok(Math.max(...empty) < .15);
  }
});
