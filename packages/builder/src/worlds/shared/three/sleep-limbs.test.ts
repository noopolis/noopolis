import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { Quaternion, Vector3 } from "three";
import { smooth } from "../../core/index.ts";
import { bedMotion, restLegLength, sleeperMatrices, type BedCover } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import { cuffWrist } from "./flat-hand.ts";
import { peopleMotion } from "./people-motion.ts";
import { heelHeight, sockDrop, walkingDrop } from "./flat-socks.ts";
import { mattressTop } from "./flat-furniture.ts";
import { poseResident, restJoints, tuckedIn } from "./flat-rig.ts";
import { nightAt, type SleeperMotion } from "./sleep-poses.ts";

const unit = 5 / 12, berth = .587431693989071;

function checkMotion(tall: boolean, minute: number, entry: boolean, alone = false) {
  const id = tall ? "julian" : "mara", side = tall ? 1 : -1;
  const look = lookModel("person", id, "standing", false, { settled: "bed", top: "shirt", legs: "trousers" })!;
  const skin = look.near[0]!.skin!, { rest, measures } = skin, scale = berth * look.scale;
  const cover: BedCover = { id: "bed", edge: side, offset: side * .37 * berth, height: .31 * berth, length: 1.81 * berth, width: 1.86 * berth, clearance: .265 };
  const metre = unit / scale, bind = restJoints(tall), data = new Int16Array(67 * 8);
  const rotation = (i: number) => new Quaternion().fromArray(data, i * 8).normalize();
  const point = (i: number, v: Vector3) => v.clone().applyQuaternion(rotation(i)).addScaledVector(new Vector3().fromArray(data, i * 8 + 4), 4 / 32767);
  const last = new Map<number, { turn: Quaternion; at: Vector3 }>();
  const mate = alone || minute === 862 ? undefined : tall ? "mara" : "julian";
  const hold = nightAt("home", id, minute, side, mate);
  for (let step = 0; step <= 500; step++) {
    const exit = (entry ? 500 - step : step) / 500;
    const sleep: SleeperMotion = bedMotion(cover, id, minute, exit);
    if (exit < .23) {
      sleep.night = { ...hold, side, lane: cover.offset / unit, size: 1, other: 1, strength: 1 - smooth(0, .23, exit) };
    }
    const pose = sleeperMatrices(skin, sleep, scale, 0, berth);
    const draw = tuckedIn({ character: "", id, measures, rest, pose, legs: restLegLength(rest), time: 0, talk: 0, blink: false }, sleep);
    draw.metre = metre;
    draw.fittedHands = true;
    const shift = (.45 * scale - .064 * berth - .483 * unit) * (1 - exit);
    draw.pillow = [cover.offset / scale + side * .125, 0, (.276 * berth - shift) / scale];
    draw.targets!.floor = -(cover.height * exit + mattressTop * unit * (1 - exit)) / scale;
    const size = poseResident(data, draw, tall), floor = draw.targets!.floor / size;
    for (const [j, sign] of [[59, 1], [62, -1]] as const) {
      const label = id + " " + minute + " at " + exit + " leg " + sign;
      const mirror = (v: Vector3) => new Vector3(sign * v.x, v.y, v.z);
      const hip = mirror(bind.hip), knee = mirror(bind.knee), heel = mirror(bind.heel);
      const q = rotation(0).invert().multiply(rotation(j));
      const twist = Math.abs(new Vector3(q.x, q.y, q.z).dot(knee.clone().sub(hip).normalize()));
      assert.ok(2 * Math.atan2(twist, Math.abs(q.w)) < Math.PI / 4, "hip twist " + label);
      const a = sign > 0 ? 6 : 30, elbow = mirror(bind.elbow), wrist = cuffWrist(tall, sign);
      const hand = point(a + 4, wrist);
      for (const [i, v] of [[j, hip], [j + 1, knee], [j + 2, heel],
        [a + 1, mirror(bind.shoulder)], [a + 2, elbow], [a + 4, wrist]] as const) {
        const at = point(i, v), turn = rotation(i), previous = last.get(i);
        if (previous) {
          assert.ok(turn.angleTo(previous.turn) < .20, "turn " + label + " " + i + " " + turn.angleTo(previous.turn));
          assert.ok(at.distanceTo(previous.at) < .035, "step " + label + " " + i);
        }
        last.set(i, { at, turn });
      }
      assert.ok(point(a + 1, elbow).distanceTo(point(a + 2, elbow)) < .0005, "elbow gap " + label);
      assert.ok(point(a + 2, wrist).distanceTo(hand) < .0005, "wrist gap " + label);
      if (exit === 0) continue;
      // The palette stores each translation separately on a 0.122 mm grid.
      assert.ok(point(j, knee).distanceTo(point(j + 1, knee)) < .0005, "knee gap " + label);
      assert.ok(point(j + 1, heel).distanceTo(point(j + 2, heel)) < .0005, "ankle gap " + label);
      if (exit >= .1) assert.ok(rotation(j + 1).angleTo(rotation(j + 2)) < Math.PI / 3, "ankle turn " + label);
      if (exit < .23) continue;
      const forearm = wrist.clone().sub(elbow);
      assert.ok(forearm.clone().applyQuaternion(rotation(a + 2)).angleTo(forearm.applyQuaternion(rotation(a + 4))) < .76, "wrist " + label);
      if (!tall && sign === 1 && exit <= .8) {
        const start = point(j, hip), leg = point(j + 1, knee).sub(start).normalize();
        const above = new Vector3(0, 1, 0).addScaledVector(leg, -leg.y).normalize();
        assert.ok(hand.clone().sub(start).dot(above) > .17, "wrist above the skirt " + label);
      }
      if (exit >= .29 && exit <= .40) {
        const palm = new Vector3(-sign, -.32, .14).normalize().applyQuaternion(rotation(a + 4));
        assert.ok(palm.y < -.8, "palm down " + label);
        const above = hand.y - floor - mattressTop * metre / size;
        assert.ok(sign === side ? above > .02 && above < .065 : above > .16, "brace " + label);
      }
      if (exit >= .73) {
        for (const z of [0, .16]) {
          const sole = point(j + 2, new Vector3(heel.x, tall ? 0 : heelHeight, heel.z + z));
          if (!tall) sole.y -= sockDrop(exit);
          assert.ok(Math.abs(sole.y - floor) < .001, "sole " + label);
        }
      }
    }
  }
}

