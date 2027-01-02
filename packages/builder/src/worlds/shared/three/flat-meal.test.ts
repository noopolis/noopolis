import type { TrafficItem } from "./scene-input.ts";
import { readFile } from "node:fs/promises";
import { Euler, Quaternion, RawShaderMaterial, Vector3 } from "three";
import { expect, test } from "vitest";
import { cityMesh } from "./city-mesh.ts";
import { mealTarget } from "./flat-tasks.ts";
import { tableSetting } from "./flat-furniture.ts";
import { keepsakes } from "./flat-keepsakes.ts";
import { bodyFrame } from "./flat-props.ts";
import { linenAt, type PlacedBed, type PlacedFixture, restSkeleton } from "../layout/index.ts";
import { decodeDining, diningPose } from "./flat-dining.ts";
import { handContact, handData } from "./flat-hand-data.ts";
import { seatedWork } from "./flat-meal.ts";
import { poseResident } from "./flat-rig.ts";
import { forearms } from "./flat-twist.ts";

const degrees = (a: Vector3, b: Vector3) => a.angleTo(b) * 180 / Math.PI;

for (const tall of [false, true]) {
  const id = tall ? "julian" : "mara";
  for (const prop of ["fork", "laptop"] as const) {
    test(id + " keeps the " + prop + " within bent arm reach", async () => {
      const data = await decodeDining(await readFile(new URL("./dining-" + id + ".bin", import.meta.url)));
      const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
      const rest = restSkeleton("seated", measures), dst = new Int16Array(67 * 8);
      const q = (bone: number) => new Quaternion().fromArray(dst, bone * 8).normalize();
      const point = (bone: number, v: Vector3) => v.applyQuaternion(q(bone))
        .add(new Vector3().fromArray(dst, bone * 8 + 4).multiplyScalar(4 / 32767));
      const [x, y, z] = (tall ? forearms.tall : forearms.small).elbow;
      const bindElbow = new Vector3(-x, y, z), bindWrist = new Vector3(...handData(tall).wrist);
      const size = tall ? 1.01 : 1, unit = .417, plan = .587, side = tall ? -1 : 1;
      const angle = tall ? .9 : 1.77, c = Math.cos(angle), s = Math.sin(angle);
      const table: PlacedFixture = { name: "dining-table", at: [2, .5, 1], heading: angle + Math.PI / 2,
        scale: [.6 * plan, .63 / .76 * plan, plan] };
      const distance = side * .6 * plan;
      const item: TrafficItem = { at: [2 + distance * c, .5, 1 + distance * s], turn: [-side * c, -side * s],
        scale: unit, mesh: cityMesh(), step: 0, ink: [] };
      const target = mealTarget(table, item, unit, .5);
      const setting = tableSetting(table);
      expect(target.z).toBeCloseTo((Math.abs(distance) - setting.width) / unit, 5);
      expect(target.x).toBeCloseTo(0, 5);
      if (prop === "fork") {
        const bed: PlacedBed = { id: "bed", at: [2, .31, 0], heading: 0, scale: plan,
          cover: { id: "bed", edge: 1, length: 1.81 * plan, width: 1.35 * plan, height: .31, offset: 0 } };
        const material = new RawShaderMaterial();
        const [plate] = keepsakes({ beds: [linenAt({ keeper: bed, berths: [bed], start: 452, replace: 562, habit: "make" }, 180)],
          fixtures: [table, { name: "sink-60", at: [2, .5, 0], heading: 0, scale: [plan, unit, plan] }],
          near: true, lockdown: true }, material);
        const point = target.clone().multiply(new Vector3(-1, 1, 1)).applyMatrix4(bodyFrame(item, unit, .5));
        const vertices = plate!.geometry.getAttribute("position"), v = new Vector3();
        let gap = Infinity;
        for (let k = 0; k < vertices.count; k++) {
          gap = Math.min(gap, v.fromBufferAttribute(vertices, k).applyMatrix4(plate!.matrixWorld).distanceTo(point));
        }
        plate!.geometry.dispose();
        material.dispose();
        expect(gap / unit).toBeLessThan(.001);
      }
      const rows: number[][] = [];
      let lips = Infinity, food = Infinity, gap = 0;
      for (let tick = 0; tick <= 240; tick++) {
        const time = tick / 24;
        const { sample } = diningPose(data, 150, tall);
        const frame = seatedWork(sample, tall, prop, time, target, 1, size);
        poseResident(dst, { id, character: "", measures, rest, legs: .385, metre: 1, time,
          blink: false, talk: 0, surfaces: { floor: 0, seat: .45, top: .75 }, fittedHands: true, fittedSeat: true,
          sample, prop, frame }, tall, undefined, size);
        const hip = point(0, tall ? new Vector3(0, .92, -.033) : new Vector3(0, .85, -.008));
        const neck = point(2, tall ? new Vector3(0, 1.484, -.014) : new Vector3(0, 1.395, -.027));
        const shoulder = point(31, tall ? new Vector3(-.187, 1.38, -.008) : new Vector3(-.159, 1.317, -.005));
        const elbow = point(32, bindElbow.clone()), wrist = point(34, bindWrist.clone());
        const upper = elbow.clone().sub(shoulder), lower = wrist.clone().sub(elbow);
        if (prop === "fork") {
          const turn = new Quaternion().setFromEuler(new Euler(frame.tilt, frame.yaw, -frame.roll!, "YXZ"));
          const centre = new Vector3(-frame.x, frame.y, frame.z);
          const tip = new Vector3(0, 0, .1055).applyQuaternion(turn).add(centre);
          // Centre of the opening with the jaw down, below the resting upper lip.
          const mouth = new Vector3(-.001, .082, .131).applyQuaternion(q(54)).add(neck).multiplyScalar(size);
          if (time === 2.75) {
            expect(Math.abs(frame.tilt)).toBeLessThan(.12);
            expect(mouth.y - wrist.y * size).toBeGreaterThan(.05);
            expect(mouth.x - wrist.x * size).toBeGreaterThan(.10);
          }
          lips = Math.min(lips, tip.distanceTo(mouth));
          const tine = new Vector3(.0099, .0002, 0).applyQuaternion(turn).add(tip);
          food = Math.min(food, tine.distanceTo(target));
          const grip = handContact(tall, "fork")!.propFromWrist;
          gap = Math.max(gap, new Vector3(...grip.position).applyQuaternion(turn).addScaledVector(centre, 1 / size).distanceTo(wrist));
        }
        const bend = degrees(bindWrist.clone().sub(bindElbow).applyQuaternion(q(34)), lower);
        rows.push([-upper.y * 1000, degrees(upper, hip.clone().sub(neck)), degrees(upper, lower), bend, neck.z - hip.z]);
      }
      if (prop === "fork") {
        expect(lips).toBeLessThan(.008);
        expect(food).toBeLessThan(.003);
        expect(gap).toBeLessThan(.001);
      }
      const limits = prop === "fork" ? [[126, 220], [37, 69], [68, 134], [0, 50]] : [[180, 260], [0, 40], [75, 110]];
      for (const [i, [low, high]] of limits.entries()) {
        const values = rows.map(r => r[i]!);
        expect(Math.min(...values), "minimum " + i).toBeGreaterThanOrEqual(low!);
        expect(Math.max(...values), "maximum " + i).toBeLessThanOrEqual(high!);
      }
      expect(Math.min(...rows.map(r => r[4]!))).toBeGreaterThan(0);
    });
  }
}
