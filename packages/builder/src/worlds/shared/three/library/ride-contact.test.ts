import { Quaternion, Vector3 } from "three";
import { expect, it } from "vitest";
import { MODEL_PER_METRE, RigKind } from "../../layout/index.ts";
import type { BodyTraffic } from "../body-parts.ts";
import { materialRgb } from "../city-mesh.ts";
import { personalSaddles } from "../personal-vehicle-models.ts";
import { vehicleParts } from "../traffic-rig.ts";
import { loadVehicleFile, vehicleAsset } from "../vehicle-assets.ts";
import { loadPeopleFile } from "./files-node.ts";
import type { Figure, Ride } from "./frame.ts";
import { BONES, FRAMES_ACROSS, MOTION_WIDTH, readNear, readPeople, type NearBody, type LibraryPerson, type PeopleData } from "./pack.ts";
import { pedals } from "./pedals.ts";
import { loadRoadster } from "./roadster.ts";

const saddles = { ...personalSaddles, bicycle: [-.13, .658], motorcycle: personalSaddles.moped,
  "bakfiets-family": personalSaddles["cargo-bike"], "bakfiets-freight": personalSaddles["cargo-bike"] } as const;
const models = { ride: ["omafiets", "racer-bike"], ridelow: ["bicycle", "e-bike"],
  ridebox: ["cargo-bike", "bakfiets-family", "bakfiets-freight"], scooter: ["moped", "e-moped", "motorcycle"] } as const;
const unit = MODEL_PER_METRE, seat = .45;
const fingers = new Set([12, 13, 14, 16, 17, 18, 20, 21, 22, 24, 25, 26]);
type Point = [number, number, number];
type Corner = { x: number; y: number; z: number; joints: number[]; weights: number[] };

// Read the actual corners, including the cloth, and all four of each corner's influences.
function corners(data: PeopleData, person: LibraryPerson, near?: NearBody) {
  const [low, span] = near?.span ?? data.span, [first, count] = near ? [0, near.places.length / 4] as const : person.levels[0];
  const skin: Corner[] = [];
  for (let i = first; i < first + count; i++) {
    const field = (j: number) => data.shape[i * 8 + j]!;
    const place = (j: number) => low + span * (near ? near.places[i * 4 + j]! : field(j >> 1) >>> (16 * (j % 2)) & 65535) / 65535;
    const joints = [], weights = [];
    for (let j = 0; j < 4; j++) {
      joints.push((near ? near.joints[i * 4 + j]! : field(3) >>> (8 * j)) & 127);
      weights.push((near ? near.weights[i * 4 + j]! : field(4) >>> (8 * j) & 255) / 255);
    }
    const y = place(1);
    if (y < 1.12 || fingers.has(joints[0]!) || fingers.has(joints[0]! - 24)) skin.push({ x: place(0), y, z: place(2), joints, weights });
  }
  const shin = skin.reduce((h, v) => v.joints[0] === 60 || v.joints[0] === 63 ? Math.max(h, v.y) : h, 0);
  return { skin, shin };
}

// The shader mixes two adjacent poses. Check the positions between the stored frames as well.
function pose(data: PeopleData, person: LibraryPerson, act: Ride, step: number) {
  const [start, count] = person.clips[act]!, frame = step * count / 12, amount = frame % 1;
  const offset = (f: number) => Math.floor(f / FRAMES_ACROSS) * MOTION_WIDTH * 4 + f % FRAMES_ACROSS * BONES * 8;
  const a = offset(start + Math.floor(frame)), b = offset(start + (Math.floor(frame) + 1) % count);
  return Array.from({ length: BONES }, (_, j) => {
    const at = (k: number, f: number) => data.motion[f + j * 8 + k]! / 32767;
    const sign = [0, 1, 2, 3].reduce((d, k) => d + at(k, a) * at(k, b), 0) < 0 ? -1 : 1;
    const mix = (k: number) => at(k, a) * (1 - amount) + at(k, b) * (k < 4 ? sign : 1) * amount;
    const norm = Math.hypot(mix(0), mix(1), mix(2), mix(3));
    return { i: mix(0) / norm, j: mix(1) / norm, k: mix(2) / norm, w: mix(3) / norm, x: 4 * mix(4), y: 4 * mix(5), z: 4 * mix(6) };
  });
}

