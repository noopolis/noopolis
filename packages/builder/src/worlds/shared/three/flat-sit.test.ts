import assert from "node:assert/strict";
import { test } from "vitest";
import type { Vector3 } from "three";
import { armTurns, clothesOf, jointsOf, pressed, sitters, skinned, SOFA, Surface } from "./flat-sit-test-support.ts";

const bodies = [await clothesOf(false), await clothesOf(true)] as const, times = [0, 3.1, 7.4, 41, 97] as const;
/** At eight she reads and he plays; at twenty-five past ten she shows him her phone. */
const moments = [...times.map((seconds) => ({ seconds, joke: false })), ...[0, 7.4, 97].map((seconds) => ({ seconds, joke: true }))];
const trunk = (bone: number): boolean => bone < 7 || bone === 30;

test("they sit in the sofa, not on its edge: her back rests on the cushion, his forearms rest on his thighs", () => {
  for (const seconds of times) for (const joke of [false, true]) {
    const [her, him] = sitters(seconds, { joke }), hers = skinned(bodies[0], her), his = skinned(bodies[1], him);
    let back = Infinity;
    hers.bones.forEach((bone, i) => { if (trunk(bone) && hers.places[i * 3 + 1]! > .7 && hers.places[i * 3 + 1]! < .9) back = Math.min(back, hers.places[i * 3 + 2]!); });
    assert.ok(back - SOFA.back < .02 && back - SOFA.back > -.04, `her back is ${(back - SOFA.back).toFixed(3)} m from the cushion at ${seconds}`);
    const legs = new Surface(his.places, bodies[1].index, (i) => his.bones[i]! > 58);
    for (const first of [8, 32]) {
      let near = Infinity;
      his.bones.forEach((bone, i) => { if (bone === first || bone === first + 1) near = Math.min(near, legs.gap(his.places[i * 3]!, his.places[i * 3 + 1]!, his.places[i * 3 + 2]!)); });
      assert.ok(near < .006, `his ${first < 30 ? "left" : "right"} forearm is ${near.toFixed(3)} m over the thigh at ${seconds}`);
    }
  }
});

test("neither sits like a doll and one is no mirror of the other", () => {
  const [her, him] = sitters(0), sides = [her, him].map((who) => [jointsOf(who, 1), jointsOf(who, -1)] as const);
  for (const [i, [left, right]] of sides.entries()) {
    const name = i ? "he" : "she";
    assert.ok(Math.abs(left.heel.z - right.heel.z) > .06, `${name} has one foot ahead by ${(left.heel.z - right.heel.z).toFixed(3)} m`);
    const line = left.shoulder.clone().sub(right.shoulder), tilt = Math.abs(Math.atan2(line.y, line.x)) + Math.abs(Math.atan2(line.z, line.x));
    assert.ok(tilt * 180 / Math.PI > 5, `${name} holds the shoulders ${(tilt * 180 / Math.PI).toFixed(1)} degrees out of square`);
  }
  // His body seen in a mirror and laid over hers, from the middle of the hips.
  const places = sides.map(([left, right], i) => {
    const middle = left.hip.clone().add(right.hip).multiplyScalar(.5), of = (side: typeof left) => [side.shoulder, side.elbow, side.wrist, side.knee, side.heel].map((p) => p.clone().sub(middle));
    return i ? [right, left].flatMap(of).map((p) => p.setX(-p.x)) : [left, right].flatMap(of);
  });
  const apart = places[0]!.reduce((sum, p, i) => sum + p.distanceTo(places[1]![i]!), 0) / places[0]!.length;
  assert.ok(apart > .12, `the two differ from a mirror picture by ${apart.toFixed(3)} m a joint`);
});

test("the sleeves keep their shape: no arm is wrung at the shoulder, no wrist is bent or wrung", () => {
  for (const { seconds, joke } of moments) for (const who of sitters(seconds, { joke })) for (const side of [1, -1] as const) {
    const name = `${who.id} ${side > 0 ? "left" : "right"} at ${seconds}`, { shoulder, wrist, bent } = armTurns(who, side);
    assert.ok(shoulder < 24, `${name}: ${shoulder.toFixed(0)} degrees wrung at the shoulder`);
    assert.ok(wrist < 30, `${name}: ${wrist.toFixed(0)} degrees wrung at the wrist`);
    assert.ok(bent < 45, `${name}: the wrist is bent ${bent.toFixed(0)} degrees`);
  }
});

