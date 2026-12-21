import { writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Quaternion, SkinnedMesh, Vector3, type Object3D } from "three";
import { customLook } from "@noopolis/model";
import { act, poseFloats, restLegLength, rigTargets, seatSurfaces, skinMatrices, type RestPlace, type SeatSurfaces } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { drawnPositions, standingSkin, untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import type { BodyInstance } from "./scene-frame.ts";

// Through the live layer, at the office desk furnished in metres (person-glb-seat.test.ts): sitting down from beside
// the chair over 1.8 s and standing up over 1.6 s, drawn at 60 frames a second. The limbs keep their lengths, the joints
// move smoothly, a planted shoe never slides or sinks into the floor, the hands pass over the desk's edge, and a pose
// depends only on how far the motion has gone, so a seek or an interruption lands where playing does.
const wearers = [["custom/man", "stage-man", 1], ["custom/woman", "stage-woman", -1], ["almagro/mara", "mara", undefined]] as const;
const size = 1.2, metre = 1.22 / 1.72, lighting = { gain: [1, 1, 1] as const, glow: 0 }, tolerance = .003, fps = 60;
const place: RestPlace = { kind: "desk", top: (.77 - .5) * metre / size, floor: .5 * metre / size };
const joints = ["root", "spine01", "head", ...["L", "R"].flatMap((s) => ["thigh", "shin", "foot", "upperarm", "lowerarm", "wrist"].map((n) => n + "." + s))];
const named = (holder: Object3D, name: string): Object3D => (holder.getObjectByName(name) ?? holder.getObjectByName(name.replace(".", "")))!;

interface Frame { u: number; at: Map<string, Vector3>; turn: Map<string, Quaternion>; shoe: [number, number]; thigh: number; hand: number; lap: number; ms: number }

describe("sitting down and standing up at a desk in metres", () => {
  for (const [character, look, leg] of wearers) it(`moves ${character} smoothly on its own legs`, async () => {
    const standing = await standingSkin(look), model = lookModel("person", look, "seated", false), seated = model?.close[0]?.skin ?? model?.near[0]?.skin;
    expect(seated).toBeTruthy();
    const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
    const layer = new PersonLayer({ load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() });
    await vi.waitFor(() => { if (!layer.ready(character)) throw new Error("loading"); });
    const pose = skinMatrices(seated!.rest, act({ id: look, t: 35, rest: seated!.rest, measures: seated!.measures, place }).solved, new Float32Array(poseFloats));
    const base = seatSurfaces(seated!.rest, place), pelvis = rigTargets(seated!.rest, pose, base).pelvis;
    // Beside the chair on the aisle side, a little ahead of its seat's middle: where the walk to it ends.
    const stand = [pelvis[0] + .08, 0, pelvis[2] + .27] as const;
    const seat = base.seat * size, floor = base.floor! * size, top = base.top! * size;
    const custom = character.startsWith("custom/") ? customLook({ id: "a", age: 36, character, appearance: { wear: { layers: ["jacket"] }, ...(leg !== undefined && { body: { legs: leg } }) } })! : undefined;
    let edge = Infinity, cushion: Vector3 | undefined;
    const draw = (u: number | undefined, skin: typeof standing = seated!, posed: Float32Array | undefined = pose): Frame => {
      const surfaces: SeatSurfaces | undefined = skin === seated ? { ...base, ...(u !== undefined && { settled: u, stand: [stand[0], stand[1], stand[2]] }) } : undefined;
      const person: BodyInstance = {
        shape: new Float32Array(0), at: [0, 0, 0], scale: size, turn: [0, 1], step: 0, ink: [1, 1, 1], deformation: null,
        character: { character, id: "a", rest: skin.rest, measures: skin.measures, pose: posed, ...(surfaces && { surfaces }), legs: restLegLength(standing.rest), time: 35, blink: false, talk: 0,
          ...(custom && { custom }) },
      };
      const start = performance.now();
      layer.begin();
      layer.others([person]);
      const drawn: Object3D[] = [];
      layer.emit(drawn, lighting);
      const ms = performance.now() - start, holder = drawn.find((o) => o.type === "Group")!;
      holder.updateMatrixWorld(true);
      const at = new Map(joints.map((name) => [name, named(holder, name).getWorldPosition(new Vector3())]));
      const turn = new Map(joints.map((name) => [name, named(holder, name).getWorldQuaternion(new Quaternion())]));
      const ahead = (p: Vector3): number => holder.worldToLocal(p.clone()).z;
      const knee = Math.min(ahead(at.get("shin.L")!), ahead(at.get("shin.R")!));
      const shoe: [number, number] = [Infinity, Infinity];
      let thigh = Infinity, hand = Infinity, lap = -Infinity;
      holder.traverse((node) => {
        if (!(node instanceof SkinnedMesh) || !node.visible) return;
        const p = drawnPositions(node), index = node.geometry.getAttribute("skinIndex"), weight = node.geometry.getAttribute("skinWeight"), v = new Vector3();
        for (let i = 0; i < p.length / 3; i++) {
          v.set(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
          let most = 0;
          for (let c = 1; c < 4; c++) if (weight.getComponent(i, c) > weight.getComponent(i, most)) most = c;
          const bone = node.skeleton.bones[index.getComponent(i, most)]!.name;
          if (node.name === "shoes") shoe[bone.endsWith("R") ? 1 : 0] = Math.min(shoe[bone.endsWith("R") ? 1 : 0], v.y);
          const z = ahead(v), local = holder.worldToLocal(v.clone());
          // Over the seat's top: across its width and along its depth, from behind the seated hips to before their knees.
          if (cushion && Math.abs(local.x - cushion.x) < .22 * metre && local.z > cushion.z - .15 * metre && local.z < cushion.z + .25 * metre && v.y > seat - .08 * metre)
            thigh = Math.min(thigh, v.y);
          // The desk's edge stands a little before the seated knees, which go under it.
          if (/^(wrist|finger)/.test(bone) && z > edge) hand = Math.min(hand, v.y);
          // The thighs past the desk's edge, under its top.
          if (/^thigh/.test(bone) && z > edge) lap = Math.max(lap, v.y);
        }
      });
      if (u === 1 && skin === seated && !cushion) [edge, cushion] = [knee - .1 * metre, holder.worldToLocal(at.get("root")!.clone())];
      return { u: u ?? 1, at, turn, shoe, thigh, hand, lap, ms };
    };
    draw(1);
    // Down, then up, then an interrupted sit: halfway down, back up to a fifth, then down again.
    const sweep = (from: number, to: number, seconds: number): number[] =>
      Array.from({ length: Math.round(seconds * fps) + 1 }, (_, i) => from + (to - from) * i / Math.round(seconds * fps));
    const runs = { down: sweep(0, 1, 1.8), up: sweep(1, 0, 1.6), interrupted: [...sweep(0, .5, .9), ...sweep(.5, .2, .48).slice(1), ...sweep(.2, 1, 1.44).slice(1)] };
    const legs = ["L", "R"].flatMap((s) => [["thigh", "shin"], ["shin", "foot"], ["upperarm", "lowerarm"], ["lowerarm", "wrist"]].map(([a, b]) => [a + "." + s, b + "." + s] as const));
    const lengths = (f: Frame): number[] => legs.map(([a, b]) => f.at.get(a)!.distanceTo(f.at.get(b)!));
    const rest = lengths(draw(1)), wrong: string[] = [], report: Record<string, unknown> = {};
    const mm = (v: number): number => Math.round(v / metre * 1e4) / 10;
    for (const [run, us] of Object.entries(runs)) {
      const frames = us.map((u) => draw(u));
      let step = 0, stepAt = "", spin = 0, spinAt = "", slide = 0, sink = Infinity, thighLow = Infinity, thighAt = 0, sinkAt = 0, handAt = 0, slideAt = "", handLow = Infinity;
      const perJoint = new Map<string, [number, number]>();
      for (const [k, f] of frames.entries()) {
        lengths(f).forEach((l, i) => { if (Math.abs(l - rest[i]!) > 1e-4) wrong.push(`${run} u ${f.u.toFixed(3)} ${legs[i]!.join("-")} ${mm(l - rest[i]!)} mm`); });
        if (Math.min(...f.shoe) - floor < sink) [sink, sinkAt] = [Math.min(...f.shoe) - floor, f.u];
        if (f.thigh - seat < thighLow) [thighLow, thighAt] = [f.thigh - seat, f.u];
        if (f.hand - top < handLow) [handLow, handAt] = [f.hand - top, f.u];
        const last = frames[k - 1];
        if (!last) continue;
        for (const name of joints) {
          const moved = f.at.get(name)!.distanceTo(last.at.get(name)!), turned = 2 * Math.acos(Math.min(1, Math.abs(f.turn.get(name)!.dot(last.turn.get(name)!)))) * 180 / Math.PI;
          const most = perJoint.get(name) ?? [0, 0];
          perJoint.set(name, [Math.max(most[0], moved), Math.max(most[1], turned)]);
          if (moved > step) [step, stepAt] = [moved, `${name} u ${f.u.toFixed(3)}`];
          if (turned > spin) [spin, spinAt] = [turned, `${name} u ${f.u.toFixed(3)}`];
        }
        // A shoe on the floor in both frames does not move along it.
        for (const [i, side] of ["L", "R"].entries()) if (f.shoe[i]! - floor < .004 && last.shoe[i]! - floor < .004) {
          const a = f.at.get("foot." + side)!, b = last.at.get("foot." + side)!;
          if (Math.hypot(a.x - b.x, a.z - b.z) > slide) [slide, slideAt] = [Math.hypot(a.x - b.x, a.z - b.z), `${side} u ${f.u.toFixed(3)}`];
        }
      }
      report[run] = { frames: frames.length, stepMm: mm(step), stepAt, spinDeg: Math.round(spin * 100) / 100, spinAt, slideMm: mm(slide), slideAt, shoeMm: mm(sink), sinkAt,
        thighMm: mm(thighLow), thighAt, handOverEdgeMm: mm(handLow), handAt, knees: ["shin.L", "shin.R"].map((n) => [mm(perJoint.get(n)![0]), Math.round(perJoint.get(n)![1] * 100) / 100]), msMean: frames.reduce((s, f) => s + f.ms, 0) / frames.length };
      if (sink < -tolerance) wrong.push(`${run} shoes ${mm(sink)} mm in the floor`);
      if (slide > .002 * metre) wrong.push(`${run} a planted shoe slides ${mm(slide)} mm`);
      // Smooth: no joint moves faster than a stepping foot does in a walk, nor turns faster.
      if (step > .075 * metre || spin > 16) wrong.push(`${run} ${stepAt} moves ${mm(step)} mm, ${spinAt} turns ${spin.toFixed(1)} degrees in a frame`);
      if (handLow < -tolerance) wrong.push(`${run} hands ${mm(handLow)} mm under the top past the desk's edge`);
      // Under the desk the thighs stay below its top, which the kit makes 45 mm thick.
      const lap = Math.max(...frames.map((f) => f.u > .9 ? f.lap : -Infinity));
      report[run] = { ...report[run] as object, lapUnderTopMm: mm(top - lap) };
      if (lap > top - .045 * metre) wrong.push(`${run} thighs ${mm(lap - top + .045 * metre)} mm into the desk top`);
    }
    // One pose for each point of the motion, however it got there.
    const once = draw(.5), again = (draw(.9), draw(.5));
    for (const name of joints) if (once.at.get(name)!.distanceTo(again.at.get(name)!) > 1e-9) wrong.push(`${name} differs at u .5 after another path`);
    // The ends: seated as without the motion, standing upright on the floor.
    const still = draw(undefined), sat = draw(1);
    for (const name of joints) if (still.at.get(name)!.distanceTo(sat.at.get(name)!) > 1e-9) wrong.push(`${name} at u 1 is not the seated pose`);
    const time = (u: number | undefined, skin: typeof standing = seated!, posed: Float32Array | undefined = pose): number => {
      for (let i = 0; i < 20; i++) draw(u, skin, posed);
      const start = performance.now();
      for (let i = 0; i < 200; i++) draw(u, skin, posed);
      return (performance.now() - start) / 200;
    };
    // What switching posture at once, as before, moves in one frame.
    const from = draw(0), to = draw(1);
    report.instant = { stepMm: mm(Math.max(...joints.map((n) => from.at.get(n)!.distanceTo(to.at.get(n)!)))),
      spinDeg: Math.round(Math.max(...joints.map((n) => 2 * Math.acos(Math.min(1, Math.abs(from.turn.get(n)!.dot(to.turn.get(n)!)))) * 180 / Math.PI))) };
    report.cost = { standingMs: time(undefined, standing, undefined), seatedMs: time(undefined), sittingMs: time(.5) };
    layer.dispose();
    if (process.env.NOOPOLIS_SIT_REPORT) writeFileSync(`${process.env.NOOPOLIS_SIT_REPORT}-${look}.json`, JSON.stringify({ report, wrong }, null, 1));
    expect(wrong).toEqual([]);
  }, 300000);
});
