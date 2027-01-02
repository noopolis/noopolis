import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { Line3, Mesh, Quaternion, RawShaderMaterial, Vector3 } from "three";
import { restLegLength, restSkeleton, type PlacedFixture } from "../layout/index.ts";
import { atCounter, carrotHeight, carrotRadius, cooking, rotation } from "./flat-hands.ts";
import { cuffWrist } from "./flat-hand.ts";
import { gripMesh } from "./flat-grip-test-support.ts";
import { poseResident } from "./flat-rig.ts";
import { skinned, Surface } from "./flat-sit-test-support.ts";
import { Tools } from "./flat-utensils.ts";
import type { TrafficItem } from "./scene-input.ts";

const metre = .4167;
const hob: PlacedFixture = { name: "cooker-60", at: [0, 0, 0], scale: [.5874, metre, .5874], heading: Math.PI };
const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const rest = restSkeleton("standing", measures);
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

describe.each([true, false])("kitchen grips, tall=%s", tall => {
  const scale = tall ? .8352 : .8648;
  const actor = { at: [0, 0, 0], turn: [1, 0], scale, character: {
    character: tall ? "almagro/julian" : "almagro/mara", measures, rest, legs: restLegLength(rest), metre: metre / scale, time: 0, grip: "cook",
  } } as unknown as TrafficItem;

  function sample(name: "knife" | "spoon" | "pan", t: number, tools: Tools, fittedHands = false) {
    const hands = cooking(t, tall), item = atCounter(actor, hob, hands);
    const list: Mesh[] = [];
    tools.show(list, hob, hands.tools);
    const mesh = list[hands.tools.findIndex(tool => tool.name === name)]!;
    const { axis, radius } = handle(mesh);
    const data = new Int16Array(67 * 8), unit = scale * poseResident(data, { ...item.character!, fittedHands }, tall) / metre;
    const side = name === "pan" ? 1 : -1;
    const place = (bone: number, p: Vector3) => {
      const o = 8 * bone;
      p.applyQuaternion(new Quaternion().fromArray(data, o).normalize()).addScaledVector(new Vector3().fromArray(data, o + 4), 4 / 32767);
      return p.set(p.z, p.y, -p.x).multiplyScalar(unit).add(new Vector3().fromArray(item.at).divideScalar(metre));
    };
    const point = (bone: number, x: number, y: number, z: number) => {
      return place(bone + (side < 0 ? 24 : 0), new Vector3(x * side, y, z));
    };
    const origin = tall ? [.483, 1.065, .177] as const : [.438, 1.013, .139] as const;
    const distal = (bone: number, x: number, y: number, z: number) => point(bone, origin[0] + x / 1000, origin[1] + y / 1000, origin[2] + z / 1000);
    const radial = (p: Vector3) => p.clone().sub(axis.closestPointToPoint(p, true, new Vector3()));
    const gap = (p: Vector3, r: number) => (radial(p).length() - radius) * 1000 - r;
    const pads = tall ? [distal(14, 89, -104, 110), distal(18, 99, -127, 100), distal(22, 101, -128, 75), distal(26, 90, -128, 43)]
      : [distal(14, 53, -110, 111), distal(18, 60, -132, 97), distal(22, 62, -130, 73), distal(26, 51, -123, 42)];
    const thumb = tall ? distal(29, 21, -66, 88) : distal(29, -11, -62, 97);
    const middle = tall ? distal(17, 94, -91, 73) : distal(17, 59, -89, 73);
    const s = tall ? point(7, .187, 1.38, -.008) : point(7, .159, 1.317, -.005);
    const e = tall ? point(8, .351, 1.191, -.01) : point(8, .324, 1.138, -.001);
    const w = distal(10, 0, 0, 0), forearm = tall ? distal(10, 132, -126, 187) : distal(10, 114, -125, 140);
    // A fitted wrist has its own bind point. Compare the forearm axis on both sides of that joint.
    const lower = cuffWrist(tall, side).sub(tall ? new Vector3(.351 * side, 1.191, -.01) : new Vector3(.324 * side, 1.138, -.001));
    const turn = (bone: number) => new Quaternion().fromArray(data, (bone + (side < 0 ? 24 : 0)) * 8).normalize();
    const palm = tall ? distal(10, 74, -61, 35) : distal(10, 46, -71, 43), degrees = 180 / Math.PI;
    return { data, place, axis, radius, pads: pads.map(p => gap(p, 8)), thumb: gap(thumb, 10), palm: gap(palm, tall ? 14 : 10),
      opposition: radial(thumb).angleTo(radial(middle)) * degrees,
      bend: fittedHands ? lower.clone().applyQuaternion(turn(8)).angleTo(lower.applyQuaternion(turn(10))) * degrees
        : w.clone().sub(e).angleTo(forearm.sub(w)) * degrees,
      elbowRise: e.y - s.y,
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
        if (name === "knife") assert.ok(m.bend < 32, label);
        if (name === "pan") assert.ok(m.elbowRise < -.035, label);
        assert.ok(m.wrist < 50 && m.elbow >= 80 && m.elbow <= 130, label);
      }
    } finally { tools.dispose(); material.dispose(); }
  });

  test.each([false, true])("the fingers wrap around each handle, clear of the jumper, phone=%s", async phone => {
    const skin = await gripMesh(tall, phone), material = new RawShaderMaterial(), tools = new Tools(material);
    try {
      for (const [name, t] of [["knife", 0], ["knife", .5],
        ["spoon", 8], ["spoon", 12], ["spoon", 19], ["spoon", 21], ["spoon", 26],
        ["pan", 8], ["pan", 12], ["pan", 17.8], ["pan", 19], ["pan", 21], ["pan", 25], ["pan", 26]] as const) {
        const { axis, radius, place, data, bend } = sample(name, t, tools, true), body = skin(data);
        const { places, bones } = skinned(body, { point: place });
        const torso = new Surface(places, body.index, i => bones[i]! < 6);
        const p = new Vector3(), on = new Vector3(), base = name === "pan" ? 0 : 24;
        const gap = Array<number>(6).fill(Infinity), nearest = gap.map(() => new Vector3());
        const top = axis.start.y > axis.end.y ? axis.start : axis.end;
        const up = axis.delta(new Vector3()).normalize();
        if (up.y < 0) up.negate();
        let clearance = Infinity, depth = Infinity, exposed = Infinity, lowest = Infinity;
        for (let i = 0; i < bones.length; i++) {
          const joint = bones[i]! - base;
          if (joint < 8 || joint > 29) continue;
          p.fromArray(places, i * 3);
          clearance = Math.min(clearance, torso.gap(p.x, p.y, p.z));
          if (joint < 10) continue;
          lowest = Math.min(lowest, p.y);
          if (joint === 29) exposed = Math.min(exposed, on.subVectors(top, p).dot(up));
          axis.closestPointToPoint(p, true, on);
          const d = p.distanceTo(on) - radius;
          depth = Math.min(depth, d);
          const part = [11, 14, 18, 22, 26, 29].indexOf(joint);
          if (part >= 0 && d < gap[part]!) {
            gap[part] = d;
            nearest[part]!.subVectors(p, on);
          }
        }
        const angles = nearest.slice(1, 5).map(v => v.angleTo(nearest[0]!) * 180 / Math.PI);
        const message = name + " " + t + " " + JSON.stringify({ gap, depth, clearance, angles, bend });
        if (name === "pan") assert.ok(bend < 25 && gap.every(d => d < .002) && angles.every(a => a > 90), message);
        if (name === "spoon") {
          assert.ok(exposed > .009 && gap[5]! < .001, message);
          if (t === 12) assert.ok(lowest > .9 + .083 * hob.scale[0]! / metre + .15, message);
        }
        assert.ok(clearance > 0 && depth > -.002, message);
        assert.ok(gap[0]! < .005 && gap.slice(1).every(d => d < .003) && angles.filter(a => a > 90).length >= 3, message);
      }
    } finally { tools.dispose(); material.dispose(); }
  }, 15000);

  test("the blade meets the carrot end and the board at the bottom of the stroke", () => {
    const { tools } = cooking(.5, tall);
    const board = tools.find(p => p.name === "board")!.at, blade = tools.find(p => p.name === "knife")!.at;
    const end = board[0] - .037 + .111 / 2;
    assert.ok(Math.abs(blade[0] - .00165 - end) < .0003);
    assert.ok(Math.abs(blade[1] - .0345 - board[1] - .0165) < .0001);
    assert.ok(Math.abs(blade[2] - .115 - board[2]) < .0665);
  });

  test("the spoon moves through the food above the pan base", () => {
    for (let tick = 0; tick < 48; tick++) {
      const { tools } = cooking(11 + tick / 24, tall);
      const pan = tools.find(p => p.name === "pan")!, spoon = tools.find(p => p.name === "spoon")!;
      const bowl = new Vector3(0, -.135, 0).applyQuaternion(rotation(spoon))
        .add(new Vector3(...spoon.at)).sub(new Vector3(...pan.at));
      assert.ok(Math.hypot(bowl.x, bowl.z) + .028 < .12);
      assert.ok(bowl.y - .028 > .052 && bowl.y - .028 < .079);
    }
  });

  test("the base sits flat on the working ring until the cook lifts the pan", () => {
    const material = new RawShaderMaterial(), tools = new Tools(material);
    try {
      for (const t of [0, 7, 8, 12, 16, 17, 26, 27]) {
        const pan = cooking(t, tall).tools.find(p => p.name === "pan")!;
        const list: Mesh[] = [];
        tools.show(list, hob, [pan]);
        const mesh = list[0]!, pos = mesh.geometry.getAttribute("position");
        // The first cylinder's lower ring lands on the lit element, 4 mm above the worktop in kit units.
        const centre = new Vector3();
        for (let i = 23; i < 45; i++) {
          const p = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          centre.addScaledVector(p, 1 / 22);
          assert.ok(Math.abs(p.y - .9 * metre - .004 * hob.scale[0]!) < .001 * metre);
        }
        assert.ok(Math.hypot(centre.x + .13 * hob.scale[0]!, centre.z + .14 * hob.scale[0]!) < .001 * metre);
      }
    } finally { tools.dispose(); material.dispose(); }
  });

  test.each([false, true])("both hands keep contact throughout the cut, phone=%s", async phone => {
    const skin = await gripMesh(tall, phone), material = new RawShaderMaterial(), tools = new Tools(material);
    try {
      for (let frame = 0; frame <= 144; frame++) {
        const t = frame / 24;
        const { place, data, axis, radius, bend } = sample("knife", t, tools, true), body = skin(data), hands = cooking(t, tall);
        const list: Mesh[] = [];
        tools.show(list, hob, hands.tools);
        const board = list[hands.tools.findIndex(tool => tool.name === "board")]!;
        const { places, bones } = skinned(body, { point: place });
        const local = board.matrixWorld.clone().invert(), p = new Vector3(), unit = hob.scale[0]! / metre;
        const gap = Array<number>(5).fill(Infinity), handleGap = Array<number>(6).fill(Infinity);
        const on = new Vector3();
        assert.ok(bend < 25, JSON.stringify({ t, bend }));
        let depth = Infinity;
        const blade = hands.tools.find(tool => tool.name === "knife")!.at[0] - hands.tools.find(tool => tool.name === "board")!.at[0];
        for (let i = 0; i < bones.length; i++) {
          const joint = bones[i]!;
          if (joint >= 34 && joint <= 53) {
            p.fromArray(places, i * 3);
            const d = p.distanceTo(axis.closestPointToPoint(p, true, on)) - radius;
            if (d < 0) assert.fail(JSON.stringify({ t, joint, d }));
            const part = [35, 38, 42, 46, 50, 53].indexOf(joint);
            if (part >= 0) handleGap[part] = Math.min(handleGap[part]!, d);
            continue;
          }
          if (joint < 10 || joint > 29) continue;
          p.fromArray(places, i * 3).multiplyScalar(metre).applyMatrix4(local);
          // The uncut end lies across the board. Its cylinder has a flat end at each side.
          const d = Math.max(Math.hypot(p.y - carrotHeight, p.z) - carrotRadius, Math.abs(p.x + .037) - .0555);
          depth = Math.min(depth, d * unit);
          const part = [14, 18, 22, 26, 29].indexOf(joint);
          if (part >= 0) gap[part] = Math.min(gap[part]!, d * unit);
          assert.ok(p.x < blade - .02 && p.y > .016);
        }
        assert.ok(handleGap.every(d => d < .002), JSON.stringify({ t, handleGap }));
        assert.ok(depth >= 0 && gap.every(d => d < .002), JSON.stringify({ t, gap, depth }));
      }
    } finally { tools.dispose(); material.dispose(); }
  }, 30000);
});
