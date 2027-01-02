import assert from "node:assert/strict";
import { test } from "vitest";
import { Quaternion, Vector3 } from "three";
import { bedMotion, linenAt, linenFrame, restLegLength, restSkeleton, sleeperMatrices, type LinenPlan, type PlacedFixture } from "../layout/index.ts";
import { atCounter, cooking, washing, worktop } from "./flat-hands.ts";
import { gripFor } from "./flat-hold-data.ts";
import { handProp } from "./flat-props.ts";
import { poseResident, tuckedIn, type ResidentDraw } from "./flat-rig.ts";
import { FlatTasks } from "./flat-tasks.ts";
import { tendBed } from "./linen-hands.ts";
import type { BodyTraffic } from "./body-parts.ts";
import type { TrafficItem } from "./scene-input.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const stand = restSkeleton("standing", measures);
const seat = restSkeleton("seated", measures);
const bind = {
  tall: { shoulder: new Vector3(.187, 1.38, -.008), elbow: new Vector3(.351, 1.191, -.01), wrist: new Vector3(.483, 1.065, .177) },
  small: { shoulder: new Vector3(.159, 1.317, -.005), elbow: new Vector3(.324, 1.138, -.001), wrist: new Vector3(.438, 1.013, .139) },
};

const almagroUnit = .5874;
const metre = .4167;
const fixture = (name: "cooker-60" | "basin" | "sink-60"): PlacedFixture => ({
  name, at: [0, 0, 0], scale: name === "basin" ? [.441, .4167, .47] : [almagroUnit, .4167, almagroUnit], heading: 0,
});
const bedKeeper: LinenPlan["keeper"] = {
  id: "mara", at: [0, .31 * almagroUnit, 0], heading: 0, scale: almagroUnit,
  cover: { id: "bed", edge: -1, length: 1.81 * almagroUnit, width: 1.84 * almagroUnit, height: .31 * almagroUnit, offset: -.34 * almagroUnit },
};
const plan: LinenPlan = { keeper: bedKeeper, berths: [bedKeeper], start: 452, replace: 562, habit: "wash" };

function xform(data: Int16Array, bone: number, p: Vector3): Vector3 {
  const o = bone * 8;
  const q = new Quaternion(data[o]! / 32767, data[o + 1]! / 32767, data[o + 2]! / 32767, data[o + 3]! / 32767).normalize();
  const t = new Vector3(data[o + 4]! * 4 / 32767, data[o + 5]! * 4 / 32767, data[o + 6]! * 4 / 32767);
  return p.clone().applyQuaternion(q).add(t);
}

function checkArmLengths(data: Int16Array, tall: boolean, label: string): { elbows: [Vector3, Vector3]; wrists: [Vector3, Vector3] } {
  const b = tall ? bind.tall : bind.small;
  const l1 = b.shoulder.distanceTo(b.elbow), l2 = b.elbow.distanceTo(b.wrist);
  const elbows: Vector3[] = [], wrists: Vector3[] = [];
  for (const side of [0, 1] as const) {
    const sign = side ? -1 : 1, a = side ? 30 : 6;
    const sh = new Vector3(sign * b.shoulder.x, b.shoulder.y, b.shoulder.z);
    const el = new Vector3(sign * b.elbow.x, b.elbow.y, b.elbow.z);
    const wr = new Vector3(sign * b.wrist.x, b.wrist.y, b.wrist.z);
    const S = xform(data, a + 1, sh), E_up = xform(data, a + 1, el), E = xform(data, a + 2, el);
    const W_lo = xform(data, a + 2, wr), W = xform(data, a + 4, wr);
    const err1 = Math.abs(S.distanceTo(E) - l1) / l1;
    const err2 = Math.abs(E.distanceTo(W) - l2) / l2;
    assert.ok(err1 <= .01, `${label} side=${side} upper arm error ${(err1 * 100).toFixed(2)}%`);
    assert.ok(err2 <= .01, `${label} side=${side} forearm error ${(err2 * 100).toFixed(2)}%`);
    assert.ok(E_up.distanceTo(E) < .002, `${label} side=${side} elbow gap ${E_up.distanceTo(E).toFixed(4)}`);
    assert.ok(W_lo.distanceTo(W) < .002, `${label} side=${side} wrist cuff gap ${W_lo.distanceTo(W).toFixed(4)}`);
    elbows.push(E);
    wrists.push(W);
  }
  return { elbows: elbows as [Vector3, Vector3], wrists: wrists as [Vector3, Vector3] };
}

