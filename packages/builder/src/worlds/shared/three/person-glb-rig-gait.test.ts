import { describe, expect, it } from "vitest";
import { Quaternion, SkinnedMesh, type Object3D } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { customLook } from "@noopolis/model";
import { restLegLength, rigTargets } from "../layout/index.ts";
import { drawnPositions, standingSkin, untexturedCharacter } from "./custom-layer-fit-test-support.ts";
import { applyCustomLook } from "./person-custom.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";
import { peopleMotion } from "./people-motion.ts";

// Four clothed adult rigs walked through a whole gait cycle (phase in degrees, step = sin, passing = cos) and the
// start from standing. A thigh may turn only as far as its leg moves between samples: no half turns, no jumps where
// two solutions cross, the same pose whatever was posed before (a playback seek), and phase 360 the same as 0.
const rigs = [["custom-man.glb", "stage-man", 48.516], ["custom-woman.glb", "stage-woman", 51.133],
  ["almagro-mara.glb", "mara", 52.065], ["almagro-julian.glb", "julian", 50.38]] as const;
const deg = 180 / Math.PI;

async function walker(file: string, id: string) {
  const base = await untexturedCharacter(file), skin = await standingSkin(id), body: Object3D = clone(base.scene);
  if (base.info.customization) applyCustomLook(body, base.info.customization, customLook({ id, age: 36, character: file.replace(".glb", "").replace("-", "/"), appearance: { wear: { layers: ["jacket"] } } })!);
  const rig = personRig(body), bind = new Map(["root", "thigh.L", "thigh.R"].map((n) => [n, rig.bones.get(n)!.getWorldQuaternion(new Quaternion()).invert()]));
  // A bone's turn from where it was bound: what its skinning applies.
  const bent = (n: string) => rig.bones.get(n)!.getWorldQuaternion(new Quaternion()).multiply(bind.get(n)!);
  const scale = rig.legLength / restLegLength(skin.rest), shoes = body.getObjectByName("shoes") as SkinnedMesh;
  const pose = (step: number, passing: number) => {
    const targets = rigTargets(skin.rest, peopleMotion(skin, step, passing, [], {})), places = poseRig(rig, targets, scale);
    body.updateMatrixWorld(true);
    const thighs = (["L", "R"] as const).map((s) => bent("thigh." + s)), pelvis = bent("root"), drawn = drawnPositions(shoes);
    // Each shoe's lowest point (its left at +X) against the lowest of the look's sole, and how far its ankle strays
    // across the floor from the look's: the look's own foot plants and slides only as the look's does.
    const lowest = [Infinity, Infinity];
    for (let i = 0; i < drawn.length; i += 3) { const f = drawn[i]! > 0 ? 0 : 1; lowest[f] = Math.min(lowest[f]!, drawn[i + 1]!); }
    const sole = targets.legs.map((leg, f) => (lowest[f]! - Math.min(...leg.sole!.map((p) => p[1] * scale))) * 1e3);
    const stray = targets.legs.map((leg, f) => {
      const ankle = places.get("foot." + "LR"[f])!;
      return Math.hypot(ankle.x + leg.end[2] * scale, ankle.z - leg.end[0] * scale) * 1e3;
    });
    return { thighs, roll: Math.max(...thighs.map((q) => pelvis.angleTo(q) * deg)), shoes: drawn, sole, stray };
  };
  return { atPhase: (d: number) => pose(Math.sin(d / deg), Math.cos(d / deg)), pose };
}
type Sample = ReturnType<Awaited<ReturnType<typeof walker>>["pose"]>;
const turn = (a: Sample, b: Sample) => Math.max(...a.thighs.map((q, i) => q.angleTo(b.thighs[i]!) * deg));
const travel = (a: Sample, b: Sample) => { let m = 0; for (let i = 0; i < a.shoes.length; i += 3) m = Math.max(m, Math.hypot(a.shoes[i]! - b.shoes[i]!, a.shoes[i + 1]! - b.shoes[i + 1]!, a.shoes[i + 2]! - b.shoes[i + 2]!)); return m * 1e3; };

describe("thighs across the gait", () => {
  for (const [file, id, gap] of rigs) it(`turns ${file}'s thighs smoothly through the gait, the start and seeks`, async () => {
    const w = await walker(file, id), worst = { turn: 0, travel: 0, roll: 0, at: "" };
    const track = (label: string, samples: Sample[]) => samples.forEach((s, i) => {
      worst.roll = Math.max(worst.roll, s.roll);
      if (!i) return;
      const t = turn(samples[i - 1]!, s), m = travel(samples[i - 1]!, s);
      if (t > worst.turn) Object.assign(worst, { turn: t, at: `${label} ${i}` });
      worst.travel = Math.max(worst.travel, m);
    });
    track("gait", Array.from({ length: 721 }, (_, i) => w.atPhase(i / 2)));
    track("start", Array.from({ length: 101 }, (_, i) => w.pose(0, i / 100)));
    expect(worst.turn, `a thigh jumped ${worst.turn.toFixed(1)} degrees in half a degree of gait at ${worst.at}`).toBeLessThan(4);
    expect(worst.travel, "a shoe vertex jumped in half a degree of gait").toBeLessThan(30);
    // Where the two-way choice switched: a gap far finer than any frame.
    const a = w.atPhase(gap - 5e-6), b = w.atPhase(gap + 5e-6);
    expect(turn(a, b), "thigh across a hundred-thousandth of a degree").toBeLessThan(.01);
    expect(travel(a, b), "shoe across a hundred-thousandth of a degree").toBeLessThan(.1);
    const z = w.atPhase(0), full = w.atPhase(360);
    expect(turn(z, full) + travel(z, full)).toBeLessThan(1e-3);
    // A seek lands where a fresh pose does, whatever came before it.
    for (const [from, to] of [[300, 40], [10, 200], [gap + 1, gap - 1], [180, 0]] as const) {
      const fresh = (w.atPhase(from), w.atPhase(to)), again = (w.atPhase(to + 77), w.atPhase(to));
      expect(fresh.thighs.flatMap((q, i) => q.toArray().map((x, k) => x - again.thighs[i]!.toArray()[k]!)).map(Math.abs).every((x) => x < 1e-12)).toBe(true);
      expect(travel(fresh, again)).toBe(0);
    }
    expect(worst.roll, `a thigh turned ${worst.roll.toFixed(0)} degrees from the hips`).toBeLessThan(90);
  }, 120000);

  for (const [file, id] of rigs) it(`stands ${file}'s shoes on the look's soles, still and through the gait`, async () => {
    const w = await walker(file, id), worst = { sole: 0, stray: 0, at: "" };
    const samples: [string, Sample][] = [["standing", w.pose(0, 0)], ...Array.from({ length: 721 }, (_, i): [string, Sample] => [`gait ${i / 2}`, w.atPhase(i / 2)]),
      ...Array.from({ length: 101 }, (_, i): [string, Sample] => [`start ${i}`, w.pose(0, i / 100)])];
    for (const [label, s] of samples) {
      const sole = Math.max(...s.sole.map(Math.abs));
      if (sole > worst.sole) Object.assign(worst, { sole, at: label });
      worst.stray = Math.max(worst.stray, ...s.stray);
    }
    expect(worst.sole, `a shoe stood ${worst.sole.toFixed(1)} mm off the look's sole at ${worst.at}`).toBeLessThan(5);
    expect(worst.stray, "an ankle strayed across the floor from the look's").toBeLessThan(1);
  }, 120000);
});
