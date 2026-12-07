import assert from "node:assert/strict";
import { test } from "vitest";
import { robotBodyMotion, robotMotionPoint } from "./robot-body-motion.ts";
import type { BodyMotion } from "./robot-body-motion.ts";
import type { CityMesh } from "../three/city-mesh.ts";
import { detailedRobotParts, robotPillowHeight, robotPillowOffset, simpleSleepingRobot } from "../three/robot-body.ts";
import { robotHardware } from "./robot-hardware.ts";

const id = "spindle-003";
const hardware = robotHardware(id);
const points = (mesh: CityMesh): (readonly number[])[] => mesh.faces.flatMap(face => face.points);
// A sample that must exist: the motion model answers for every finite tick.
function sampleAt(posture: string, tick: number): BodyMotion {
  const motion = robotBodyMotion(id, posture, tick);
  assert.ok(motion);
  return motion;
}

test("the same fractional observation restores the same movement on pause, seek and replay", () => {
  const sampled = robotBodyMotion(id, "seated", 3.125);
  assert.equal(robotBodyMotion(id, "seated", undefined), null);
  assert.equal(robotBodyMotion(id, "seated", NaN), null);
  assert.notDeepEqual(robotBodyMotion(id, "seated", 3.4), sampled);
  assert.notDeepEqual(robotBodyMotion("patch-004", "seated", 3.125), sampled);
  assert.deepEqual(robotBodyMotion(id, "seated", 3.125), sampled);

  const frames = Array.from({ length: 121 }, (_, i) => sampleAt("working", i / 8));
  assert.ok(frames.some(f => f.headYaw === 0) && frames.some(f => Math.abs(f.headYaw) > .08));
  assert.ok(frames.some(f => f.deformation[1] === 0) && frames.some(f => Math.abs(f.deformation[1]) > .014));
  assert.ok(frames.every(f => Math.abs(f.deformation[0]) <= .014 && Math.abs(f.headYaw) <= .12));
  assert.equal(sampleAt("standing", 3.125).deformation[1], 0);
  for (const tick of [0, .5, 4]) {
    const sleep = sampleAt("sleeping", tick);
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
  assert.ok((robotMotionPoint(chest, upright)[1] ?? 0) > (chest[1] ?? 0) + .008);
  assert.ok((robotMotionPoint(lyingChest, sleep)[1] ?? 0) > (lyingChest[1] ?? 0) + .014);
  const left = robotMotionPoint([.467, .776, -.179], upright);
  const right = robotMotionPoint([.467, .776, .179], upright);
  assert.ok((right[1] ?? 0) - (left[1] ?? 0) > .033, "the working hands alternate");
  for (const part of detailedRobotParts(hardware).slice(1)) {
    for (const p of points(part)) {
      assert.ok(Math.abs((robotMotionPoint(p, upright)[1] ?? 0) - (p[1] ?? 0) - .014) < 1e-8, "head attachments move together");
    }
  }
});

test("both levels of detail lie face up on the same mattress and pillow", () => {
  const high = detailedRobotParts(hardware, "sleeping"), low = simpleSleepingRobot(hardware);
  assert.equal(detailedRobotParts({ ...hardware }, "sleeping"), high);
  assert.equal(simpleSleepingRobot({ ...hardware, finish: 0 }), low);
  assert.ok(low.vertices.length / 18 < 160);
  for (const shape of [high.flatMap(points), points(low)]) {
    const xs = shape.map(p => p[0] ?? 0), ys = shape.map(p => p[1] ?? 0);
    assert.ok(Math.max(...xs) - Math.min(...xs) > 1.13);
    assert.ok(Math.max(...ys) < .53);
    assert.equal(Math.min(...ys), 0);
  }
  for (const front of [high[2], low]) {
    assert.ok(front);
    const eyes = front.faces.filter(f => f.paint.emissive);
    assert.ok(eyes.length > 0);
    assert.ok(eyes.every(f => f.points.every(([, y = 0]) => y > .41)));
  }
  for (const helmet of [high[1], low]) {
    assert.ok(helmet);
    const pillow = helmet.faces.find(f => f.points.every(([, y = 0]) => Math.abs(y - robotPillowHeight) < 1e-8));
    assert.ok(pillow);
    const center = pillow.points.reduce((n, [x = 0]) => n + x, 0) / pillow.points.length;
    assert.ok(Math.abs(center - robotPillowOffset) < 1e-8);
  }
});

test("a standing body on a square talks with its hands, listens with its head and browses around", () => {
  const sample = (activity: string): BodyMotion[] => Array.from({ length: 160 }, (_, i) => {
    const motion = robotBodyMotion(id, "standing", i / 8, activity);
    assert.ok(motion);
    return motion;
  });
  const lift = (m: BodyMotion): number => Math.max(-m.deformation[2], m.deformation[1]);
  const talking = sample("talking"), listening = sample("listening"), browsing = sample("browsing");
  assert.ok(talking.some(m => lift(m) > .6), "a talker raises a forearm well up");
  assert.ok(talking.some(m => m.deformation[1] > .2), "the other hand joins in now and then");
  assert.ok(listening.some(m => Math.abs(m.headYaw) > .3), "a listener glances between the others");
  assert.ok(browsing.some(m => Math.abs(m.headYaw) > .45) && browsing.some(m => lift(m) > .5), "a browser looks around and points");
  for (const m of [...talking, ...listening, ...browsing]) assert.ok(m.deformation[2] < 0 && Math.abs(m.headYaw) < .6);
  assert.equal(robotBodyMotion(id, "seated", 3, "talking")?.deformation[2], 0, "only standing bodies gesture");
  assert.equal(robotBodyMotion(id, "standing", 3, "dancing")?.deformation[2], 0, "unknown activities keep the idle glance");
});

test("a gesture swings the forearm forward and up and leaves the body, legs and head in place", () => {
  const gesture = [.01, .5, -.9];
  const rightHand = robotMotionPoint([.035, .40, .27], gesture), leftHand = robotMotionPoint([.035, .40, -.27], gesture);
  assert.ok((rightHand[0] ?? 0) > .2 && (rightHand[1] ?? 0) > .45, "the right hand comes forward and up");
  assert.ok((leftHand[0] ?? 0) > .1 && (leftHand[1] ?? 0) > .42, "the left hand comes up too");
  assert.ok((leftHand[1] ?? 0) < (rightHand[1] ?? 0), "the right hand rises further");
  for (const still of [[.02, .65, .27], [0, .2, .136], [0, .9, 0], [.04, .012, .13]]) {
    const moved = robotMotionPoint(still, gesture);
    assert.ok(Math.abs((moved[0] ?? 0) - (still[0] ?? 0)) < .02 && Math.abs((moved[1] ?? 0) - (still[1] ?? 0)) < .02, `${still} stays`);
  }
});