function contacts({ skin, shin }: ReturnType<typeof corners>, bones: ReturnType<typeof pose>) {
  const hands: Point[] = [[0, 0, 0], [0, 0, 0]], counts = [0, 0], feet: Point[] = [[0, Infinity, 0], [0, Infinity, 0]];
  let hipCentre = 0, hipCount = 0;
  const seatPoints: Point[] = [];
  const hips: Point = [0, Infinity, 0], legs: Point[] = [], knees: Point[] = [];
  for (const { x, y, z, joints, weights } of skin) {
    let side = 0, up = 0, along = 0;
    for (let n = 0; n < 4 && weights[n]; n++) {
      const q = bones[joints[n]!]!, weight = weights[n]!;
      const u = q.j * z - q.k * y + q.w * x, v = q.k * x - q.i * z + q.w * y, w = q.i * y - q.j * x + q.w * z;
      side += weight * (x + 2 * (q.j * w - q.k * v) + q.x);
      up += weight * (y + 2 * (q.k * u - q.i * w) + q.y);
      along += weight * (z + 2 * (q.i * v - q.j * u) + q.z);
    }
    if (Math.abs(side) < .085 && up < .35) legs.push([along, up, side]);
    const bone = joints[0]!, hand = bone >= 36 ? 1 : 0;
    if ((bone === 59 || bone === 60 || bone === 62 || bone === 63) && Math.abs(y - shin) < .06) knees.push([along, up, side]);
    if (fingers.has(bone - hand * 24)) {
      const sum = hands[hand]!;
      sum[0] += along; sum[1] += up; sum[2] += side;
      counts[hand]!++;
    }
    if (bone === 0 && Math.abs(x) < .08) { hipCentre += along; hipCount++; seatPoints.push([along, up, side]); }
    const contact = bone === 0 && Math.abs(x) < .08 ? hips : bone === 61 ? feet[0] : bone === 64 ? feet[1] : undefined;
    if (contact && up < contact[1]) { contact[0] = along; contact[1] = up; contact[2] = side; }
  }
  hands.forEach((point, h) => { for (let k = 0; k < 3; k++) point[k]! /= counts[h]!; });
  return { hands, hips, feet, legs, knees, seatPoints, hipCentre: hipCentre / hipCount };
}

async function vehicle(name: keyof typeof saddles) {
  await loadVehicleFile(name + "-near");
  const mesh = vehicleAsset({ name, unit, section: "body" }, true)!.body;
  const [along, high] = saddles[name], wheels = vehicleParts(mesh)!.wheels.map(w => w.spec);
  const v = mesh.vertices, grip: Point[] = [], saddle: Point[] = [];
  const leather = materialRgb("#653a23"), rubber = materialRgb("#151d23"), chrome = materialRgb("#9ca6aa");
  for (let i = 0; i < v.length; i += 6) {
    const matches = (rgb: number[]) => rgb.every((c, j) => c === v[i + 3 + j]);
    const x = v[i]! / unit, y = v[i + 1]! / unit, z = Math.abs(v[i + 2]! / unit);
    if (matches(leather)) saddle.push([x, y, z]);
    if (y > 1 && y < 1.15 && z > .2 && x > -.1 && x < .5 && (matches(rubber) || (name === "motorcycle" && matches(chrome)))) grip.push([x, y, z]);
  }
  const limits = (points: Point[]) => [0, 1, 2].map(j => {
    const values = points.map(p => p[j]!);
    return [Math.min(...values), Math.max(...values)] as const;
  });
  const bar = limits(grip), top = limits(saddle);
  expect(grip.length * saddle.length, name).toBeGreaterThan(0);
  expect(wheels, name).toHaveLength(2);
  return { mesh, name, x: along / unit, y: high / unit, bar, top, wheels };
}