function makeActor(tall: boolean): TrafficItem {
  const scale = tall ? .8352 : .8648;
  return {
    at: [0, 0, 0], turn: [1, 0], scale,
    character: {
      id: tall ? "julian" : "mara", character: tall ? "almagro/julian" : "almagro/mara",
      measures, rest: stand, legs: restLegLength(stand), metre: metre / scale, time: 0, blink: false, talk: 0,
    },
  } as unknown as TrafficItem;
}

test("residents use the same metre as the installed kitchen, independent of their fallback scale", () => {
  const fixtures = [fixture("cooker-60"), fixture("basin")];
  const flat = { fixtures, near: true, lockdown: true, beds: [linenAt(plan, 460)] };
  for (const tall of [true, false]) {
    const actor = { ...makeActor(tall), roomLight: 4 };
    const [fitted] = new FlatTasks().update(flat, [], [actor], 0);
    const unit = (fitted!.character as ResidentDraw).metre! * actor.scale;
    for (const [i, expected] of [0.90, 0.85].entries()) {
      const height = worktop(fixtures[i]!).height / unit;
      assert.ok(Math.abs(height / expected - 1) <= .04, `surface ${i} at ${height} m`);
    }
  }
});

test("the cook uses the stance of the body at the stove", () => {
  const stove = fixture("cooker-60");
  const flat = { fixtures: [stove], near: true, lockdown: true, beds: [linenAt(plan, 460)] };
  const room = new FlatTasks();
  for (const tall of [true, false]) {
    const actor = { ...makeActor(tall), roomLight: 4 };
    const cook = { at: stove.at, body: { id: actor.character!.id, rest: { kind: "stove" } } } as BodyTraffic;
    for (const time of [0, 12, 21]) {
      const [fitted] = room.update(flat, [cook], [actor], time);
      const expected = atCounter(actor, stove, cooking(time, tall));
      assert.deepEqual(fitted!.at, expected.at);
      assert.deepEqual((fitted!.character as ResidentDraw).holds, (expected.character as ResidentDraw).holds);
    }
  }
  room.dispose();
});

test("both residents keep arm bone lengths within 1 percent across a whole day at every 5 minutes", () => {
  const data = new Int16Array(67 * 8);
  const stove = fixture("cooker-60"), basin = fixture("basin"), sink = fixture("sink-60");
  for (let minute = 0; minute < 1440; minute += 5) {
    const sec = (minute * 1.7) % 28;
    for (const tall of [false, true]) {
      const actor = makeActor(tall);
      let draw: ResidentDraw;
      if (minute < 430 || minute >= 1380) {
        const sleep = bedMotion(bedKeeper.cover, actor.character!.id, minute, minute >= 425 ? (minute - 425) / 5 : 0);
        const pose = sleeperMatrices({ rest: stand, measures }, sleep, actor.scale, sec, almagroUnit);
        draw = tuckedIn({ ...actor.character!, pose, time: sec }, sleep);
      } else if (minute >= 452 && minute < 458 && !tall) {
        const at = linenFrame(bedKeeper).point(-1.18, -.31, .72);
        draw = tendBed({ ...actor, at }, linenAt(plan, minute), sec, metre).character!;
      } else if (minute >= 458 && minute < 464 && tall) {
        draw = atCounter(actor, basin, washing(sec, false)).character!;
      } else if ((minute >= 464 && minute < 480) || (minute >= 1110 && minute < 1140)) {
        draw = atCounter(actor, stove, cooking(sec, tall)).character!;
      } else if (minute >= 490 && minute < 520) {
        draw = { ...actor.character!, rest: seat, surfaces: { seat: .305, floor: -.012 }, prop: handProp({ kind: "table" }), time: sec };
      } else if (minute >= 520 && minute < 535) {
        draw = atCounter(actor, sink, washing(sec, true)).character!;
      } else if (minute >= 540 && minute < 720) {
        draw = { ...actor.character!, rest: seat, surfaces: { seat: .305, floor: -.012 },
          prop: handProp(tall ? { kind: "table", act: "tinker" } : { kind: "desk" }), time: sec };
      } else if (minute >= 840 && minute < 1020) {
        draw = { ...actor.character!, rest: seat, surfaces: { seat: .305, floor: -.012 },
          prop: handProp({ kind: "chair", act: "read" }), time: sec };
      } else if (minute >= 1200 && minute < 1380) {
        draw = { ...actor.character!, rest: seat, surfaces: { seat: .305, floor: -.028, front: .192 },
          prop: handProp({ kind: "sofa", act: tall ? "game" : "scroll" }), time: sec };
      } else {
        draw = { ...actor.character!, time: sec };
      }
      poseResident(data, draw, tall);
      checkArmLengths(data, tall, `day m=${minute} ${tall ? "julian" : "mara"}`);
    }
  }
});

