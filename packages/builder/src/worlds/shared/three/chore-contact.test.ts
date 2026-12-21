import { beforeAll, describe, expect, it, vi } from "vitest";
import { SkinnedMesh, Vector3, type Object3D } from "three";
import { liveNoise } from "../../core/index.ts";
import {
  bone, citySolids, fixtureContact, fixtureFootprint, FLOOR, furnishPlanRoom, MODEL_PER_METRE, restLegLength, skinPoint,
  type HomePlace, type InteriorPlace, type PlanRoom,
} from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { lookModel } from "./body-look-models.ts";
import { restPlaceOf, restingPose } from "./body-rest-acting.ts";
import { drawnPositions, untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { STOVE_POT_FOOD, STOVE_POT_HANDLE, STOVE_SPOON_TIP } from "./look-person-props.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import type { BodyInstance } from "./scene-frame.ts";

const M = MODEL_PER_METRE, lighting = { gain: [1, 1, 1] as const, glow: 0 };
const distM = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) / M;
const named = (holder: Object3D, name: string): Object3D => (holder.getObjectByName(name) ?? holder.getObjectByName(name.replace(".", "")))!;

function toRoom(at: readonly number[], heading: number, size: number, local: readonly number[]): [number, number, number] {
  const c = Math.cos(heading), s = Math.sin(heading);
  return [at[0]! + (local[0]! * c - local[2]! * s) * size, at[1]! + local[1]! * size, at[2]! + (local[0]! * s + local[2]! * c) * size];
}

// Actual palm center in world coordinates: centroid of proximal finger knuckles under the wrist.
function palmWorld(holder: Object3D, side: "L" | "R"): [number, number, number] {
  const wrist = named(holder, "wrist." + side), sum = new Vector3(), tmp = new Vector3();
  let count = 0;
  for (const meta of wrist.children) {
    if (!/^finger\d+$/.test(meta.name)) continue;
    const prox = meta.children.find((c) => /^finger\d+$/.test(c.name)) ?? meta;
    sum.add(prox.getWorldPosition(tmp));
    count++;
  }
  return count ? sum.divideScalar(count).toArray() : wrist.getWorldPosition(tmp).toArray();
}

function fingerMaxAngle(holder: Object3D): number {
  let maxDeg = 0;
  holder.traverse((node) => {
    if (Boolean("isBone" in node && node.isBone) && /^finger\d+$/.test(node.name)) {
      maxDeg = Math.max(maxDeg, 2 * Math.acos(Math.min(1, Math.abs(node.quaternion.w))) * 180 / Math.PI);
    }
  });
  return maxDeg;
}

function soleMinY(holder: Object3D): number {
  let low = Infinity;
  holder.traverse((node) => {
    if (!(node instanceof SkinnedMesh) || !node.visible || node.name !== "shoes") return;
    const p = drawnPositions(node);
    for (let i = 0; i < p.length / 3; i++) low = Math.min(low, p[i * 3 + 1]!);
  });
  return low;
}

interface SampleFrame {
  t: number;
  holder: Object3D;
  palmL: [number, number, number];
  palmR: [number, number, number];
  soleMm: number;
  fingerDeg: number;
  pose: Float32Array;
  size: number;
  handRRest: readonly number[];
}

