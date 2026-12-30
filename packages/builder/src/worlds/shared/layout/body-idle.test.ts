import { test } from "vitest";
import assert from "node:assert/strict";
import type { BodyLookId } from "@noopolis/model";
import { blinking, bodyIdle, idleKindOf, idleSeconds, idleTickSeconds, type IdlePosture } from "./body-idle.ts";
import { habit, hold, pulse, swing, wander } from "./idle-signals.ts";
import { idleChannels, idleLight, idlePoint, isIdlePacked, packIdle, unpackIdle } from "./body-idle-pose.ts";
import { gaitKinds } from "./body-gait.ts";

const looks: readonly BodyLookId[] = ["person", "dog", "cat", "horse", "pigeon", "duck", "coffee-bot", "android", "robot-dog", "counter-bot"];
const postures: readonly IdlePosture[] = ["standing", "seated", "sleeping"];
const ticks = Array.from({ length: 400 }, (_, i) => i * 1.37 + .123);

test("an idle pose is a pure function of the clock and the body: any order, any history, the same pose", () => {
  for (const look of looks) for (const posture of postures) {
    const forward = ticks.map((tick) => bodyIdle(look, "body-7", posture, tick));
    const shuffled = ticks.map((tick, i) => [tick, i] as const).sort((a, b) => Math.sin(a[0] * 91) - Math.sin(b[0] * 91));
    for (const [tick, i] of shuffled) assert.deepEqual(bodyIdle(look, "body-7", posture, tick), forward[i], `${look} ${posture} at ${tick}`);
    // A long jump into the future and back lands on the same pose (a seek or a replay).
    assert.deepEqual(bodyIdle(look, "body-7", posture, 9e5), bodyIdle(look, "body-7", posture, 9e5));
  }
  for (const tick of ticks) assert.equal(blinking("p", tick), blinking("p", tick));
});

test("two bodies of a look do not move in step", () => {
  for (const look of ["person", "dog", "cat"] as const) {
    const a = ticks.map((t) => bodyIdle(look, "a", "standing", t)[idleChannels.yaw]);
    const b = ticks.map((t) => bodyIdle(look, "b", "standing", t)[idleChannels.yaw]);
    assert.ok(a.some((v, i) => Math.abs(v! - b[i]!) > .1), look);
  }
});

test("idle signals stay in range and move smoothly between frames", () => {
  for (const look of ["person", "dog", "cat", "horse"] as const) for (const posture of postures) {
    let last = bodyIdle(look, "smooth", posture, 0);
    for (let tick = 1 / 60; tick < 600; tick += 1 / 60) {
      const now = bodyIdle(look, "smooth", posture, tick);
      for (const [i, v] of now.entries()) {
        assert.ok(v >= -1 && v <= 1, `${look} channel ${i} in range`);
        // A fast beat (a pant, a wag, a scratch) may move up to a fifth of its swing in one frame; nothing jumps.
        assert.ok(Math.abs(v - last[i]!) < .25, `${look} ${posture} channel ${i} jumps at ${tick}: ${last[i]} to ${v}`);
      }
      last = now;
    }
  }
});

