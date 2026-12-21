import { beforeAll, describe, expect, it, vi } from "vitest";
import { SkinnedMesh, Vector3, type Object3D } from "three";
import {
  bone, citySolids, fixtureContact, fixtureFootprint, FLOOR, furnishPlanRoom, MODEL_PER_METRE, restLegLength, skinPoint,
  type InteriorPlace, type PlanRoom,
} from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { lookModel } from "./body-look-models.ts";
import { restPlaceOf, restingPose } from "./body-rest-acting.ts";
import { drawnPositions, untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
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

function fingerMaxAngle(holder: Object3D): number {
  let maxDeg = 0;
  holder.traverse((node) => {
    if ("isBone" in node && node.isBone && /^finger\d+$/.test(node.name)) {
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

beforeAll(async () => {
  await preloadBodyModels(["people-mid", "people-near"]);
  await preloadInteriorKit();
});

describe("Almagro chore contact contracts", () => {
  it("places Mara and Julian hands in the basin water stream with cupped fingers and grounded soles", async () => {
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
      const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
      const layer = new PersonLayer({ load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() });
      await vi.waitFor(() => { if (!layer.ready(character)) throw new Error("loading"); });
      const standModel = lookModel("person", lookId, "standing", false)!;
      const skin = (standModel.close[0]?.skin ?? standModel.near[0]?.skin)!, size = standModel.scale;
      const restPlace = restPlaceOf("standing", spot.rest, size)!;

      let washFrames = 0, overBowl = 0, minInter = Infinity, minWaterDist = Infinity, maxSoleMm = 0, maxFinger = 0;
      for (const t of [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 14]) {
        const posed = restingPose(skin, lookId, restPlace, t, undefined, () => false, false)!;
        const looks = Object.assign(() => "person" as const, { character: () => character });
        const mesh = { faces: [], bounds: [0, 0, 0, 0], figures: new Map([[lookId, [[0, 1]]]]), robotBodies: [{
          id: lookId, hardware: { chassis: "standard", head: 0, display: 0, eye: 0, ears: 0, aerial: 0, finish: 0 },
          posture: "standing" as const, at: spot.at, scale: 1, heading: spot.heading, rest: spot.rest,
        }], looks } as unknown as Parameters<typeof robotBodyFrame>[1];
        const camera = { w: 800, h: 800, scale: 400, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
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
        const wl = named(holder, "wrist.L").getWorldPosition(new Vector3()).toArray();
        const wr = named(holder, "wrist.R").getWorldPosition(new Vector3()).toArray();
        maxSoleMm = Math.max(maxSoleMm, Math.abs(soleMinY(holder) - FLOOR) * 1000 / M);
        maxFinger = Math.max(maxFinger, fingerMaxAngle(holder));

        if ((wr[1]! - (FLOOR + .85 * M)) / M < .18) {
          washFrames++;
          minWaterDist = Math.min(minWaterDist, Math.max(distM(wl, water), distM(wr, water)));
          minInter = Math.min(minInter, distM(wl, wr));
          if (wl[0]! >= bowl[0] && wl[0]! <= bowl[1] && wl[2]! >= bowl[2] && wl[2]! <= bowl[3] &&
              wr[0]! >= bowl[0] && wr[0]! <= bowl[1] && wr[2]! >= bowl[2] && wr[2]! <= bowl[3]) overBowl++;
        }
      }
      layer.dispose();
      expect(washFrames).toBeGreaterThan(0);
      expect(overBowl).toBe(washFrames);
      expect(minWaterDist).toBeLessThanOrEqual(.18);
      expect(minInter).toBeLessThanOrEqual(.08);
      expect(maxSoleMm).toBeLessThanOrEqual(5);
      expect(maxFinger).toBeGreaterThanOrEqual(15);
    }
  }, 120000);

  it("grounds pot on cooker-60 hob with curled handle grip and spoon stirring inside pot for Diego, Nico and Julian", async () => {
    const solids = citySolids();
    const place: InteriorPlace = { id: "home-test", kind: "house", use: "house", unitSites: [], plan: { floors: [] } };
    const room: PlanRoom = { type: "kitchen", set: "galley", name: "Kitchen", people: [] };
    const furnished = furnishPlanRoom(solids, place, room, { index: 0, i: 0, width: 3.4, depth: 3.6, front: 0.6, balcony: true });
    const spot = furnished.homePlaces!.find((p) => p.use === "stove")!;
    const cooker = solids.fixtures.find((f) => f.name === "cooker-60")!;
    const cookerAt: [number, number, number] = [cooker.at[0]!, cooker.at[1]!, cooker.at[2]!];
    const hob = fixtureContact("cooker-60", "stove", cookerAt, cooker.heading, cooker.scale)!;

    for (const [lookId, character] of [["diego", "almagro/diego"], ["nico", "almagro/nico"], ["julian", "almagro/julian"]] as const) {
      const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
      const layer = new PersonLayer({ load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() });
      await vi.waitFor(() => { if (!layer.ready(character)) throw new Error("loading"); });
      const standModel = lookModel("person", lookId, "standing", false)!;
      const skin = (standModel.close[0]?.skin ?? standModel.near[0]?.skin)!, size = standModel.scale;
      const restPlace = restPlaceOf("standing", spot.rest, size)!;

      let minHandleDist = Infinity, minSpoonFoodDist = Infinity, maxPotHobDyMm = 0, maxPotHobDist = 0, maxSoleMm = 0, maxFinger = 0;
      for (const t of [0, 6, 12, 18, 24, 30, 36, 42]) {
        const posed = restingPose(skin, lookId, restPlace, t, undefined, () => false, false)!;
        const looks = Object.assign(() => "person" as const, { character: () => character });
        const mesh = { faces: [], bounds: [0, 0, 0, 0], figures: new Map([[lookId, [[0, 1]]]]), robotBodies: [{
          id: lookId, hardware: { chassis: "standard", head: 0, display: 0, eye: 0, ears: 0, aerial: 0, finish: 0 },
          posture: "standing" as const, at: spot.at, scale: 1, heading: spot.heading, rest: spot.rest,
        }], looks } as unknown as Parameters<typeof robotBodyFrame>[1];
        const camera = { w: 800, h: 800, scale: 400, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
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
        const wl = named(holder, "wrist.L").getWorldPosition(new Vector3()).toArray();
        maxSoleMm = Math.max(maxSoleMm, Math.abs(soleMinY(holder) - FLOOR) * 1000 / M);
        maxFinger = Math.max(maxFinger, fingerMaxAngle(holder));

        const potBase = toRoom(spot.at, spot.heading, size, skinPoint([0, 0, 0], bone.prop, bone.prop, posed.pose));
        const potHandle = toRoom(spot.at, spot.heading, size, skinPoint([-.18, .085, -.05], bone.prop, bone.prop, posed.pose));
        const potFood = toRoom(spot.at, spot.heading, size, skinPoint([0, .098, 0], bone.prop, bone.prop, posed.pose));
        const hr = skin.rest.joints[bone.hand[1]!]!;
        const spoonTip = toRoom(spot.at, spot.heading, size, skinPoint([hr[0]! - .035, hr[1]! - .145, hr[2]! - .075], bone.hand[1]!, bone.hand[1]!, posed.pose));

        maxPotHobDyMm = Math.max(maxPotHobDyMm, Math.abs(potBase[1] - hob[1]!) * 1000 / M);
        maxPotHobDist = Math.max(maxPotHobDist, distM(potBase, hob));
        minHandleDist = Math.min(minHandleDist, distM(wl, potHandle));
        minSpoonFoodDist = Math.min(minSpoonFoodDist, distM(spoonTip, potFood));
      }
      layer.dispose();
      expect(maxPotHobDyMm).toBeLessThanOrEqual(20);
      expect(maxPotHobDist).toBeLessThanOrEqual(.10);
      expect(minHandleDist).toBeLessThanOrEqual(.10);
      expect(minSpoonFoodDist).toBeLessThanOrEqual(.08);
      expect(maxSoleMm).toBeLessThanOrEqual(5);
      expect(maxFinger).toBeGreaterThanOrEqual(25);
    }
  }, 120000);
});
