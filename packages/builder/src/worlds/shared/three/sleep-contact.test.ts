import assert from "node:assert/strict";
import { test } from "vitest";
import { Quaternion, Vector3 } from "three";
import { bedMotion, restLegLength, restSkeleton, rigTargets, sleeperMatrices, type Triple } from "../layout/index.ts";
import { poseResident, tuckedIn } from "./flat-rig.ts";
import type { Hold, Night, Position } from "./sleep-poses.ts";
import { nightMatrices } from "./sleep-skin.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const rest = restSkeleton("standing", measures), skin = { rest, measures };
function motion(side: number, size: number, pose: Position, phase = 1) {
  const facing = pose === "reaching";
  const to: Hold = { pose, direction: -side, contact: facing ? "facing" : "apart", behind: false };
  const from: Hold = { pose: "back", direction: side, contact: "apart", behind: false };
  const night: Night = { side, lane: side * .52, size, other: 2 - size, strength: 1, to, from, phase };
  const cover = { edge: side, width: 1.86, height: .3, length: 1.81, id: "bed", offset: side * .37 };
  return { ...bedMotion(cover, String(side), 180), night };
}

function resident(side: number, size: number, pose: Position, phase = 1) {
  const sleep = motion(side, size, pose, phase), tall = size > 1, data = new Int16Array(67 * 8);
  const draw = tuckedIn({ id: String(side), character: "", measures, rest, legs: restLegLength(rest), blink: true,
    talk: 0, time: 0, pose: sleeperMatrices(skin, sleep, 1, 0) }, sleep);
  draw.pillow = [0, 0, 0];
  draw.metre = 1;
  const scale = poseResident(data, draw, tall, undefined, size);
  function point(index: number, v: Vector3) {
    const o = 8 * index;
    const turn = new Quaternion().fromArray(data, o).normalize();
    const p = v.applyQuaternion(turn).add(new Vector3().fromArray(data, o + 4).multiplyScalar(4 / 32767)).multiplyScalar(scale);
    return new Vector3(-p.x, p.y, -p.z);
  }
  const wrist = tall ? new Vector3(side * .483, 1.065, .177) : new Vector3(side * .438, 1.013, .139);
  const palm = tall ? new Vector3(side * .091, -.083, .058) : new Vector3(side * .055, -.095, .071);
  const i = side > 0 ? 0 : 1;
  const elbow = point(i ? 32 : 8, tall ? new Vector3(side * .351, 1.191, -.01) : new Vector3(side * .324, 1.138, -.001));
  const arm = point(i ? 34 : 10, wrist.clone());
  const hand = point(i ? 34 : 10, wrist.add(palm));
  const bend = hand.clone().sub(arm).angleTo(arm.clone().sub(elbow));
  const knees = [1, -1].map(s => point(s > 0 ? 60 : 63,
    tall ? new Vector3(s * .151, .501, .001) : new Vector3(s * .125, .463, .027)));
  return { hand, knees, bend };
}

function ordinary(side: number, size: number, pose: Position, phase = 1) {
  const sleep = motion(side, size, pose, phase), scale = size * 1.58, unit = 1 / .71;
  const matrices = nightMatrices(skin, sleep.night, scale, unit, unit, 1, 0, sleeperMatrices(skin, sleep, scale, 0));
  const targets = rigTargets(rest, matrices);
  const local = ([x, y, z]: Triple) => new Vector3(sleep.night.lane + scale * z, scale * y, (.34 - .064) * unit - scale * x);
  return { hand: local(targets.arms[side > 0 ? 0 : 1].tip), knees: targets.legs.map(leg => local(leg.middle)) };
}

for (const draw of [ordinary, resident]) {
  test(draw.name + " partners meet at the posed hand tips at mixed sizes", () => {
    for (const [a, b] of [[.88, 1.12], [1.12, .88], [1, 1]] as const) {
      const left = draw(-1, a, "reaching").hand, right = draw(1, b, "reaching").hand;
      assert.ok(left.distanceTo(right) < .005, JSON.stringify({ left, right }));
      assert.ok(left.x <= .001 && right.x >= -.001);
    }
  });

  test(draw.name + " prone and curled knees clear the mattress throughout a turn", () => {
    for (const size of [.88, 1.12]) for (const pose of ["curled", "stomach"] as const) {
      for (let step = 0; step <= 10; step++) {
        const { knees } = draw(-1, size, pose, step / 10);
        const limit = step && step < 10 ? .015 : .005;
        for (const k of knees) assert.ok(k.y + limit >= .054 * size, JSON.stringify({ pose, size, step, k }));
      }
    }
  });
}

test("the raised wrist follows the forearm instead of folding back at the cuff", () => {
  for (const size of [.88, 1, 1.12]) for (const side of [-1, 1]) {
    const { hand, bend } = resident(side, size, "stomach");
    assert.ok(bend < Math.PI / 6, "wrist bent by " + bend);
    assert.ok((hand.x - side * .52) * side < -.13 * size, "keep the hand on the face side");
  }
});