test("each kind lives its own idle life", () => {
  const over = (look: BodyLookId, posture: IdlePosture, channel: number): number[] =>
    Array.from({ length: 3000 }, (_, i) => bodyIdle(look, "life-" + look, posture, i * .5)[channel]!);
  const range = (values: number[]): number => Math.max(...values) - Math.min(...values);
  assert.ok(range(over("person", "standing", idleChannels.breath)) > 1, "people breathe");
  assert.ok(range(over("person", "standing", idleChannels.shift)) > .5, "people shift their weight");
  assert.ok(Math.max(...over("person", "standing", idleChannels.sip).map(Math.abs)) > .8, "people lift a hand to the face");
  assert.ok(Math.max(...over("person", "standing", idleChannels.stretch)) > .8, "people stretch");
  assert.equal(Math.max(...over("person", "seated", idleChannels.stretch)), 0, "nobody stretches seated");
  assert.equal(Math.max(...over("person", "sleeping", idleChannels.yaw).map(Math.abs)), 0, "sleepers keep their heads still");
  assert.ok(range(over("dog", "standing", idleChannels.tail)) > 1, "dogs wag");
  assert.ok(Math.max(...over("dog", "standing", idleChannels.scratch)) > .8, "dogs scratch");
  assert.ok(Math.max(...over("dog", "standing", idleChannels.lie)) > .95, "dogs lie down");
  assert.ok(Math.max(...over("dog", "standing", idleChannels.pitch)) > .8, "dogs sniff the ground");
  assert.ok(Math.max(...over("cat", "standing", idleChannels.paw)) > .9, "cats groom a paw");
  assert.ok(Math.max(...over("cat", "standing", idleChannels.lie)) > .95, "cats curl up");
  assert.ok(Math.max(...over("horse", "standing", idleChannels.pitch)) > .9, "horses graze");
  assert.ok(range(over("coffee-bot", "standing", idleChannels.light)) > 1, "machines pulse their lights");
  assert.equal(idleKindOf("android"), "machine");
  assert.ok(Array.from({ length: 2000 }, (_, i) => blinking("eyes", i * .05)).filter(Boolean).length > 10, "people blink");
});

test("walking keeps to what a walker also does", () => {
  for (const tick of ticks) {
    const person = bodyIdle("person", "w", "standing", tick, true), dog = bodyIdle("dog", "w", "standing", tick, true);
    assert.equal(person[idleChannels.shift], 0);
    assert.equal(person[idleChannels.sip], 0);
    assert.equal(dog[idleChannels.lie], 0);
    assert.equal(dog[idleChannels.scratch], 0);
  }
});

test("signals hold no state and keep their promises", () => {
  for (let t = 0; t < 500; t += .37) {
    assert.ok(Math.abs(wander(t, .3, .2)) <= 1 && Math.abs(swing(t, .3, .2)) <= 1);
    const p = pulse(t, [2, 6], .25, .4);
    assert.ok(p >= 0 && p <= 1);
    assert.ok(Math.abs(hold(t, [1, 3], .2, .1)) <= 1);
    const h = habit(t, [8, 20], [{ weight: 1, lasts: 4 }, { weight: 1, lasts: 6 }], .3);
    if (h) assert.ok(h.phase >= 0 && h.phase <= 1 && h.elapsed <= 6);
  }
  // A habit hardly ever plays twice running, even one weighted five to one.
  let starts = 0, repeats = 0, last = -1;
  for (let t = 0; t < 8000; t += .25) {
    const h = habit(t, [8, 20], [{ weight: 5, lasts: 2 }, { weight: 1, lasts: 2 }], .6);
    if (h && h.elapsed < .25) { starts++; if (h.index === last) repeats++; last = h.index; }
  }
  assert.ok(starts > 350 && repeats / starts < .03, `${repeats} of ${starts} repeat`);
  // Blinks come at uneven gaps.
  const blinks: number[] = [];
  for (let t = 0; t < 600; t += .02) if (pulse(t, [2.4, 6.2], .2, .9) > .99) blinks.push(t);
  const gaps = blinks.slice(1).map((b, i) => b - blinks[i]!).filter((g) => g > .5);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) > 2);
});

test("nine channels pack into a deformation and back", () => {
  const signals = [-1, -.5, 0, .25, .5, 1, .9, -.9, .123];
  const packed = packIdle(signals);
  assert.ok(isIdlePacked(packed));
  assert.ok(!isIdlePacked([.014, 0, 1]), "a robot's breath is not an idle look");
  // Every value is an integer under 2^24, so a 32-bit float carries it exactly.
  for (const d of packed) assert.ok(Number.isInteger(d) && Math.abs(d) <= 2 ** 24 && Math.fround(d) === d);
  unpackIdle(packed).forEach((v, i) => assert.ok(Math.abs(v - signals[i]!) <= 1 / 254 + 1e-9, `channel ${i}`));
  assert.ok(idleLight(packIdle([0, 0, 0, 0, 0, 0, 0, 0, 1])) > idleLight(packIdle([0, 0, 0, 0, 0, 0, 0, 0, -1])));
});