beforeAll(() => preloadBodyModels(["far", "people-mid", "people-near"]));

for (const tall of [false, true]) {
  test((tall ? "Julián" : "Mara") + " keeps the joints connected when getting up and lying down", () => {
    checkMotion(tall, tall ? 450 : 435, false);
    checkMotion(tall, 1400, true);
    checkMotion(tall, 180, false);
    checkMotion(tall, 435, false, true);
    checkMotion(tall, 862, true);
    checkMotion(tall, 862, false);
  });
}

test("the lower sock stays on the floor throughout the walk from bed", () => {
  const look = lookModel("person", "mara", "standing")!;
  const skin = look.near[0]!.skin!, { rest, measures } = skin;
  const data = new Int16Array(67 * 8), metre = unit / (berth * look.scale);
  for (let step = 0; step < 48; step++) {
    const time = step * Math.PI / 24;
    const pose = peopleMotion(skin, Math.sin(time), Math.cos(time), [], {});
    poseResident(data, { character: "", id: "mara", rest, measures, pose, metre,
      legs: restLegLength(rest), time, blink: false, talk: 0, fittedHands: true }, false);
    const drop = walkingDrop(data);
    const soles = [61, 64].map((foot) => {
      const turn = new Quaternion().fromArray(data, foot * 8).normalize();
      const sole = new Vector3(foot === 61 ? .168 : -.168, heelHeight, .14).applyQuaternion(turn);
      return sole.y + data[foot * 8 + 5]! * 4 / 32767 - drop;
    });
    assert.ok(Math.abs(Math.min(...soles)) < .0002, "step " + step);
  }
});
