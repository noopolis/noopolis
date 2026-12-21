import assert from "node:assert/strict";
import { test } from "vitest";
import { bedMotion, bone, restSkeleton, skinPoint, sleeperMatrices, type BedCover } from "../layout/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

const cover = (side: number): BedCover => ({ id: "pair", width: 2.08, length: 1.81, height: .25, offset: side * .37, edge: side });

test("one continuous duvet moves only on the side getting up", () => {
  const camera = { w: 800, h: 800, scale: 215, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  const frame = (exit: number) => {
    const poses = [-1, 1].map(side => ({ id: String(side), mode: "walk", posture: "sleeping", at: [0, 0, .37 * side],
      bed: bedMotion(cover(side), String(side), 1410, side > 0 ? exit : 0) }));
    const traffic = trafficInstances(poses, "modern", {}, undefined, () => "person");
    const parts = robotBodyFrame(camera, cityMesh(), null, traffic, Infinity, null, { tick: 2 }).traffic!;
    const covers = parts.filter(p => p.id === "duvet/pair");
    assert.equal(covers.length, 1);
    const sheet = covers[0]!;
    assert.ok("pose" in sheet && sheet.pose);
    assert.ok(parts.some(p => p.mesh.skin?.rest.kind === "standing" && "pose" in p && p.pose));
    // Measure the actual cloth over the inner knee, where folding the other side used to expose it.
    const surface = sheet.mesh.faces.flatMap(f => f.points).filter(p => Math.abs(p[0]! + .71) < .024 && p[2] === 0);
    assert.ok(surface.length);
    for (const point of surface) {
      const weights = sheet.mesh.skin!.weights!.get(point)!;
      const [x, y] = skinPoint(point, ...weights, sheet.pose);
      assert.ok(Math.abs(x + .71) < .03 && y > .29);
    }
    return sheet.pose;
  };
  const rest = frame(0), up = frame(.7);
  assert.deepEqual(rest.slice(12, 24), up.slice(12, 24));
  assert.ok(up[27]! < rest[27]! - .6);
});

test("partners start face to face, spoon, and turn independently across midnight", () => {
  const turns = (m: number) => [-1, 1].map(side => bedMotion(cover(side), String(side), m).roll);
  assert.deepEqual(turns(1410), [1, -1]);
  assert.deepEqual(turns(60), [1, 1]);
  assert.deepEqual(turns(1440), turns(0));
  const counts = [0, 0];
  for (let m = 1; m < 420; m++) {
    const prev = turns(m - 1), changed = turns(m).map((r, i) => r !== prev[i]);
    assert.ok(!changed.every(Boolean));
    changed.forEach((v, i) => { if (v) counts[i]!++; });
  }
  assert.ok(counts.every(n => n >= 3 && n <= 9));
});

test("the waking body sits on the edge with its feet on the floor before it stands", () => {
  const measures = { armZ: .12, legZ: .05, legR: .05, tune: 1 }, rest = restSkeleton("standing", measures);
  for (const side of [-1, 1]) {
    const at = (progress: number, joint: number) => {
      const pose = sleeperMatrices({ rest, measures }, bedMotion(cover(side), "resident", 410, progress), 1, 0);
      return skinPoint(rest.joints[joint]!, joint, joint, pose);
    };
    for (let i = 42; i <= 69; i++) for (const foot of bone.foot) {
      const [, y, z] = at(i / 100, foot);
      if (z * side + .37 < 1.04) assert.ok(y > .025, "heels clear the mattress during the swing");
    }
    const hip = at(.74, bone.pelvis);
    assert.ok(Math.abs(hip[2] * side + .37 - .94) < .02);
    assert.ok(at(1, bone.pelvis)[1] > hip[1] + .1);
    for (const foot of bone.foot) assert.ok(Math.abs(at(.74, foot)[1] + .25 - .062) < .02);
  }
});
