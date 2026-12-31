// Lets cars run into a post, a wall and each other: what bends, where they stop, and that it is the same every time.
import assert from "node:assert/strict";
import { test } from "vitest";
import { crashPose } from "./car-crash-scene.ts";
import { crash, type Crash, type CrashInput, type CrashTrack } from "./car-crash.ts";
import { CAR_STATIONS, type CarBody } from "./car-shell.ts";

const body: CarBody = { half: .81, nose: 1.94, tail: -1.95, mass: 1040, axles: [1.13, -1.38], track: 1.37 };
const car = (x: number, z: number, heading: number, kmh: number, brakes?: number) => ({ body, at: [x, z], heading, speed: kmh / 3.6, ...(brakes !== undefined && { brakes }) }) as const;
const wall = { at: [0, 1], half: [4, 1], heading: 0 } as const, post = { at: [0, 0], radius: .09 } as const;
const run = (input: Omit<CrashInput, "seed">, seed = 3): Crash => crash({ ...input, seed });
const end = ({ track }: CrashTrack): number[] => [...track.slice(-5)];
const deepest = ({ wreck }: CrashTrack): number => Math.max(...wreck.crush);
const wide = ({ wreck }: CrashTrack): number => wreck.crush.filter((c) => c > .08).length;
/** The nearest station to a side: 0 the nose, a quarter round the left, half the tail, three quarters the right. */
const middleOf = ({ wreck: { crush } }: CrashTrack): number => { let x = 0, y = 0; crush.forEach((c, k) => { const a = k / CAR_STATIONS * Math.PI * 2; x += c * Math.cos(a); y += c * Math.sin(a); }); return Math.atan2(y, x) / Math.PI * 180; };

test("the same cars, place, time and seed give the same crash; another seed gives another one", () => {
  const input = { cars: [car(0, -9, 0, 45), car(-3, 0, Math.PI / 2, 25)] }, one = run(input), two = run(input);
  assert.deepEqual(two, one);
  assert.ok(one.cars.every((c) => deepest(c) > .05), "both cars bend");
  assert.notDeepEqual(run(input, 4).cars[0]!.track, one.cars[0]!.track);
});

test("a wall bends the whole nose and stops the car before it", () => {
  const { cars: [hit], contact } = run({ cars: [car(0, -8, 0, 50)], things: [wall] });
  const [x, z] = end(hit!), dent = deepest(hit!);
  assert.ok(contact < 1, "it meets the wall");
  assert.ok(dent > .4 && dent < .75, `a small car gives about half a metre at 50 km/h, here ${dent.toFixed(2)} m`);
  assert.ok(z! + body.nose - dent > -1.6 && z! + body.nose - dent < .03 && Math.abs(x!) < .05, "it stands before the wall, thrown back a little");
  assert.ok(wide(hit!) >= 12, "the dent reaches from lamp to lamp");
  assert.ok(hit!.wreck.broken.includes("headlight-left") && hit!.wreck.broken.includes("headlight-right"));
  assert.ok(deepest(run({ cars: [car(0, -8, 0, 25)], things: [wall] }).cars[0]!) < dent * .6, "half the speed, a much smaller dent");
  const missed = run({ cars: [car(0, -8, 0, 50, 0)], things: [{ ...wall, at: [0, 30] }] }).cars[0]!;
  assert.ok(missed.hit === Infinity && deepest(missed) === 0 && missed.wreck.broken.length === 0, "nothing bends without a blow");
});

test("a post bends one place, deeper than a wall does", () => {
  const { cars: [hit] } = run({ cars: [car(.3, -8, 0, 45)], things: [post] }), flat = run({ cars: [car(.3, -8, 0, 45)], things: [wall] }).cars[0]!;
  assert.ok(deepest(hit!) > deepest(flat) && wide(hit!) < wide(flat), `${deepest(hit!).toFixed(2)} m on ${wide(hit!)} stations against ${deepest(flat).toFixed(2)} m on ${wide(flat)}`);
  assert.ok(Math.abs(end(hit!)[2]!) > .05, "a blow beside the middle turns the car");
  for (const kmh of [30, 45, 55]) for (const beside of [-.5, -.3, 0, .3, .5]) {
    const { cars: [car1] } = run({ cars: [car(beside, -8, 0, kmh)], things: [post] }), [x, z, heading] = end(car1!), nose = [x! + body.nose * Math.sin(heading!), z! + body.nose * Math.cos(heading!)];
    assert.ok(z! < -.7 && Math.hypot(nose[0]!, nose[1]!) < 1.6, `${kmh} km/h, ${beside} m beside: the nose stays at the post and does not slip past, it ends at ${x!.toFixed(2)}, ${z!.toFixed(2)}`);
  }
});

test("cars that meet push each other away and bend where they were hit", () => {
  const side = run({ cars: [car(0, -9, 0, 48), car(-3.4, 0, Math.PI / 2, 25)] }), rear = run({ cars: [car(0, -8, 0, 40), car(0, 0, 0, 0)] }), front = run({ cars: [car(.3, -8, 0, 40), car(-.3, 8, Math.PI, 40)] });
  assert.ok(Math.abs(middleOf(side.cars[0]!)) < 40 && Math.abs(middleOf(side.cars[1]!)) > 50 && Math.abs(middleOf(side.cars[1]!)) < 130, "nose against side");
  assert.ok(Math.abs(middleOf(rear.cars[0]!)) < 30 && Math.abs(middleOf(rear.cars[1]!)) > 150 && end(rear.cars[1]!)[1]! > 1, "nose against tail, and the one that stood is pushed on");
  assert.ok(front.cars.every((c) => Math.abs(middleOf(c)) < 40 && deepest(c) > .3), "nose against nose");
  for (const { cars, rest } of [side, rear, front]) {
    assert.ok(rest < 8 && cars.every((c) => c.hazards < rest + 3), "all come to rest, then the hazard lights go on");
    for (const c of cars) assert.ok(c.growth.every((g, i) => i === 0 || g >= c.growth[i - 1]!) && c.growth.at(-1) === 1, "a dent only grows");
  }
});

test("cars that meet head on with half their noses hook into each other: they turn and do not slide past", () => {
  for (const [a, b] of [[42, 38], [55, 50]] as const) {
    const [one, two] = run({ cars: [car(.4, -8, 0, a), car(-.4, 8, Math.PI, b)] }).cars, [, z, turned] = end(one!), [, far] = end(two!);
    assert.ok(far! - z! > 1.9, `at ${a} and ${b} km/h they stand nose to nose, their middles ${(far! - z!).toFixed(2)} m apart`);
    assert.ok(turned! < -.1, "the free side swings on");
  }
});

test("the dent is drawn as deep as the car has run in: nothing stands inside the sheet while it gives way", () => {
  const made = run({ cars: [car(0, -8, 0, 48)], things: [wall] }), all = deepest(made.cars[0]!);
  for (let t = made.contact; t < made.contact + .12; t += .004) {
    const { z, share } = crashPose(made, 0, t);
    assert.ok(z + body.nose - share * all < .07, `${((t - made.contact) * 1000).toFixed(0)} ms after the touch the nose is ${(z + body.nose - share * all).toFixed(2)} m in the wall`);
  }
});