test("every standing chore at 0.2s keeps true arms, elbows clear of furniture, and hands on tools within 15mm", () => {
  const data = new Int16Array(67 * 8);
  const checkCounter = (name: "cooker-60" | "basin" | "sink-60", dur: number, tall: boolean) => {
    const f = fixture(name), top = worktop(f), topH = top.height / metre;
    const actor = makeActor(tall), b = tall ? bind.tall : bind.small;
    let touchedTapBeforeWater = false;
    for (let step = 0; step <= Math.round(dur / .2); step++) {
      const t = +(step * .2).toFixed(1);
      const hands = name === "cooker-60" ? cooking(t, tall) : washing(t, name === "sink-60");
      const item = atCounter(actor, f, hands);
      const size = item.scale * poseResident(data, item.character!, tall);
      const { elbows } = checkArmLengths(data, tall, `${name} t=${t}`);
      checkPosture(data, true, name + " " + t, tall);
      if (name === "basin") {
        const crown = xform(data, 54, new Vector3(0, 1.62, .10));
        const headZ = hands.at[2] - crown.z * size / top.unit;
        assert.ok(headZ > -.07, `${name} t=${t} head ${headZ.toFixed(3)} too close to mirror (-0.17)`);
      }
      for (const side of [0, 1] as const) {
        const sign = side ? -1 : 1, a = side ? 30 : 6;
        const elbowY = elbows[side].y * size / metre;
        assert.ok(elbowY > topH + .12, `${name} t=${t} side=${side} elbow ${elbowY.toFixed(3)}m too close to worktop ${topH.toFixed(3)}m`);
        const knuckles = tall ? new Vector3(sign * .091, -.083, .058) : new Vector3(sign * .055, -.095, .071);
        // During a grasp the palm closes around an axis offset from the line of the knuckles.
        const palm = knuckles.multiplyScalar(.77), hold = hands.holds?.[side];
        if (hold?.name) {
          const { position, rotation } = gripFor(hold.name, tall).propFromWrist;
          const local = new Vector3(...position).negate().applyQuaternion(new Quaternion().fromArray(rotation).normalize().invert());
          palm.lerp(local, hold.weight);
        }
        const gripLocal = new Vector3(sign * b.wrist.x, b.wrist.y, b.wrist.z).add(palm);
        const P = xform(data, a + 4, gripLocal);
        const [ahead, across] = item.turn;
        const wx = item.at[0]! + (P.x * across! + P.z * ahead!) * size;
        const wy = item.at[1]! + P.y * size;
        const wz = item.at[2]! + (-P.x * ahead! + P.z * across!) * size;
        const goal = top.point(side ? hands.right : hands.left);
        const distMm = Math.hypot(wx - goal[0], wy - goal[1], wz - goal[2]) / metre * 1000;
        assert.ok(distMm <= 15, `${name} t=${t} side=${side} hand-to-tool ${distMm.toFixed(1)}mm > 15mm`);
        if (name === "basin" && side === 1 && t < 3.1) {
          const lever = top.point([0, .122, -.133]);
          if (Math.hypot(wx - lever[0], wy - lever[1], wz - lever[2]) / metre * 1000 <= 15) touchedTapBeforeWater = true;
        }
      }
    }
    if (name === "basin") assert.ok(touchedTapBeforeWater, "washing hand must reach tap lever before water runs");
  };
  checkCounter("cooker-60", 28, true);
  checkCounter("cooker-60", 28, false);
  checkCounter("basin", 18, true);
  checkCounter("sink-60", 18, true);

  // Making, stripping and refreshing the bed for Mara every 0.2s
  const mara = makeActor(false);
  const at = linenFrame(bedKeeper).point(-1.18, -.31, .72);
  for (const minute of [453, 455.5, 457, 563, 565]) {
    for (let step = 0; step <= 25; step++) {
      const sec = +(step * .2).toFixed(1);
      const item = tendBed({ ...mara, at }, linenAt(plan, minute), sec, metre);
      const size = item.scale * poseResident(data, item.character!, false);
      checkPosture(data, false, "bed " + minute);
      const { elbows } = checkArmLengths(data, false, `bed m=${minute} t=${sec}`);
      for (const side of [0, 1] as const) {
        const elbowY = elbows[side].y * size / metre;
        assert.ok(elbowY > .31 + .15, `bed m=${minute} t=${sec} elbow ${elbowY.toFixed(3)}m too close to mattress`);
      }
    }
  }
  assert.equal(handProp({ kind: "table" }), "fork");
});

