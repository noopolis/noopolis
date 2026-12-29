import { beforeAll, describe, expect, it } from "vitest";
import type { LiveLooks } from "../../../core/index.ts";
import { MODEL_PER_METRE, RigKind, robotSeatHeight, type VehicleRig } from "../../layout/index.ts";
import type { BodyTraffic, RobotBody } from "../body-parts.ts";
import { cityMesh } from "../city-mesh.ts";
import { personalSaddles } from "../personal-vehicle-models.ts";
import { trafficInstances } from "../traffic-models.ts";
import { loadPeopleFile } from "./files-node.ts";
import type { Act, Figure, Ride } from "./frame.ts";
import { BONES, FRAMES_ACROSS, MOTION_WIDTH, readNear, readPeople, type NearBody, type LibraryPerson, type PeopleData } from "./pack.ts";
import { roomFigures, splitFigures, unitOfBodies } from "./split.ts";

let data: PeopleData;
beforeAll(async () => { data = await readPeople((await loadPeopleFile("people"))!); });

/** Bones of the left and the right hand's four fingers, and of the feet. */
const FINGERS = [[12, 13, 14, 16, 17, 18, 20, 21, 22, 24, 25, 26], [36, 37, 38, 40, 41, 42, 44, 45, 46, 48, 49, 50]], FEET = [61, 64];
const SEAT = .45;

/** The middle of the corners that hang on some bones, in a frame of a motion: metres, Z ahead, X to their left, Y over the seat. */
function middle(p: LibraryPerson, frame: number, bones: readonly number[], near?: NearBody): [number, number, number] {
  const { shape, motion } = data, [low, reach] = near?.span ?? data.span, sum = [0, 0, 0];
  const [first, count] = near ? [0, near.places.length / 4] as const : p.levels[0];
  let n = 0;
  for (let i = first; i < first + count; i++) {
    const bone = near ? near.joints[i * 4]! : shape[i * 8 + 3]! & 255;
    if (!bones.includes(bone) || (near ? near.weights[i * 4]! : shape[i * 8 + 4]! & 255) < 128) continue;
    const a = i * 4, packed = near ? [near.places[a]!, near.places[a + 1]!, near.places[a + 2]!]
      : [shape[i * 8]! & 65535, shape[i * 8]! >>> 16, shape[i * 8 + 1]! & 65535];
    const at = packed.map((v) => v / 65535 * reach + low) as [number, number, number];
    const m = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + (frame % FRAMES_ACROSS) * BONES * 8 + bone * 8, q = (k: number): number => motion[m + k]! / 32767;
    const [x, y, z] = at, u = q(1) * z - q(2) * y + q(3) * x, v = q(2) * x - q(0) * z + q(3) * y, s = q(0) * y - q(1) * x + q(3) * z;
    sum[0]! += x + 2 * (q(1) * s - q(2) * v) + q(4) * 4; sum[1]! += y + 2 * (q(2) * u - q(0) * s) + q(5) * 4; sum[2]! += z + 2 * (q(0) * v - q(1) * u) + q(6) * 4;
    n++;
  }
  return [sum[0]! / n, sum[1]! / n - SEAT, sum[2]! / n];
}

/** The fleet's two-wheelers as modelled, metres: the middle of a grip (along, up, aside) and the axle of the pedals (along, up). */
const saddles = { ...personalSaddles, bicycle: [-.13, .658] } as const;
const grips = { bicycle: [.35, 1.1, .28], omafiets: [.35, 1.1, .28], "racer-bike": [.35, 1.1, .28], "e-bike": [.35, 1.1, .28], "cargo-bike": [.035, 1.1, .28], moped: [.35, 1.1, .28] } as const;
const axles = { bicycle: [-.04, .32], omafiets: [-.12, .32], "racer-bike": [-.04, .32], "e-bike": [-.02, .32], "cargo-bike": [-.18, .32] } as const;
const looks = Object.assign(() => "person", { character: () => undefined, child: () => false, profile: () => undefined }) as unknown as LiveLooks;
const body = (more: object): RobotBody => ({ id: "crowd.1", posture: "standing", look: { look: "person" }, idle: true, ...more }) as unknown as RobotBody;

const BIKE = cityMesh();
/** Somebody on a vehicle of the fleet, as a frame gives them, on the ground at a place. */
function onVehicle(model: keyof typeof saddles, lean = 0): { rest: BodyTraffic[]; figures: Figure[] } {
  const [along, up] = saddles[model], rig: VehicleRig = [0, lean, RigKind.body, 0, 0];
  const rider = { ...body({ posture: "riding", carrierMesh: BIKE }), at: [10 + along, 1 + up - robotSeatHeight, 20], scale: 1 };
  return splitFigures([{ model, at: [10, 1, 20], turn: [1, 0], scale: 1, rig, travel: 7, riders: [rider] } as unknown as BodyTraffic], MODEL_PER_METRE, looks);
}

