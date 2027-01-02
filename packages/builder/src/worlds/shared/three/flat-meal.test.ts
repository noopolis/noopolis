import { readFile } from "node:fs/promises";
import { Euler, Quaternion, Vector3 } from "three";
import { expect, test } from "vitest";
import { restSkeleton } from "../layout/index.ts";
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
      const rows: number[][] = [];
      let lips = Infinity, food = Infinity, gap = 0;
      for (let tick = 0; tick <= 240; tick++) {
        const time = tick / 24;
        const { sample } = diningPose(data, 150, tall);
        const frame = seatedWork(sample, tall, prop, time);
        poseResident(dst, { id, character: "", measures, rest, legs: .385, metre: 1, time,
          blink: false, talk: 0, surfaces: { floor: 0, seat: .45, top: .75 }, fittedHands: true, fittedSeat: true,
          sample, prop, frame }, tall, undefined, 1);
        const hip = point(0, tall ? new Vector3(0, .92, -.033) : new Vector3(0, .85, -.008));
        const neck = point(2, tall ? new Vector3(0, 1.484, -.014) : new Vector3(0, 1.395, -.027));
        const shoulder = point(31, tall ? new Vector3(-.187, 1.38, -.008) : new Vector3(-.159, 1.317, -.005));
        const elbow = point(32, bindElbow.clone()), wrist = point(34, bindWrist.clone());
        const upper = elbow.clone().sub(shoulder), lower = wrist.clone().sub(elbow);
        if (prop === "fork") {
          const turn = new Quaternion().setFromEuler(new Euler(frame.tilt, frame.yaw, -frame.roll!, "YXZ"));
          const centre = new Vector3(-frame.x, frame.y, frame.z);
          const tip = new Vector3(0, 0, .1055).applyQuaternion(turn).add(centre);
          const mouth = new Vector3(-.003, .102, .133).applyQuaternion(q(54)).add(neck);
          lips = Math.min(lips, tip.distanceTo(mouth));
          food = Math.min(food, tip.distanceTo(new Vector3(-.025, .786, .36)));
          const grip = handContact(tall, "fork")!.propFromWrist;
          gap = Math.max(gap, new Vector3(...grip.position).applyQuaternion(turn).add(centre).distanceTo(wrist));
        }
        const bend = degrees(bindWrist.clone().sub(bindElbow).applyQuaternion(q(34)), lower);
        rows.push([-upper.y * 1000, degrees(upper, hip.clone().sub(neck)), degrees(upper, lower), bend, neck.z - hip.z]);
      }
      if (prop === "fork") {
        expect(lips).toBeLessThan(.008);
        expect(food).toBeLessThan(.006);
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