function checkPosture(data: Int16Array, counter: boolean, label: string, tall = counter): void {
  const b = tall ? bind.tall : bind.small;
  const hip = tall ? [.109, .92, -.033] as const : [.10, .85, -.008] as const;
  const knee = tall ? [.151, .501, .001] as const : [.125, .463, .027] as const;
  const heel = tall ? [.195, .071, -.01] as const : [.168, .07, .005] as const;
  const at = (bone: number, p: Vector3) => xform(data, bone, p);
  const angle = (a: Vector3, v: Vector3, c: Vector3) => a.clone().sub(v).angleTo(c.clone().sub(v)) * 180 / Math.PI;
  const up = new Vector3(0, 1, 0);
  const base = at(0, new Vector3(0, hip[1], hip[2]));
  const neck = at(54, tall ? new Vector3(0, 1.484, -.014) : new Vector3(0, 1.395, -.027));
  const lean = neck.sub(base).angleTo(up) * 180 / Math.PI;
  assert.ok(lean <= (counter ? 20 : 80), label + " back " + lean);
  for (const side of [0, 1]) {
    const sign = side ? -1 : 1, leg = side ? 62 : 59, arm = side ? 30 : 6;
    const mirror = (p: Vector3) => new Vector3(sign * p.x, p.y, p.z);
    const h = at(leg, mirror(new Vector3(...hip))), k = at(leg + 1, mirror(new Vector3(...knee)));
    const f = at(leg + 2, mirror(new Vector3(...heel)));
    const bend = angle(h, k, f);
    assert.ok(bend >= (counter ? 165 : 140), label + " knee " + bend);
    assert.ok(Math.abs(f.y - (tall ? .074 : .07)) < .001, label + " sole");
    assert.deepEqual([...data.slice((leg + 2) * 8, (leg + 2) * 8 + 4)], [0, 0, 0, 32767]);
    if (counter) {
      const e = at(arm + 2, mirror(b.elbow)), w = at(arm + 4, mirror(b.wrist));
      const elbow = angle(at(arm + 1, mirror(b.shoulder)), e, w);
      assert.ok(elbow >= 80 && elbow <= 130, label + " elbow " + elbow);
      assert.ok(sign * e.x > .165, label + " elbow inside chest " + sign * e.x);
    }
  }
}
