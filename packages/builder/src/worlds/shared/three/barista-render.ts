import { BAR, brewPose, hinge, MODEL_PER_METRE, outlet, plusBar, STAFF_TO_COUNTER, type BaristaFrame, type Point3 as V } from "../layout/index.ts";
import { baristaMesh, type BaristaPart } from "./barista-parts.ts";
import type { BodyTraffic } from "./body-parts.ts";

type Part = Pick<BodyTraffic, "mesh" | "at" | "scale" | "step" | "indoors" | "roomLight" | "rig"> & {
  id: string; mode: "walk"; model: "robot"; turn: [number, number]; ink: [number, number, number]; heading: number; alpha: number;
};

// The counter is a rigid frame in any rotated building. The existing instanced
// pitch transform lets each link point exactly at the next joint without a new
// vertex buffer or a per-frame mesh cache.
export function workingBarista(out: { push(part: Part): void }, id: string, sceneScale: number, frame: BaristaFrame): void {
  const { front, origin, time: t, trial, blend } = frame;
  const k = sceneScale * MODEL_PER_METRE, c = Math.cos(front), s = Math.sin(front);
  const piece = (name: BaristaPart, [x, y, z]: V, heading = front, pitch = 0, size = 1, alpha = 1): void => {
    if (alpha <= 0 || size <= 0) return;
    out.push({
      id: name === "trunk" ? id : id + "/" + name, mode: "walk", model: "robot", indoors: true, roomLight: 4,
      at: plusBar(origin, (x * s + z * c) * k, y * k, (z * s - x * c) * k), turn: [Math.cos(heading), Math.sin(heading)], heading,
      scale: k * size, step: 0, ink: [1, 1, 1], mesh: baristaMesh(name), rig: [pitch, 0, 0, 0, 0], alpha
    });
  };
  const link = (part: BaristaPart, a: V, b: V): void => {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    piece(part, a, front - Math.atan2(x, z), Math.atan2(y, Math.hypot(x, z)), Math.hypot(x, y, z));
  };
  const pose = brewPose(frame);
  const { root, foot, yaw, right, left, basket, twist, tamp, cup, pitcher, pour, bread, sample, adjust } = pose;
  piece("trunk", root, front - yaw);
  piece("head", plusBar(root, .065 * Math.sin(yaw), .696, .046), front - 1.42 * yaw, -.26 + .04 * Math.sin(t * 2) + sample * .17);
  for (const side of [-1, 1]) {
    const hip = plusBar(root, .119 * side, 0, 0), ankle = foot(side);
    const knee = hinge(hip, ankle, .386, [0, 0, 1]);
    piece("hip", hip);
    link("leg", hip, knee);
    piece("joint", knee);
    link("shin", knee, ankle);
    piece("boot", ankle, front - .12 * side, -.16 * (ankle[1] - .091) / .095);
    const shoulder = plusBar(root, side * .226 * Math.cos(yaw), .454, -side * .226 * Math.sin(yaw));
    const grip = side < 0 ? right : left, elbow = hinge(shoulder, grip, .38, [side * .6, -1, -.38]);
    piece("hip", shoulder);
    link("arm", shoulder, elbow);
    piece("joint", elbow);
    link("wrist", elbow, grip);
    piece("claw", grip, front - yaw);
  }
  piece("collar", [BAR.grinder, BAR.work + .298, STAFF_TO_COUNTER], front + adjust * 9);
  piece("filter", basket, front + Math.PI + twist);
  piece("tamp", tamp);
  piece("jug", pitcher, front - Math.PI / 2, pour * .98);
  if (t > 2 && t < 6.85) link("grounds", plusBar(basket, 0, .022, 0), plusBar(basket, 0, .052, 0));
  if (t > 14 && t < 24) for (const dx of [-.021, .021]) link("grounds", plusBar(outlet, dx, 0, 0), plusBar(cup, dx, .065, 0));
  if (t > 24 && t < 28) for (let i = 0; i < 5; i++) {
    const u = (t * 1.6 + i / 5) % 1;
    piece("steam", plusBar(pitcher, .027 * Math.sin(t * 4 + i), .13 + .21 * u, -.02), front, 0, .52 + u, .34 * (1 - u) * blend);
  }
  if (pour > .45) link("milk", plusBar(pitcher, -.048 * Math.cos(pour) - .12 * Math.sin(pour), .12 * Math.cos(pour) - .048 * Math.sin(pour), 0),
    plusBar(cup, .014 * Math.sin(t * 7), .07, 0));
  piece("cup", cup, front, sample * .42);
  if (t > 14) {
    const surface = plusBar(cup, 0, .071, -.03 * sample);
    piece("espresso", surface, front, sample * .42);
    if (t > 30) piece("foam", plusBar(surface, 0, .002, 0), front, sample * .42, Math.min(1, (t - 30) / 3));
    if (t > 32) piece(trial ? "cocoa" : "heart", plusBar(surface, 0, .004, 0), front, sample * .42, Math.min(1, t - 32));
  }
  piece("pastry", bread, front - Math.PI / 2);
}