test("idle bends keep a body whole and in place", () => {
  const still = packIdle([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const person = [gaitKinds.person, .2] as const, dog = [gaitKinds.trot, 1] as const;
  const points: [number, number, number][] = [[0, .1, .05], [0, .6, .22], [.02, .95, .03], [.08, .92, -.02], [-.5, .4, 0], [.55, .5, .05], [-.3, .05, .07]];
  for (const gait of [person, dog]) for (const p of points) {
    const moved = idlePoint(p, still, gait, [1, 0, 0, .3]);
    moved.forEach((v, i) => assert.ok(Math.abs(v - p[i]!) < 1e-9, `a still idle body is unchanged at ${p}`));
  }
  // Feet stay on the ground however a person breathes, shifts or turns the head.
  const busy = packIdle([1, 1, 1, 1, 0, 0, 0, 0, 0]);
  const foot = idlePoint([.02, 0, .05], busy, person, null);
  assert.ok(Math.abs(foot[1]!) < 1e-9 && Math.abs(foot[2]! - .05) < 1e-9);
  // The head turns: a point at the nose swings sideways and the crown stays at its height.
  const nose = idlePoint([.1, .93, 0], packIdle([0, 1, 0, 0, 0, 0, 0, 0, 0]), person, null);
  assert.ok(Math.abs(nose[2]!) > .05);
  // A seated model's frame is undone first: the same turn bends the same part of the body.
  const seatedNose = idlePoint([.1 * .9, .93 * .9 + .05, 0], packIdle([0, 1, 0, 0, 0, 0, 0, 0, 0]), person, [.9, 0, .05, 0]);
  assert.ok(Math.abs(seatedNose[2]! - nose[2]! * .9) < 1e-6);
  // A dog lying down sinks its back by the length of its legs, its paws stay on the ground.
  const lying = packIdle([0, 0, 0, 0, 0, 1, 0, 0, 0]);
  assert.ok(Math.abs(idlePoint([0, .5, 0], lying, dog, [1, 0, 0, .3])[1]! - (.5 - .28)) < .01);
  assert.ok(idlePoint([.3, .01, .07], lying, dog, [1, 0, 0, .3])[1]! <= .01);
});

test("the idle clock runs at real time, and no faster than four idle seconds a second when played fast", () => {
  // A tick of 30 simulated seconds shown for 30 real seconds: one real second is one idle second.
  assert.ok(Math.abs(idleSeconds(11, 30, 30) - idleSeconds(10, 30, 30) - 30) < 1e-9);
  for (const speed of [2, 10, 60, 600]) {
    const shown = 30 / speed, perRealSecond = idleSeconds(100 + 1 / shown, 30, shown) - idleSeconds(100, 30, shown);
    assert.ok(perRealSecond >= 1 - 1e-9 && perRealSecond <= 4 + 1e-9, `at ${speed}x an idle body lives ${perRealSecond} seconds a second`);
  }
  assert.equal(idleSeconds(10), 10 * idleTickSeconds, "with no frame timing the clock counts ticks");
  assert.equal(idleSeconds(42, 30, 1), idleSeconds(42, 30, 1), "the same tick is the same moment");
});

test("drivers, police, tow crew, and bystanders at an accident never stretch", () => {
  const roles = [
    ["driver/891747", false],
    ["response/police/1/officer", false],
    ["response/tow/1/driver", false],
    ["crowd.42", true],
  ] as const;
  for (const [id, calm] of roles) {
    let maxStretch = 0, maxSip = 0, maxLook = 0;
    for (let t = 0; t <= 300; t += .5) {
      const sig = bodyIdle("person", id, "standing", t, false, calm);
      maxStretch = Math.max(maxStretch, Math.abs(sig[idleChannels.stretch]!));
      maxSip = Math.max(maxSip, Math.abs(sig[idleChannels.sip]!));
      maxLook = Math.max(maxLook, Math.abs(sig[idleChannels.pitch]!), Math.abs(sig[idleChannels.yaw]!));
    }
    assert.equal(maxStretch, 0, `${id} stretched at an accident`);
    assert.ok(maxSip > .8 && maxLook > .5, `${id} still looks around or uses phone`);
  }
});
