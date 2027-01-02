import { restingFork } from "./flat-sip.ts";
import { seatedWork } from "./flat-meal.ts";
import { smooth } from "../../core/index.ts";
import { Euler, Quaternion, Vector3 } from "three";
import { handContact } from "./flat-hand-data.ts";
import type { BodySample } from "./flat-limbs.ts";
import type { PropFrame } from "./flat-fingers.ts";
import { unzip } from "./library/pack.ts";

const frames = 463, channels = 64;
const clips = new Map<boolean, Int16Array>();
const seated = new Map<boolean, BodySample>();
export const diningSeat = (taller: boolean) => seated.get(taller);
let loading: Promise<void> | undefined;

// Each signed channel has two byte planes of frame deltas. Accumulation wraps at 16 bits.
export async function decodeDining(bytes: Uint8Array) {
  const packed = new Uint8Array(await unzip(bytes));
  if (packed.length !== frames * channels * 2) throw Error("Invalid dining motion length");
  const data = new Int16Array(frames * channels);
  for (let j = 0; j < channels; j++) {
    let value = 0;
    for (let i = 0, k = j * frames * 2; i < frames; i++, k++) {
      value += packed[k]! | packed[k + frames]! << 8;
      data[i * channels + j] = value;
    }
  }
  return data;
}

export function prepareDining() {
  return loading ??= Promise.all([new URL("./dining-mara.bin", import.meta.url), new URL("./dining-julian.bin", import.meta.url)]
    .map(async (url, i) => {
      const response = await fetch(url);
      if (!response.ok) throw Error("Dining motion unavailable");
      const data = await decodeDining(new Uint8Array(await response.arrayBuffer()));
      clips.set(i === 1, data);
      seated.set(i === 1, { ...diningPose(data, chairFrame({ settled: 1 }), i === 1).sample, seatedBase: true });
    })).then(() => {});
}

export interface DiningClock { settled: number; rising?: boolean | undefined; meal?: boolean | undefined }
export function chairFrame(clock: DiningClock) {
  const n = clock.rising ? 133 : 136;
  const t = Math.max(0, Math.min(1, clock.settled * (clock.meal ? 1 + 24 / n : 1)));
  return clock.rising ? 448 - 133 * t : 14 + 136 * t;
}

// Stretch only the interval with the phone already in the hand.
export function phoneFrameAt(elapsed: number, remaining: number) {
  const rate = Math.max(24, 164 / Math.max(.001, elapsed + remaining));
  return 151 + Math.max(0, Math.min(82, rate * elapsed)) + Math.max(0, 82 - rate * Math.max(0, remaining));
}

const up = new Vector3(0, 1, 0);
export function diningPose(data: Int16Array, frame: number, taller: boolean, reading = false) {
  const a = Math.floor(frame) * channels, b = Math.min(a + channels, data.length - channels), t = frame % 1;
  const number = (i: number) => (data[a + i]! * (1 - t) + data[b + i]! * t) / 10000;
  const vector = (i: number) => new Vector3(number(i), number(i + 1), number(i + 2));
  const rotation = (i: number) => new Quaternion().fromArray(data, a + i).normalize()
    .slerp(new Quaternion().fromArray(data, b + i).normalize(), t);
  const yaw = number(53), undo = new Quaternion().setFromAxisAngle(up, -yaw);
  const local = (i: number) => vector(i).applyQuaternion(undo);
  const turn = (i: number) => rotation(i).premultiply(undo);
  const sample: BodySample = {
    hips: local(0), waist: local(3), pelvis: turn(6), chest: turn(10), head: turn(14),
    shoulders: [rotation(18), rotation(35)], elbows: [local(22).normalize(), local(39).normalize()],
    wrists: [{ position: local(25), rotation: turn(28) }, { position: local(42), rotation: turn(45) }],
    feet: [local(32), local(49)], shoes: [number(54) - yaw, number(55) - yaw],
  };
  let phone: PropFrame | undefined;
  if (reading) {
    const centre = local(56), q = turn(59), e = new Euler().setFromQuaternion(q, "YXZ");
    const weight = number(63) / 3;
    sample.wrists![1].held = { key: "reading", centre, rotation: q, grip: handContact(taller, "reading")!.propFromWrist, weight };
    phone = { x: -centre.x, y: centre.y, z: centre.z, tilt: e.x, yaw: e.y, roll: -e.z, width: 0, lift: 0, reach: 0, hold: "reading" };
  }
  return { sample, phone, yaw, slide: number(52) };
}

export function slideAt(frame: number) {
  const data = clips.get(false) ?? clips.get(true);
  if (!data) return 0;
  const i = Math.floor(frame) * channels + 52, t = frame % 1;
  return (data[i]! * (1 - t) + data[i + channels]! * t) / 10000;
}

export function sampleChair(taller: boolean, clock: DiningClock, reading = false) {
  const data = clips.get(taller);
  return data && diningPose(data, chairFrame(clock), taller, reading);
}

export function sampleDiningPhone(taller: boolean, elapsed: number, remaining: number) {
  const data = clips.get(taller);
  return data && diningPose(data, phoneFrameAt(elapsed, remaining), taller, true);
}

// One second with the chair still. Keep the handle on the table.
export function diningFork(sample: BodySample, clock: DiningClock, tall: boolean, seconds: number, food?: Vector3, size = 1) {
  const n = clock.rising ? 133 : 136;
  const time = ((n + 24) * clock.settled - n) / 24;
  const lift = smooth(.57, 1, time), weight = smooth(.04, .57, time);
  const eating = seatedWork(sample, tall, "fork", seconds, food, lift, size);
  const x = restingFork.x + (eating.x - restingFork.x) * lift, y = restingFork.y + (eating.y - restingFork.y) * lift;
  const z = restingFork.z + (eating.z - restingFork.z) * lift, tilt = eating.tilt * lift + restingFork.tilt * (1 - lift);
  const yaw = (eating.yaw ?? 0) * lift + restingFork.yaw * (1 - lift), roll = (eating.roll ?? 0) * lift + restingFork.roll * (1 - lift);
  const frame = { ...eating, x, y, z, tilt, yaw, roll };
  if (weight > 0) {
    const hand = handContact(tall, "fork")!, wrist = sample.wrists![1];
    wrist.position.y += .065 * Math.sin(weight * Math.PI);
    wrist.held = { key: "fork", centre: new Vector3(-x, y, z).divideScalar(size), rotation: new Quaternion().setFromEuler(new Euler(tilt, yaw, -roll, "YXZ")),
      grip: hand.propFromWrist, weight };
    sample.elbows![1].lerp(new Vector3(...hand.pole), weight * (1 - lift));
  } else delete sample.wrists![1].held;
  return frame;
}
