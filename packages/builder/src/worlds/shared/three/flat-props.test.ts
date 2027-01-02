import assert from "node:assert/strict";
import { test } from "vitest";
import { Box3, Euler, Quaternion, Vector3 } from "three";
import { armTurns, clothesOf, jointsOf, pressed, sitters, skinned, Surface, type Sitter } from "./flat-sit-test-support.ts";
import type { HandProp } from "./flat-fingers.ts";
import { bookFrame, makeProp, propFrame, propMatrix } from "./flat-props.ts";
import { restLegLength, restSkeleton, type SeatSurfaces } from "../layout/index.ts";
import { handContact } from "./flat-hand-data.ts";
import { poseResident } from "./flat-rig.ts";
import { mattressTop } from "./flat-furniture.ts";

const bodies = [await clothesOf(false), await clothesOf(true)] as const;
/** Parts of the way from the evening to the joke, none of them an end; the way back is the same (below). */
const parts = Array.from({ length: 19 }, (_, i) => (i + 1) / 20), corners = (prop: HandProp): Vector3[] => {
  const at = makeProp(prop).mesh(undefined as never).geometry.getAttribute("position");
  return Array.from({ length: at.count }, (_, i) => new Vector3().fromBufferAttribute(at, i));
};
const things = { phone: corners("phone"), controller: corners("controller") };
/** The corners of what one of them holds, in metres of the room (flat-sit-test-support.ts). */
const thingOf = (who: Sitter): Vector3[] => {
  const prop = who.draw.prop as "phone" | "controller", place = propMatrix(propFrame(prop, who.draw.time, .42, who.draw.lounge));
  return things[prop].map((p) => { const at = p.clone().applyMatrix4(place); return at.setX(who.left - at.x); });
};
/** How near a thing comes to a part of a body; below 0 the skin gives way. */
const nearest = (thing: readonly Vector3[], to: Surface): number => Math.min(...thing.map((p) => to.gap(p.x, p.y, p.z)));
const handOf = (who: Sitter, side: 1 | -1, { places, bones }: ReturnType<typeof skinned>): Surface => {
  const body = bodies[who.tall ? 1 : 0], base = side > 0 ? 6 : 30;
  return new Surface(places, body.index, (k) => bones[k]! > base + 3 && bones[k]! < base + 24);
};

test("on the way no arm is wrung, no wrist bent, no elbow stretched, and nothing presses into anything", () => {
  for (const seconds of [3.1, 41]) for (const done of parts) {
    const two = sitters(seconds, { joke: true, done }), at = `at ${seconds}, ${done} of the way`;
    assert.deepEqual(pressed(bodies, two), [], at);
    for (const who of two) for (const side of [1, -1] as const) {
      const { shoulder, wrist, bent, elbow } = armTurns(who, side), name = `${who.id} ${side > 0 ? "left" : "right"} ${at}`;
      assert.ok(shoulder < 37, `${name}: ${shoulder.toFixed(0)} degrees wrung at the shoulder`);
      assert.ok(wrist < 31, `${name}: ${wrist.toFixed(0)} degrees wrung at the wrist`);
      assert.ok(bent < 45, `${name}: the wrist is bent ${bent.toFixed(0)} degrees`);
      assert.ok(elbow > 25 && elbow < 145, `${name}: the elbow is at ${elbow.toFixed(0)} degrees`);
    }
  }
});

test("her hand holds the phone alike all the while she turns it", () => {
  // A fingertip can press the long flat side halfway between two case corners.
  const box = new Box3().setFromPoints(things.phone.slice(0, 24)), p = new Vector3();
  const held = (done: number): number => {
    const [her] = sitters(3.1, { joke: true, done });
    const inverse = propMatrix(her.draw.frame!).invert(), { places, bones } = skinned(bodies[0], her);
    let gap = nearest(thingOf(her), handOf(her, -1, { places, bones }));
    bones.forEach((bone, i) => {
      if (bone < 34 || bone > 53) return;
      p.fromArray(places, 3 * i);
      p.setX(her.left - p.x).applyMatrix4(inverse);
      gap = Math.min(gap, Math.max(box.min.x - p.x, p.x - box.max.x, box.min.y - p.y, p.y - box.max.y, box.min.z - p.z, p.z - box.max.z));
    });
    return gap;
  };
  const still = held(0);
  assert.ok(still < 0, `it is ${(still * 1000).toFixed(1)} mm in her hand`);
  for (const done of [...parts, 1]) assert.ok(Math.abs(held(done) - still) < .001, `${((held(done) - still) * 1000).toFixed(1)} mm more at ${done}`);
});

