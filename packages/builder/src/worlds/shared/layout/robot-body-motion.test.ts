// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { robotBodyMotion, robotMotionPoint } from "./robot-body-motion.ts";
import { detailedRobotParts, robotPillowHeight, robotPillowOffset, simpleSleepingRobot } from "../three/robot-body.ts";
import { robotHardware } from "./robot-hardware.ts";

const id = "spindle-003";
const hardware = robotHardware(id);
const points = mesh => mesh.faces.flatMap(face => face.points);

test("the same fractional observation restores the same movement on pause, seek and replay", () => {
  const sampled = robotBodyMotion(id, "seated", 3.125);
  assert.equal(robotBodyMotion(id, "seated", undefined), null);
  assert.equal(robotBodyMotion(id, "seated", NaN), null);
  assert.notDeepEqual(robotBodyMotion(id, "seated", 3.4), sampled);
  assert.notDeepEqual(robotBodyMotion("patch-004", "seated", 3.125), sampled);
  assert.deepEqual(robotBodyMotion(id, "seated", 3.125), sampled);

  const frames = Array.from({ length: 121 }, (_, i) => robotBodyMotion(id, "working", i / 8));
  assert.ok(frames.some(f => f.headYaw === 0) && frames.some(f => Math.abs(f.headYaw) > .08));
  assert.ok(frames.some(f => f.deformation[1] === 0) && frames.some(f => Math.abs(f.deformation[1]) > .014));
  assert.ok(frames.every(f => Math.abs(f.deformation[0]) <= .014 && Math.abs(f.headYaw) <= .12));
  assert.equal(robotBodyMotion(id, "standing", 3.125).deformation[1], 0);
  for (const tick of [0, .5, 4]) {
    const sleep = robotBodyMotion(id, "sleeping", tick);
    assert.equal(sleep.headYaw, 0);
    assert.deepEqual(sleep.deformation.slice(1), [0, 1]);
  }
});

test("breathing and desk work hold the boots, seat, mattress and pillow in place", () => {
  const upright = [.014, .022, 0], sleep = [.02, 0, 1];
  for (const anchor of [[.04, .012, .13], [-.022, .366, .12], [.225, .36, .154]]) {
    assert.deepEqual(robotMotionPoint(anchor, upright), anchor);
  }
  for (const anchor of [[.045, 0, .1], [robotPillowOffset, robotPillowHeight, 0], [-.54, .18, .13]]) {
    assert.deepEqual(robotMotionPoint(anchor, sleep), anchor);
  }
  const chest = [0, .67, 0], lyingChest = [0, .26, 0];
  assert.ok(robotMotionPoint(chest, upright)[1] > chest[1] + .008);
  assert.ok(robotMotionPoint(lyingChest, sleep)[1] > lyingChest[1] + .014);
  const left = robotMotionPoint([.467, .776, -.179], upright);
  const right = robotMotionPoint([.467, .776, .179], upright);
  assert.ok(right[1] - left[1] > .033, "the working hands alternate");
  for (const part of detailedRobotParts(hardware).slice(1)) {
    for (const p of points(part)) {
      assert.ok(Math.abs(robotMotionPoint(p, upright)[1] - p[1] - .014) < 1e-8, "head attachments move together");
    }
  }
});

test("both levels of detail lie face up on the same mattress and pillow", () => {
  const high = detailedRobotParts(hardware, "sleeping"), low = simpleSleepingRobot(hardware);
  assert.equal(detailedRobotParts({ ...hardware }, "sleeping"), high);
  assert.equal(simpleSleepingRobot({ ...hardware, finish: 0 }), low);
  assert.ok(low.vertices.length / 18 < 160);
  for (const shape of [high.flatMap(points), points(low)]) {
    const xs = shape.map(p => p[0]), ys = shape.map(p => p[1]);
    assert.ok(Math.max(...xs) - Math.min(...xs) > 1.13);
    assert.ok(Math.max(...ys) < .53);
    assert.equal(Math.min(...ys), 0);
  }
  for (const front of [high[2], low]) {
    const eyes = front.faces.filter(f => f.paint.emissive);
    assert.ok(eyes.length > 0);
    assert.ok(eyes.every(f => f.points.every(([, y]) => y > .41)));
  }
  for (const helmet of [high[1], low]) {
    const pillow = helmet.faces.find(f => f.points.every(([, y]) => Math.abs(y - robotPillowHeight) < 1e-8));
    assert.ok(pillow);
    const center = pillow.points.reduce((n, [x]) => n + x, 0) / pillow.points.length;
    assert.ok(Math.abs(center - robotPillowOffset) < 1e-8);
  }
});