describe("who rides", () => {
  it("keeps the hips over the saddle of every bike and scooter at both sizes", async () => {
    const hips = [data.joints.indexOf("root")];
    for (const p of data.persons) {
      const near = await readNear((await loadPeopleFile(p.id))!);
      for (const model of Object.keys(saddles) as (keyof typeof saddles)[]) {
        const act = onVehicle(model).figures[0]!.act as Ride;
        const [first] = p.clips[act]!;
        for (const body of [near, undefined]) {
          const [x, y, z] = middle(p, first, hips, body);
          expect(Math.abs(x), p.id + " on " + model).toBeLessThan(.05);
          expect(Math.abs(z), p.id + " on " + model).toBeLessThan(.15);
          expect(y).toBeGreaterThan(0);
          expect(y).toBeLessThan(.2);
          if (model === "moped" || model === "e-moped") for (const side of [0, 1]) {
            const [hand, high, forward] = middle(p, first, FINGERS[side]!, body);
            expect(Math.hypot(Math.abs(hand) - .28, high - .12, forward - .62)).toBeLessThan(.08);
            const [, foot, along] = middle(p, first, [FEET[side]!], body);
            expect(Math.hypot(foot + .60, along - .42)).toBeLessThan(.10);
          }
        }
      }
    }
  });
  it("has the hands on the grips and the feet on the pedals, on every bike and for every person", async () => {
    for (const p of data.persons) {
      const near = await readNear((await loadPeopleFile(p.id))!);
      for (const model of ["omafiets", "racer-bike", "e-bike", "cargo-bike", "bicycle"] as const) {
        const act = onVehicle(model).figures[0]!.act as Ride, [sit, high] = saddles[model].map((v) => v / MODEL_PER_METRE) as [number, number];
        const [first, frames] = p.clips[act]!, name = `${p.id} on ${model}`;
        for (const body of [near, undefined]) for (const side of [0, 1]) {
          const [x, y, z] = middle(p, first, FINGERS[side]!, body), [along, up, aside] = grips[model];
          expect(Math.hypot(Math.abs(x) - aside, y + high - up, z + sit - along), name + " hand").toBeLessThan(.12);
          const round = Array.from({ length: frames }, (_, i) => middle(p, first + i, [FEET[side]!], body)), ys = round.map(([, v]) => v + high), zs = round.map(([, , v]) => v + sit);
          const mid = (of: number[]): number => (Math.max(...of) + Math.min(...of)) / 2;
          expect(Math.hypot(mid(zs) - axles[model][0], mid(ys) - axles[model][1]), name + " foot").toBeLessThan(.17);
          expect(Math.max(...ys) - Math.min(...ys), name + " pedals").toBeGreaterThan(.18);
          expect(Math.min(...ys), name + " over the ground").toBeGreaterThan(.1);
        }
      }
    }
  });
  it("sits on the saddle, leans with the bike and pedals as far as it rolled, and the bike stays", () => {
    const { rest, figures: [f] } = onVehicle("omafiets");
    expect(rest).toHaveLength(1);
    expect(rest[0]!.riders).toEqual([]);
    expect(f).toMatchObject({ act: "ride", stride: 7, ahead: 1, across: 0, x: 10 + personalSaddles.omafiets[0], z: 20 });
    expect(f!.y + SEAT * f!.unit - 1).toBeCloseTo(personalSaddles.omafiets[1]);
    const { figures: [bent] } = onVehicle("omafiets", .2), high = f!.y - 1;
    expect(bent!.lean).toBe(.2);
    expect(bent!.z - 20).toBeCloseTo(high * Math.sin(.2)); // Ahead is +x: their right is +z.
    expect(bent!.y - 1).toBeCloseTo(high * Math.cos(.2));
    expect(onVehicle("e-moped").figures[0]!.act).toBe("scooter");
  });
  it("is taken off the bike of a frame, before its file is in too", () => {
    const [bike] = trafficInstances([{ id: "cycle.1.0", mode: "cycle", vehicleModel: "omafiets", at: [10, 1, 20], heading: 0, stride: 7, moving: true, driver: "cycle.1.0" }], "modern", {}, undefined, looks);
    const { rest, figures } = splitFigures([bike!], unitOfBodies(1), looks);
    expect(figures).toMatchObject([{ id: "cycle.1.0", act: "ride", stride: 7 }]);
    expect(figures[0]!.unit).toBeCloseTo(unitOfBodies(1));
    expect(figures[0]!.y + (SEAT * figures[0]!.unit) - 1).toBeCloseTo(personalSaddles.omafiets[1], 2);
    expect(rest).toHaveLength(1);
    expect(rest[0]!.body).toBeUndefined();
    expect(rest[0]!.mesh).toBe(bike!.body!.carrierMesh);
  });
});

describe("who works at a desk", () => {
  const act = (rest: object): Act | undefined => splitFigures([{ at: [0, 0, 0], turn: [1, 0], scale: 1, body: body({ posture: "seated", rest }) } as unknown as BodyTraffic], unitOfBodies(1), looks).figures[0]?.act;
  const top = .27 * unitOfBodies(1);
  it("has the hands on the keyboard, and in the lap where there is none", () => {
    expect(act({ kind: "desk", top })).toBe("type");
    expect(act({ kind: "desk", top: 2 * top })).toBe("sit");
    expect(act({ kind: "desk" })).toBe("sit");
    expect(act({ kind: "chair" })).toBe("sit");
    const seat = { id: "mira", at: [0, 0, 0], heading: 0, scale: 1, posture: "seated", hardware: {}, ink: [], rest: { kind: "desk", top } };
    const layers = [{ mesh: { robotBodies: [seat], figures: new Map([["mira", [[0, 1]]]]) }, alpha: 1 }];
    expect(roomFigures({ layers } as unknown as Parameters<typeof roomFigures>[0], looks).figures[0]!.act).toBe("type");
    for (const p of data.persons) for (const side of [0, 1]) for (let i = 0; i < p.clips["type"]![1]; i++) {
      const [x, y, z] = middle(p, p.clips["type"]![0] + i, FINGERS[side]!);
      expect(Math.abs(x), p.id).toBeLessThan(.17); expect(z, p.id).toBeGreaterThan(.5); expect(z, p.id).toBeLessThan(.68); // The keys lie 61 cm before the seat.
      expect(y, p.id).toBeGreaterThan(.28); expect(y, p.id).toBeLessThan(.38);
    }
  });
});