const outside = (p: number, [a, b]: readonly number[]) => Math.max(0, a! - p, p - b!);
it("puts hips, both hands and both soles on their supports, with both tyres clear of legs and cloth", async () => {
  const data = await readPeople((await loadPeopleFile("people"))!);
  const fleet = new Map(await Promise.all((Object.keys(models) as (keyof typeof models)[]).map(async act => [act, await Promise.all(models[act].map(vehicle))] as const)));
  let leastBehind = Infinity, mostBehind = -Infinity;
  const worst = { seat: 0, grip: 0, sole: 0, radius: 0, centre: 0 };
  for (const person of data.persons) {
    const near = await readNear((await loadPeopleFile(person.id))!);
    for (const body of [near, undefined]) {
      const skin = corners(data, person, body);
      for (const [act, bikes] of fleet) for (let step = 0; step < 12; step++) {
        const { hands, hips, feet, legs, knees, hipCentre } = contacts(skin, pose(data, person, act, step));
        const angle = step * Math.PI / 6;
        for (const { name, x, y, bar, top, wheels } of bikes) for (const size of [.97, 1, 1.03]) {
          const floor = y - seat;
          if (act !== "scooter") {
            const behind = top[0]![1] - (x + size * hipCentre);
            leastBehind = Math.min(leastBehind, behind);
            mostBehind = Math.max(mostBehind, behind);
          }
          worst.seat = Math.max(worst.seat, Math.hypot(outside(x + size * hips[0], top[0]!), floor + size * hips[1] - top[1]![1], Math.max(0, Math.abs(hips[2] * size) - top[2]![1])));
          for (const side of [0, 1]) {
            const hand = hands[side]!, sign = side ? -1 : 1;
            worst.grip = Math.max(worst.grip, Math.hypot(outside(x + size * hand[0], bar[0]!), outside(floor + size * hand[1], bar[1]!), outside(sign * size * hand[2], bar[2]!)));
            if (act === "scooter") continue;
            const foot = feet[side]!, dx = foot[0] * size - .159, dy = foot[1] * size + floor - .32;
            const u = dx - sign * .17 * Math.sin(angle), v = dy - sign * .17 * Math.cos(angle) - .009;
            worst.radius = Math.max(worst.radius, Math.abs(Math.hypot(dx, dy) - .17));
            worst.sole = Math.max(worst.sole, Math.hypot(Math.max(0, Math.abs(u) - .055), v, Math.max(0, Math.abs(sign * foot[2] * size - .15) - .054)));
            worst.centre = Math.max(worst.centre, Math.hypot(u, v));
          }
          for (const [along, up] of knees) {
            if (!outside(x + size * along, bar[0]!) && !outside(floor + size * up, bar[1]!))
              throw new Error(person.id + " touches the handlebar on " + name + " at step " + step);
          }
          for (const wheel of wheels) for (const [along, up, side] of legs) {
            if (Math.abs(side * size) >= wheel.depth / unit / 2) continue;
            if ((along * size + x - wheel.x / unit) ** 2 + (up * size + floor - wheel.y / unit) ** 2 < (wheel.radius / unit) ** 2)
              throw new Error(person.id + " touches a tyre on " + name + " at step " + step);
          }
        }
      }
    }
  }
  // Sit bones on the broad rear of a 338 mm saddle. Merely touching its nose does not count.
  expect(leastBehind).toBeGreaterThan(.19);
  expect(mostBehind).toBeLessThan(.28);
  expect(worst.seat).toBeLessThan(.04);
  expect(worst.grip).toBeLessThan(.04);
  expect(worst.sole).toBeLessThan(.04);
  expect(worst.radius).toBeLessThan(.04);
  expect(worst.centre).toBeLessThan(.06);
}, 60_000);

it("replaces both fixed arms with opposite turning arms and two level pedals", async () => {
  for (const act of ["ride", "ridelow", "ridebox"] as const) for (const name of models[act]) {
    const { mesh, x } = await vehicle(name);
    for (let step = 0; step < 12; step++) {
      const rider: Figure = { id: "guest", unit, act, stride: unit * 4.6 * (8 + step / 12), x: unit * x, y: 0, z: 0, ahead: 1, across: 0, room: 0 };
      const bike: BodyTraffic = { at: [0, 0, 0], mesh, scale: 1, turn: [1, 0], ink: [], step: 0 }, parts: BodyTraffic[] = [];
      pedals(bike, rider, parts);
      expect(bike.mesh.vertices?.length, name).toBe(mesh.vertices.length);
      expect(bike.mesh.vertices, name).not.toBe(mesh.vertices);
      expect(bike.mesh.surfaceData).toBe(mesh.surfaceData);
      expect(bike.mesh.triangleIndices!.length, name).toBe(mesh.triangleIndices!.length - 40 * 3);
      expect(vehicleParts(bike.mesh)?.wheels).toBe(vehicleParts(mesh)?.wheels);
      expect(parts).toHaveLength(3);
      expect(parts[0]!.rig![2]).toBe(RigKind.wheel);
      for (const side of [0, 1]) {
        const platform = parts[side + 1]!, sign = side ? -1 : 1, a = step * Math.PI / 6;
        expect(platform.rig![2]).toBe(RigKind.body);
        expect(platform.at[0]! / unit).toBeCloseTo(x + .159 + sign * .17 * Math.sin(a), 5);
        expect(platform.at[1]! / unit).toBeCloseTo(.32 + sign * .17 * Math.cos(a), 5);
        expect(platform.at[2]! / unit).toBeCloseTo(-sign * .15, 5);
      }
    }
  }
});

