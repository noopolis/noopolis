import assert from "node:assert/strict";
import { test } from "vitest";
import { Line3, Mesh, Quaternion, RawShaderMaterial, Vector3 } from "three";
import { restLegLength, restSkeleton, type PlacedFixture } from "../layout/index.ts";
import { atCounter, cooking } from "./flat-hands.ts";
import { poseResident } from "./flat-rig.ts";
import { Tools } from "./flat-utensils.ts";
import type { TrafficItem } from "./scene-input.ts";

const metre = .4167, scale = .8352;
const hob: PlacedFixture = { name: "cooker-60", at: [0, 0, 0], scale: [.5874, metre, .5874], heading: Math.PI };
const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const rest = restSkeleton("standing", measures);
const actor = { at: [0, 0, 0], turn: [1, 0], scale, character: {
  measures, rest, legs: restLegLength(rest), metre: metre / scale, time: 0, grip: "cook",
} } as TrafficItem;

// Read the two end rings of the drawn cylinder, independent of the grip targets.
function handle(mesh: Mesh) {
  const pos = mesh.geometry.getAttribute("position");
  const vertex = (i: number) => new Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).divideScalar(metre);
  const centre = (i: number) => vertex(i).lerp(vertex(i + 11), .5);
  for (let i = 0; i + 45 < pos.count; i++) {
    const radius = centre(i).distanceTo(vertex(i));
    if (radius < .008 || radius > .022 || vertex(i).distanceTo(vertex(i + 22)) > .0001) continue;
    const axis = new Line3(centre(i), centre(i + 23));
    if (axis.distance() > .11) return { radius, axis };
  }
  throw Error("missing handle");
}

function sample(name: "knife" | "spoon" | "pan", t: number, tools: Tools) {
  const hands = cooking(t), item = atCounter(actor, hob, hands);
  const list: Mesh[] = [];
  tools.show(list, hob, hands.tools);
  const mesh = list[hands.tools.findIndex(tool => tool.name === name)]!;
  const { axis, radius } = handle(mesh);
  const data = new Int16Array(67 * 8), unit = scale * poseResident(data, item.character!, true) / metre;
  const side = name === "pan" ? 1 : -1;
  const point = (bone: number, x: number, y: number, z: number) => {
    const o = 8 * (bone + (side < 0 ? 24 : 0));
    const q = new Quaternion().fromArray(data, o).normalize();
    const p = new Vector3(x * side, y, z).applyQuaternion(q).addScaledVector(new Vector3().fromArray(data, o + 4), 4 / 32767);
    return new Vector3(p.z, p.y, -p.x).multiplyScalar(unit).add(new Vector3().fromArray(item.at).divideScalar(metre));
  };
  const distal = (bone: number, x: number, y: number, z: number) => point(bone, .483 + x / 1000, 1.065 + y / 1000, .177 + z / 1000);
  const radial = (p: Vector3) => p.clone().sub(axis.closestPointToPoint(p, true, new Vector3()));
  const gap = (p: Vector3, r: number) => (radial(p).length() - radius) * 1000 - r;
  const pads = [distal(14, 89, -104, 110), distal(18, 99, -127, 100), distal(22, 101, -128, 75), distal(26, 90, -128, 43)];
  const thumb = distal(29, 21, -66, 88), middle = distal(17, 94, -91, 73);
  const s = point(7, .187, 1.38, -.008), e = point(8, .351, 1.191, -.01), w = distal(10, 0, 0, 0);
  const palm = distal(10, 74, -61, 35), degrees = 180 / Math.PI;
  return { pads: pads.map(p => gap(p, 8)), thumb: gap(thumb, 10), palm: gap(palm, 14),
    opposition: radial(thumb).angleTo(radial(middle)) * degrees,
    wrist: w.clone().sub(e).angleTo(palm.clone().sub(w)) * degrees,
    elbow: s.clone().sub(e).angleTo(w.clone().sub(e)) * degrees,
    sleeve: gap(w.clone().lerp(e, .18), 50), cuff: gap(w, 38), chest: gap(s.clone().lerp(e, .18), 90) };
}

for (const name of ["knife", "spoon", "pan"] as const) test(name + " stays inside a closed hand with the sleeve clear", () => {
  const material = new RawShaderMaterial(), tools = new Tools(material);
  try {
    for (let tick = name === "knife" ? 0 : 80; tick <= (name === "knife" ? 60 : 260); tick++) {
      const t = tick / 10, m = sample(name, t, tools), label = name + " " + t + " " + JSON.stringify(m);
      assert.ok(m.pads.every(d => d > -4 && d < 6) && Math.abs(m.thumb) < 6, label);
      assert.ok(m.palm > -4 && m.palm < 10 && m.opposition > 110, label);
      assert.ok(m.sleeve > 0 && m.cuff > 0 && m.chest > 0, label);
      assert.ok(m.wrist < 50 && m.elbow >= 80 && m.elbow <= 130, label);
    }
  } finally { tools.dispose(); material.dispose(); }
});