test("arms and hands lie on the thighs and never in them, in the body, in the sofa or in the other one", () => {
  for (const { seconds, joke } of moments) assert.deepEqual(pressed(bodies, sitters(seconds, { joke })), [], `at ${seconds}, ${joke ? "joke" : "evening"}`);
});

test("the contact check detects an arm displaced 25 mm into the torso", () => {
  const [her, him] = sitters();
  const shifted = { ...her, point(bone: number, p: Vector3) {
    const at = her.point(bone, p);
    if (bone >= 7 && bone < 30) at.x -= .025;
    return at;
  } };
  assert.ok(pressed(bodies, [shifted, him]).some(issue => issue.includes("mara, bone 8:") && issue.endsWith("in the body")));
});

test("an empty hand lies down on the thigh with the palm and the fingers", () => {
  for (const { seconds, joke } of moments) for (const [i, who] of sitters(seconds, { joke }).entries()) {
    const { places, bones } = skinned(bodies[i]!, who), legs = new Surface(places, bodies[i]!.index, (k) => bones[k]! > 58);
    for (const base of !joke ? i ? [] : [6] : i ? [6, 30] : [6]) {
      const near = new Map<number, number>();
      bones.forEach((bone, k) => { if (bone >= base + 4 && bone < base + 24) near.set(bone, Math.min(near.get(bone) ?? Infinity, legs.gap(places[k * 3]!, places[k * 3 + 1]!, places[k * 3 + 2]!))); });
      const lying = [8, 12, 16, 20].filter((tip) => near.get(base + tip)! < .016).length, palm = near.get(base + 5)!;
      assert.ok(lying > 2 && palm < .012, `${who.id} ${base > 6 ? "right" : "left"} at ${seconds}: ${lying} fingers lie, the palm is ${palm.toFixed(3)} m up`);
    }
  }
});

test("they sit on the seat, their calves in front of it and their soles on the floor", () => {
  for (const { seconds, joke } of moments) for (const [i, who] of sitters(seconds, { joke }).entries()) {
    const { places, bones } = skinned(bodies[i]!, who);
    let low = Infinity, sole = Infinity, calf = Infinity;
    bones.forEach((bone, k) => {
      const y = places[k * 3 + 1]!, z = places[k * 3 + 2]!;
      if ((bone < 2 || bone === 59 || bone === 62) && z < SOFA.front - .06) low = Math.min(low, y);
      if (bone === 61 || bone === 64) sole = Math.min(sole, y);
      if ((bone === 60 || bone === 63) && y < SOFA.seat - .06) calf = Math.min(calf, z);
    });
    // The cushion gives up to 3 cm under a thigh.
    assert.ok(low - SOFA.seat < .025 && low - SOFA.seat > -.03, `${who.id} sits ${(low - SOFA.seat).toFixed(3)} m over the seat`);
    assert.ok(Math.abs(sole) < .012, `${who.id} has the soles ${sole.toFixed(3)} m over the floor`);
    assert.ok(calf > SOFA.front - .01, `${who.id} has a calf ${(SOFA.front - calf).toFixed(3)} m in the sofa`);
  }
});

test("her calves lean together, so no corner of the skirt's back hangs between them", () => {
  for (const { seconds, joke } of moments) {
    const [her] = sitters(seconds, { joke }), { places, bones } = skinned(bodies[0], her), right = new Surface(places, bodies[0].index, (k) => bones[k] === 63);
    let near = Infinity;
    bones.forEach((bone, k) => { if (bone === 60) near = Math.min(near, right.gap(places[k * 3]!, places[k * 3 + 1]!, places[k * 3 + 2]!)); });
    assert.ok(near < -.002 && near > -.008, `one calf is ${(near * 1000).toFixed(1)} mm from the other at ${seconds}`);
  }
});

test("they sink into the sofa and get up from it without a jump", () => {
  const spots = (settled: number): Vector3[] => sitters(0, { settled }).flatMap((who) => [1, -1].flatMap((side) => Object.values(jointsOf(who, side as 1 | -1)))), steps = 400;
  let before = spots(0);
  for (let i = 1; i <= steps; i++) {
    const now = spots(i / steps), far = Math.max(...now.map((p, k) => p.distanceTo(before[k]!)));
    assert.ok(far < .012, `a joint jumps ${far.toFixed(3)} m at ${i / steps}`);
    before = now;
  }
});