test("both hands keep the controller above the knees while he looks at her phone", () => {
  for (const done of [0, ...parts, 1]) {
    const him = sitters(3.1, { joke: true, done })[1], thing = thingOf(him);
    const skin = skinned(bodies[1], him);
    for (const side of [-1, 1] as const) {
      const gap = nearest(thing, handOf(him, side, skin));
      assert.ok(gap < .002 && gap > -.009, `hand ${side} is ${gap * 1000} mm away at ${done}`);
    }
    const legs = new Surface(skin.places, bodies[1].index, k => skin.bones[k]! > 58);
    assert.ok(nearest(thing, legs) > .005, "the handles clear the thighs");
  }
});

test("the way begins and ends in the two still poses, and is the same there and back", () => {
  const far = (a: Sitter, b: Sitter): number => Math.max(...a.data.map((v, i) => Math.abs(v - b.data[i]!)));
  for (const seconds of [0, 7.4]) for (const who of [0, 1] as const) {
    const evening = sitters(seconds)[who], joke = sitters(seconds, { joke: true })[who], way = (done: number, there = true) => sitters(seconds, { joke: there, done })[who];
    assert.deepEqual(way(0).data, evening.data);
    assert.deepEqual(way(0, false).data, joke.data);
    assert.ok(far(way(1 - 1e-4), joke) < 3 && far(way(1 - 1e-4, false), evening) < 3);
    // Whole numbers, 32,767 to the turn: at most the last one differs.
    for (const done of parts) assert.ok(far(way(done), way(1 - done, false)) < 2, `${evening.id} at ${done}`);
  }
});

test("the elbows follow the hands smoothly as they hold the controller", () => {
  const arms = (done: number) => {
    const [, him] = sitters(3.1, { joke: true, done });
    return ([1, -1] as const).flatMap(side => {
      const { elbow, wrist } = jointsOf(him, side);
      return [elbow, wrist];
    });
  };
  let before = arms(0);
  for (let i = 1; i <= 200; i++) {
    const now = arms(i / 200);
    now.forEach((p, k) => assert.ok(p.distanceTo(before[k]!) < .012, `arm joint ${k} jumps at ${i / 200}`));
    before = now;
  }
});

test("the open book follows both wrists while the reader stands and turns", () => {
  const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
  const rest = restSkeleton("seated", measures), data = new Int16Array(67 * 8);
  const metre = .59;
  for (const tall of [false, true]) for (let tick = 0; tick <= 24; tick++) {
    const surfaces = { seat: .31, floor: .022, settled: tick / 24, stand: [.24, 0, -.09], facing: [.8, 0, .6] } satisfies SeatSurfaces;
    const frame = bookFrame(propFrame("book", 0, mattressTop), surfaces, metre, tall);
    const size = poseResident(data, {
      id: "reader", character: "", measures, rest, legs: restLegLength(rest), metre, time: 0,
      surfaces, fittedHands: true, fittedSeat: true, blink: false, talk: 0, prop: "book", frame,
    }, tall) / metre;
    const turn = new Quaternion().setFromEuler(new Euler(frame.tilt, frame.yaw, 0, "YXZ"));
    for (const left of [false, true]) {
      const grip = handContact(tall, left ? "bookLeft" : "bookRight")!;
      const goal = new Vector3(...grip.propFromWrist.position).multiplyScalar(size).applyQuaternion(turn)
        .add(new Vector3(-frame.x, frame.y + surfaces.floor / metre, frame.z));
      const wrist = new Vector3().fromArray(data, (left ? 11 : 35) * 8 + 4).multiplyScalar(size * 4 / 32767);
      assert.ok(goal.distanceTo(wrist) < .001, JSON.stringify({ tall, tick, left, goal, wrist }));
    }
    if (!tick) assert.ok(frame.y > 1.1 && frame.z > .55);
  }
});