it("keeps every build over the flared leather, clear of the wheels and holding the swept grips", async () => {
  const [make, data] = await Promise.all([loadRoadster(), readPeople((await loadPeopleFile("people"))!)]);
  for (const name of ["omafiets", "bicycle", "e-bike"] as const) {
    const [x, y] = saddles[name].map(v => v / unit) as [number, number];
    const { frame } = make(y), v = frame.vertices, lip: Point[] = [], bar: Point[] = [];
    for (let i = 0; i < v.length; i += 6) {
      const along = v[i]! / unit, up = v[i + 1]! / unit, side = Math.abs(v[i + 2]! / unit);
      if (along < 0 && Math.abs(y - up) < .024 && side <= .105 && v[i + 3]! > .12 && v[i + 3]! < .15) lip.push([along, up, side]);
      if (along > .09 && up > 1.06 && side > .23 && v[i + 3]! > 0 && v[i + 3]! < .10) bar.push([along, up, side]);
    }
    const bounds = (points: Point[]) => [0, 1, 2].map(j => {
      const values = points.map(p => p[j]!);
      return [Math.min(...values), Math.max(...values)];
    });
    const grip = bounds(bar), nose = Math.max(...lip.map(p => p[0])), wide = bounds(lip.filter(p => p[2] > .07))[0]!;
    expect(Math.max(...lip.map(p => p[1]))).toBeCloseTo(y, 2);
    expect(bar.length).toBeGreaterThan(0);
    expect((grip[1]![0]! + grip[1]![1]!) / 2 - y).toBeCloseTo(.205, 1);
    expect((grip[0]![0]! + grip[0]![1]!) / 2 - x).toBeCloseTo(.46, 1);
    const worst = { hand: 0, hip: 0, seat: 0, behind: 1, wheel: 0 };
    for (const person of data.persons) for (const body of [undefined, await readNear((await loadPeopleFile(person.id))!)]) {
      const skin = corners(data, person, body);
      for (let step = 0; step < 12; step++) {
        const { hands, legs, hipCentre, seatPoints } = contacts(skin, pose(data, person, name === "omafiets" ? "upright" : "uprightlow", step));
        for (const size of [.97, 1, 1.03]) {
          const floor = y - seat;
          worst.behind = Math.min(worst.behind, nose - x - size * hipCentre);
          worst.hip = Math.max(worst.hip, outside(x + size * hipCentre, wide));
          let gap = Infinity;
          for (const [along, up, side] of seatPoints) gap = Math.min(gap, Math.hypot(outside(x + size * along, wide),
            floor + size * up - y, Math.max(0, Math.abs(side * size) - .09)));
          worst.seat = Math.max(worst.seat, gap);
          for (const [along, up, side] of hands) worst.hand = Math.max(worst.hand, Math.hypot(
            outside(x + size * along, grip[0]!), outside(floor + size * up, grip[1]!), outside(Math.abs(side * size), grip[2]!)));
          for (const wheel of vehicleParts(frame)!.wheels) for (const [along, up, side] of legs) {
            if (Math.abs(side * size) >= wheel.spec.depth / unit / 2) continue;
            if ((along * size + x - wheel.spec.x / unit) ** 2 + (up * size + floor - wheel.spec.y / unit) ** 2 < (wheel.spec.radius / unit) ** 2) worst.wheel++;
          }
        }
      }
    }
    expect(worst.behind).toBeGreaterThan(.19);
    expect(worst.hip).toBeLessThan(.04);
    expect(worst.hand).toBeLessThan(.04);
    expect(worst.seat).toBeLessThan(.04);
    expect(worst.wheel).toBe(0);
  }
}, 30_000);

it("keeps the upright riders looking ahead, with bent arms and the original pedal stroke", async () => {
  const data = await readPeople((await loadPeopleFile("people"))!);
  for (const person of data.persons) for (const [act, stock] of [["upright", "ride"], ["uprightlow", "ridelow"]] as const) {
    expect(person.clips[act]).toBeDefined();
    for (let step = 0; step < 12; step++) {
      const bones = pose(data, person, act, step), original = pose(data, person, stock, step);
      expect(bones.slice(59, 65)).toEqual(original.slice(59, 65));
      if (step) continue;
      // Use the same neutral arm and torso for every build to measure joint rotations without the clothes.
      const turn = (index: number, x: number, y: number, z: number, point = false) => {
        const { i, j, k, w, x: a, y: b, z: c } = bones[index]!;
        const v = new Vector3(x, y, z).applyQuaternion(new Quaternion(i, j, k, w));
        return point ? v.add(new Vector3(a, b, c)) : v;
      };
      expect(Math.abs(turn(54, 0, 0, 1).y)).toBeLessThan(.08);
      for (const [arm, sign] of [[7, 1], [31, -1]] as const) {
        const trunk = turn(arm, .18 * sign, 1.405, -.01, true).sub(turn(0, 0, .93, .027, true));
        const lean = Math.atan2(trunk.z, trunk.y) * 180 / Math.PI;
        expect(lean).toBeGreaterThan(5);
        expect(lean).toBeLessThan(19);
        const upper = turn(arm, -.17 * sign, .2, 0), lower = turn(arm + 1, .14 * sign, -.13, .19);
        const elbow = upper.angleTo(lower) * 180 / Math.PI;
        expect(elbow).toBeGreaterThan(105);
        expect(elbow).toBeLessThan(150);
      }
    }
  }
});