async function sampleChore(spot: HomePlace, lookId: string, character: string, times: readonly number[]): Promise<SampleFrame[]> {
  const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
  const layer = new PersonLayer({ load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() });
  await vi.waitFor(() => { if (!layer.ready(character)) throw new Error("loading"); });
  const standModel = lookModel("person", lookId, "standing", false)!;
  const skin = (standModel.close[0]?.skin ?? standModel.near[0]?.skin)!, size = standModel.scale;
  const restPlace = restPlaceOf("standing", spot.rest, size)!;
  const looks = Object.assign(() => "person" as const, { character: () => character });
  const mesh = { faces: [], bounds: [0, 0, 0, 0], figures: new Map([[lookId, [[0, 1]]]]), robotBodies: [{
    id: lookId, hardware: { chassis: "standard", head: 0, display: 0, eye: 0, ears: 0, aerial: 0, finish: 0 },
    posture: "standing" as const, at: spot.at, scale: 1, heading: spot.heading, rest: spot.rest,
  }], looks } as unknown as Parameters<typeof robotBodyFrame>[1];
  const camera = { w: 800, h: 800, scale: 400, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  const out: SampleFrame[] = [];
  for (const t of times) {
    const posed = restingPose(skin, lookId, restPlace, t, undefined, () => false, false)!;
    const framed = robotBodyFrame(camera, mesh, null, [], Infinity, lookId, { tick: 2, idle: t });
    const charDraw = framed.base?.parts.find((part) => part.character)?.character;
    expect(charDraw).toBeTruthy();
    const instance: BodyInstance = {
      shape: new Float32Array(0), at: spot.at, scale: size, turn: [Math.cos(spot.heading), Math.sin(spot.heading)], step: 0, ink: [1, 1, 1], deformation: null,
      character: { ...charDraw!, pose: posed.pose, legs: restLegLength(skin.rest) },
    };
    layer.begin();
    layer.others([instance]);
    const drawn: Object3D[] = [];
    layer.emit(drawn, lighting);
    const holder = drawn.find((o) => o.type === "Group")!;
    holder.updateMatrixWorld(true);
    out.push({
      t, holder, palmL: palmWorld(holder, "L"), palmR: palmWorld(holder, "R"),
      soleMm: Math.abs(soleMinY(holder) - FLOOR) * 1000 / M, fingerDeg: fingerMaxAngle(holder),
      pose: posed.pose.slice(), size, handRRest: skin.rest.joints[bone.hand[1]!]!,
    });
  }
  layer.dispose();
  return out;
}

beforeAll(async () => {
  await preloadBodyModels(["people-mid", "people-near"]);
  await preloadInteriorKit();
});

describe("Almagro chore contact contracts", () => {
  it("keeps Mara and Julian palms within 12 cm of basin water across active washing frames without drift", async () => {
    const solids = citySolids();
    const place: InteriorPlace = { id: "home-test", kind: "house", use: "house", unitSites: [], plan: { floors: [] } };
    const room: PlanRoom = { type: "bath", closet: true, name: "Bathroom", people: [] };
    const furnished = furnishPlanRoom(solids, place, room, { index: 0, i: 0, width: 2.0, depth: 2.8, front: 0.6, balcony: true });
    const spot = furnished.homePlaces![0]!, basin = solids.fixtures.find((f) => f.name === "basin")!;
    const basinAt: [number, number, number] = [basin.at[0]!, basin.at[1]!, basin.at[2]!];
    const tap = fixtureContact("basin", "tap", basinAt, basin.heading, basin.scale)!;
    const water: [number, number, number] = [tap[0], FLOOR + .8 * M, tap[2] + .08 * basin.scale[2]!];
    const bowl = fixtureFootprint("basin", basinAt, basin.heading, basin.scale);

    for (const [lookId, character] of [["mara", "almagro/mara"], ["julian", "almagro/julian"]] as const) {
      const seed = liveNoise(lookId, "body-acting-fine");
      const isWash = (t: number): boolean => { const c = ((t + seed * 17) % 16) / 16; return !(c > .45 && c < .92); };
      const earlyTimes = Array.from({ length: 16 }, (_, i) => i).filter(isWash);
      const lateTimes = earlyTimes.map((t) => t + 32);
      const frames = await sampleChore(spot, lookId, character, [...earlyTimes, ...lateTimes]);
      let inWater = 0, overBowl = 0, rubbing = 0, maxSoleMm = 0, minFinger = Infinity;
      const waterDists: number[] = [];
      for (const f of frames) {
        const wd = Math.max(distM(f.palmL, water), distM(f.palmR, water));
        waterDists.push(wd);
        if (wd <= .12) inWater++;
        if (distM(f.palmL, f.palmR) <= .09) rubbing++;
        if (f.palmL[0] >= bowl[0] && f.palmL[0] <= bowl[1] && f.palmL[2] >= bowl[2] && f.palmL[2] <= bowl[3] &&
            f.palmR[0] >= bowl[0] && f.palmR[0] <= bowl[1] && f.palmR[2] >= bowl[2] && f.palmR[2] <= bowl[3]) overBowl++;
        maxSoleMm = Math.max(maxSoleMm, f.soleMm);
        minFinger = Math.min(minFinger, f.fingerDeg);
      }
      const n = frames.length;
      expect(n).toBeGreaterThanOrEqual(12);
      expect(overBowl / n).toBe(1);
      expect(inWater / n).toBeGreaterThanOrEqual(.9);
      expect(rubbing / n).toBeGreaterThanOrEqual(.9);
      expect(maxSoleMm).toBeLessThanOrEqual(5);
      expect(minFinger).toBeGreaterThanOrEqual(15);
    }
  }, 120000);

  it("keeps pot grounded, left palm on handle and spoon stirring inside pot across active stirring frames for Diego, Nico, Julian and Mara", async () => {
    const solids = citySolids();
    const place: InteriorPlace = { id: "home-test", kind: "house", use: "house", unitSites: [], plan: { floors: [] } };
    const room: PlanRoom = { type: "kitchen", set: "galley", name: "Kitchen", people: [] };
    const furnished = furnishPlanRoom(solids, place, room, { index: 0, i: 0, width: 3.4, depth: 3.6, front: 0.6, balcony: true });
    const spot = furnished.homePlaces!.find((p) => p.use === "stove")!;
    const cooker = solids.fixtures.find((f) => f.name === "cooker-60")!;
    const cookerAt: [number, number, number] = [cooker.at[0]!, cooker.at[1]!, cooker.at[2]!];
    const hob = fixtureContact("cooker-60", "stove", cookerAt, cooker.heading, cooker.scale)!;

    for (const [lookId, character] of [["diego", "almagro/diego"], ["nico", "almagro/nico"], ["julian", "almagro/julian"], ["mara", "almagro/mara"]] as const) {
      const s2 = liveNoise(lookId, "body-acting-fine");
      // Exact Stage 0 stirring window (phase in [1, 13]) plus a repeated cycle (+48 s) to guard against drift.
      const base = (48 - ((s2 * 37) % 48)) % 48;
      const stirTimes = [1, 2.5, 4, 5.5, 7, 8.5, 10, 11.5].map((dt) => base + dt);
      const lateTimes = [2, 5, 8, 11].map((dt) => base + 48 + dt);
      const frames = await sampleChore(spot, lookId, character, [...stirTimes, ...lateTimes]);

      let handleOk = 0, spoonOk = 0, maxPotHobDyMm = 0, maxPotHobDist = 0, maxSoleMm = 0, minFinger = Infinity;
      const tips: [number, number, number][] = [];
      for (const f of frames) {
        const potBase = toRoom(spot.at, spot.heading, f.size, skinPoint([0, 0, 0], bone.prop, bone.prop, f.pose));
        const potHandle = toRoom(spot.at, spot.heading, f.size, skinPoint(STOVE_POT_HANDLE, bone.prop, bone.prop, f.pose));
        const potFood = toRoom(spot.at, spot.heading, f.size, skinPoint(STOVE_POT_FOOD, bone.prop, bone.prop, f.pose));
        const spoonTip = toRoom(spot.at, spot.heading, f.size, skinPoint([
          f.handRRest[0]! + STOVE_SPOON_TIP[0], f.handRRest[1]! + STOVE_SPOON_TIP[1], f.handRRest[2]! + STOVE_SPOON_TIP[2],
        ], bone.hand[1]!, bone.hand[1]!, f.pose));
        tips.push(spoonTip);
        maxPotHobDyMm = Math.max(maxPotHobDyMm, Math.abs(potBase[1] - hob[1]!) * 1000 / M);
        maxPotHobDist = Math.max(maxPotHobDist, distM(potBase, hob));
        if (distM(f.palmL, potHandle) <= .09) handleOk++;
        if (distM(spoonTip, potFood) <= .08) spoonOk++;
        maxSoleMm = Math.max(maxSoleMm, f.soleMm);
        minFinger = Math.min(minFinger, f.fingerDeg);
      }
      let stirSpan = 0;
      for (let i = 0; i < tips.length; i++) for (let j = i + 1; j < tips.length; j++) stirSpan = Math.max(stirSpan, distM(tips[i]!, tips[j]!));
      const n = frames.length;
      expect(maxPotHobDyMm).toBeLessThanOrEqual(10);
      expect(maxPotHobDist).toBeLessThanOrEqual(.08);
      expect(handleOk / n).toBeGreaterThanOrEqual(.9);
      expect(spoonOk / n).toBeGreaterThanOrEqual(.9);
      expect(stirSpan).toBeGreaterThanOrEqual(.03);
      expect(maxSoleMm).toBeLessThanOrEqual(5);
      expect(minFinger).toBeGreaterThanOrEqual(25);
    }
  }, 120000);
});
