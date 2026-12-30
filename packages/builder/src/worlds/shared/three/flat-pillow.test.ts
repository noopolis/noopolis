import assert from "node:assert/strict";
import { test } from "vitest";
import { Quaternion, Vector3 } from "three";
import { bedMotion, linenAt, linenFrame, restLegLength, restSkeleton, sleeperMatrices, type OpenFlat, type PlacedBed } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { mattressTop } from "./flat-furniture.ts";
import { poseResident, tuckedIn } from "./flat-rig.ts";
import { FlatTasks } from "./flat-tasks.ts";
import { drape } from "./linen-cover.ts";
import { pillows, weights } from "./linen-pad.ts";
import type { TrafficItem } from "./scene-input.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 }, rest = restSkeleton("standing", measures);
/** Middle of the skull in the body at rest and half its width with the hair, metres. */
const skulls = { tall: [[0, 1.658, .032], .097], small: [[0, 1.567, .014], .09] } as const;
const berths: PlacedBed[] = [-1, 1].map(edge => ({ id: "sleeper" + edge, at: [0, .31, 0], heading: 0, scale: 1,
  cover: { id: "sleeper" + edge, edge, length: 1.81, width: 2.08, height: .31, offset: edge * .37 } }));

/** For each sleeper: the lowest point of the skull and the pillow under it, in the frame of the bed. */
function resting(metre: number, minute: number, build = 1) {
  const plan = { berths, keeper: berths[0]!, habit: "make" as const, start: 452, replace: 562 }, linen = linenAt(plan, minute);
  const flat = { beds: [linen], fixtures: [{ name: "cooker-60", at: [9, 0, 9], scale: [metre, metre, metre] }], near: true, lockdown: true } as unknown as OpenFlat;
  const sleeps = new Map(berths.map(b => [b.id, bedMotion(b.cover, b.id, minute, 0)])), cases: number[][] = [];
  const loads = weights(linen, sleeps, metre);
  const sheet: number[][] = [];
  pillows((x, y, z) => cases.push([x, y, z]), loads, 2.08, linen.straight);
  drape((x, y, z) => sheet.push([x, y, z]), 2.08, linen, loads, 0);
  const top = cases.filter((_, i) => i % (2 * 29 * 19) < 29 * 19);
  return berths.map((bed, i) => {
    const tall = !i, scale = (tall ? 1.42 : 1.47) * build, sleep = sleeps.get(bed.id)!, frame = linenFrame(bed);
    const character = tuckedIn({ id: bed.id, character: "", measures, rest, legs: restLegLength(rest), blink: false, talk: 0, time: 0,
      pose: sleeperMatrices({ rest, measures } as never, sleep, scale, 0, 1) }, sleep);
    const item = { at: bed.at, turn: [1, 0], scale, roomLight: 4, character } as unknown as TrafficItem;
    const [placed] = new FlatTasks().update(flat, [{ body: { id: bed.id, bed: sleep } } as unknown as BodyTraffic], [item], 0);
    const data = new Int16Array(67 * 8), size = poseResident(data, placed!.character as typeof character, tall) * scale, o = 54 * 8;
    const [middle, half] = skulls[tall ? "tall" : "small"], turn = new Quaternion(data[o]!, data[o + 1]!, data[o + 2]!, data[o + 3]!).normalize();
    const skull = new Vector3(...middle).applyQuaternion(turn).add(new Vector3(data[o + 4]!, data[o + 5]!, data[o + 6]!).multiplyScalar(4 / 32767)).multiplyScalar(size);
    // The body's right is the bed's +z in the world and its front is +x, toward the headboard.
    const x = placed!.at[2]! + .125 * scale * sleep.side - skull.x - frame.origin[2], z = frame.origin[0] - placed!.at[0]! - skull.z;
    const rise = mattressTop * metre - bed.cover.height;
    const under = top.filter(p => Math.hypot(p[0]! - x, p[2]! - z) < .03).map(p => p[1]!);
    const along = top.filter(p => Math.abs(p[0]! - x) < .1).map(p => p[2]!);
    const lane = sheet.filter(p => Math.abs(p[0]! - bed.cover.offset) < .15);
    const hem = Math.min(...lane.map(p => p[2]!));
    const loft = Math.max(...lane.map(p => p[1]!)) / metre;
    // Upper bounds of the two clothed torsos lying flat and rolled onto a shoulder, in metres.
    const roll = Math.abs(sleep.roll);
    const body = tall ? .378 + .122 * roll : .356 + .103 * roll;
    return { hem, chin: z + .132 * size, gap: loft - body, low: placed!.at[1]! - bed.at[1] - rise + skull.y - half * size, pillow: Math.max(...under), z, middle: (Math.min(...along) + Math.max(...along)) / 2 };
  });
}

test("a sleeping head rests on the middle of its pillow, whatever the size of the body", () => {
  for (const build of [.9, 1, 1.1]) for (const metre of [1, .4167 / .5874]) for (const minute of [120, 180, 190, 300, 1415]) {
    for (const [i, s] of resting(metre, minute, build).entries()) {
      const who = `${i ? "small" : "tall"} at ${minute}, ${metre.toFixed(2)}: low ${s.low.toFixed(3)} pillow ${s.pillow.toFixed(3)} z ${s.z.toFixed(3)} middle ${s.middle.toFixed(3)}`;
      assert.ok(Math.abs(s.z - s.middle) < .03 * metre, "in the middle: " + who);
      assert.ok(s.hem > s.chin, "hem over chin: " + who);
      assert.ok(s.gap > 0 && s.gap <= .12, "loft above sleeper " + s.gap + ": " + who);
      assert.ok(s.low < s.pillow + .02, "not above the case: " + who);
      assert.ok(s.low > s.pillow - .04, "not through it: " + who);
    }
  }
});
