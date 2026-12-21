import { describe, expect, it, vi } from "vitest";
import { SkinnedMesh, Vector3, type Object3D } from "three";
import { customLook, type Person } from "@noopolis/model";
import { act, drawnCushion, FLOOR, interiorMesh, MODEL_PER_METRE, poseFloats, restLegLength, rigTargets, seatSurfaces, skinMatrices,
  type InteriorPlace, type PlanRoom, type RestPlace } from "../layout/index.ts";
import { lookModel, restingSize } from "./body-look-models.ts";
import { restPlaceOf, restingPose } from "./body-rest-acting.ts";
import { drawnPositions, standingSkin, untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import type { BodyInstance } from "./scene-frame.ts";

// Through the live layer, at an office desk furnished in metres as cafés are (the kit's 0.50 m seat and 0.75 m desk
// with its keyboard, at people's scale): a seated character keeps its own limb lengths, sits on the seat, not in it or
// over it, puts its shoes on the floor and lays its hands on the keys, whatever its build, as the act shifts its pose.
const wearers = [["custom/man", "stage-man", [-1, 1]], ["custom/woman", "stage-woman", [-1, 1]], ["almagro/mara", "mara", [undefined]]] as const;
const size = 1.2, metre = 1.22 / 1.72, lighting = { gain: [1, 1, 1] as const, glow: 0 }, tolerance = .003;
const place: RestPlace = { kind: "desk", top: (.77 - .5) * metre / size, floor: .5 * metre / size };
const named = (holder: Object3D, name: string): Object3D => (holder.getObjectByName(name) ?? holder.getObjectByName(name.replace(".", "")))!;

describe("seated wearers at a desk in metres", () => {
  for (const [character, look, legs] of wearers) it(`seats ${character} on its own legs`, async () => {
    const standing = await standingSkin(look), model = lookModel("person", look, "seated", false), seated = model?.close[0]?.skin ?? model?.near[0]?.skin;
    expect(seated).toBeTruthy();
    const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
    const layer = new PersonLayer({ load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() });
    await vi.waitFor(() => { if (!layer.ready(character)) throw new Error("loading"); });
    const surfaces = seatSurfaces(seated!.rest, place), seat = surfaces.seat * size, floor = surfaces.floor! * size, top = surfaces.top! * size;
    const wrong: string[] = [];
    let lengths: number[] | undefined, onKeys = 0;
    const hanging: number[] = [];
    for (const t of [5, 20, 35, 50, 65, 80, 95, 110]) for (const leg of legs) {
      const pose = skinMatrices(seated!.rest, act({ id: look, t, rest: seated!.rest, measures: seated!.measures, place }).solved, new Float32Array(poseFloats));
      const person: BodyInstance = {
        shape: new Float32Array(0), at: [0, 0, 0], scale: size, turn: [0, 1], step: 0, ink: [1, 1, 1], deformation: null,
        character: { character, id: "a", rest: seated!.rest, measures: seated!.measures, pose, surfaces, legs: restLegLength(standing.rest), time: t, blink: false, talk: 0,
          ...(character.startsWith("custom/") && { custom: customLook({ id: "a", age: 36, character, appearance: { wear: { layers: ["jacket"] }, ...(leg !== undefined && { body: { legs: leg } }) } })! }) },
      };
      layer.begin();
      layer.others([person]);
      const drawn: Object3D[] = [];
      layer.emit(drawn, lighting);
      const holder = drawn.find((o) => o.type === "Group")!, at = (name: string): Vector3 => named(holder, name).getWorldPosition(new Vector3());
      holder.updateMatrixWorld(true);
      const label = `t ${t} legs ${leg ?? "as made"}`, mm = (v: number): string => (v * 1e3).toFixed(1) + " mm";
      // The same limbs at every pose of this build: hip to knee to ankle, shoulder to elbow to wrist.
      const now = ["L", "R"].flatMap((s) => [["thigh", "shin"], ["shin", "foot"], ["upperarm", "lowerarm"], ["lowerarm", "wrist"]].map(([a, b]) => at(a + "." + s).distanceTo(at(b + "." + s))));
      if (leg === legs[0]) lengths ??= now;
      if (leg === legs[0] && now.some((l, i) => Math.abs(l - lengths![i]!) > 1e-4)) wrong.push(`${label} limbs ${now.map((l) => l.toFixed(4))}`);
      const ahead = (p: Vector3): number => holder.worldToLocal(p.clone()).z, hip = Math.min(ahead(at("thigh.L")), ahead(at("thigh.R")));
      const knee = Math.min(ahead(at("shin.L")), ahead(at("shin.R"))), targets = rigTargets(seated!.rest, pose, surfaces);
      const hands = targets.arms.every((arm) => Math.abs(arm.end[1] - surfaces.top!) < .05);
      let thigh = Infinity, shoe = Infinity, hand = Infinity;
      holder.traverse((node) => {
        if (!(node instanceof SkinnedMesh) || !node.visible) return;
        const p = drawnPositions(node), index = node.geometry.getAttribute("skinIndex"), weight = node.geometry.getAttribute("skinWeight"), v = new Vector3();
        for (let i = 0; i < p.length / 3; i++) {
          v.set(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
          if (node.name === "shoes") shoe = Math.min(shoe, v.y);
          const z = ahead(v);
          if (z >= hip && z <= hip + .6 * (knee - hip)) thigh = Math.min(thigh, v.y);
          let most = 0;
          for (let c = 1; c < 4; c++) if (weight.getComponent(i, c) > weight.getComponent(i, most)) most = c;
          if (hands && /^(wrist|finger)/.test(node.skeleton.bones[index.getComponent(i, most)]!.name)) hand = Math.min(hand, v.y);
        }
      });
      // On the seat: the thighs neither in it nor over it.
      if (Math.abs(thigh - seat) > tolerance) wrong.push(`${label} thighs ${mm(thigh - seat)} from the seat`);
      // Shoes on the floor, flat or on their toes, never in it; a shin too short for this 0.50 m seat even on its toes
      // leaves its shoes hanging over the floor, as it would in life, by no more than its own shortfall.
      if (shoe < floor - tolerance) wrong.push(`${label} shoes ${mm(shoe - floor)} in the floor`);
      hanging.push(shoe - floor);
      if (hands) {
        onKeys++;
        if (hand < top - tolerance || hand > top + .015) wrong.push(`${label} hands ${mm(hand - top)} from the keys`);
      }
    }
    layer.dispose();
    expect(wrong).toEqual([]);
    expect(onKeys).toBeGreaterThan(0);
    expect(Math.max(...hanging) - Math.min(...hanging)).toBeLessThan(.012);
    expect(Math.max(...hanging)).toBeLessThan(.03);
    if (character === "custom/man") expect(Math.min(...hanging)).toBeLessThan(tolerance);
  }, 180000);

  it("seats generic office workstation adults at human scale with grounded soles and desk reach", async () => {
    await preloadInteriorKit();
    const person: Person = { id: "worker-1", name: "Worker 1", role: "Manager", teamIds: ["office"], tools: [], traits: [],
      story: "", goal: "", instructions: "", runtime: { name: "picoclaw" } };
    const room: PlanRoom = { type: "office", name: "Office", people: [person] };
    const office: InteriorPlace = { id: "office", kind: "org", use: "office", unitSites: [], plan: { floors: [[room]] } };
    const solids = interiorMesh(office, 0).mesh;
    const body = solids.robotBodies[0]!, chair = solids.fixtures.find((f) => f.name === "office-chair")!;
    const deskFix = solids.fixtures.find((f) => f.name === "desk")!;
    expect(body).toBeTruthy();
    expect(chair).toBeTruthy();
    expect(deskFix).toBeTruthy();
    const cushionY = drawnCushion("office-chair", [chair.at[0]!, chair.at[1]!, chair.at[2]!], chair.heading, [chair.scale[0]!, chair.scale[1]!, chair.scale[2]!]);
    const deskTopY = FLOOR + deskFix.scale[1]! * .75;
    // Metric office furniture heights relative to the floor (real metres via MODEL_PER_METRE).
    expect((cushionY - FLOOR) / MODEL_PER_METRE).toBeGreaterThanOrEqual(.42);
    expect((cushionY - FLOOR) / MODEL_PER_METRE).toBeLessThanOrEqual(.52);
    expect((deskTopY - FLOOR) / MODEL_PER_METRE).toBeGreaterThanOrEqual(.70);
    expect((deskTopY - FLOOR) / MODEL_PER_METRE).toBeLessThanOrEqual(.80);

    // Through robotBodyFrame, a furnished seated adult keeps its full standing scale rather than shrinking.
    const looks = Object.assign(() => "person" as const, { character: () => "custom/woman" });
    const mesh = { faces: [], bounds: [0, 0, 0, 0], figures: new Map([[person.id, [[0, 1]]]]), robotBodies: [body], looks } as unknown as Parameters<typeof robotBodyFrame>[1];
    const camera = { w: 800, h: 800, scale: 400, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
    const framed = robotBodyFrame(camera, mesh, null, [], Infinity, person.id, { tick: 2, idle: 50 });
    const charDraw = framed.base?.parts.find((part) => part.character)?.character;
    expect(charDraw).toBeTruthy();
    const standModel = lookModel("person", person.id, "standing", false)!, standSkin = standModel.close[0]?.skin ?? standModel.near[0]?.skin;
    const seatModel = lookModel("person", person.id, "seated", false)!;
    const expectedLegs = restLegLength(standSkin!.rest) * (standModel.scale / restingSize(seatModel, body.scale));
    expect(Math.abs(charDraw!.legs - expectedLegs)).toBeLessThan(1e-4);

    for (const [character, lookId] of [["custom/woman", "stage-woman"], ["custom/man", "stage-man"]] as const) {
      const standing = await standingSkin(lookId), model = lookModel("person", lookId, "seated", false)!;
      const standingModel = lookModel("person", lookId, "standing", false)!;
      const skin = model.close[0]?.skin ?? model.near[0]?.skin;
      expect(skin).toBeTruthy();
      const scaled = restingSize(model, body.scale), restPlace = restPlaceOf(body.posture, body.rest, scaled)!;
      const resting = restingPose(skin!, lookId, restPlace, 50, undefined, () => false, false)!;
      const surfaces = seatSurfaces(skin!.rest, restPlace);
      const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
      const layer = new PersonLayer({ load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() });
      await vi.waitFor(() => { if (!layer.ready(character)) throw new Error("loading"); });
      const instance: BodyInstance = {
        shape: new Float32Array(0), at: body.at, scale: scaled, turn: [Math.cos(body.heading), Math.sin(body.heading)], step: 0, ink: [1, 1, 1], deformation: null,
        character: {
          character, id: lookId, rest: skin!.rest, measures: skin!.measures, pose: resting.pose, surfaces,
          legs: restLegLength(standing.rest) * (standingModel.scale / scaled), time: 50, blink: false, talk: 0,
        },
      };
      layer.begin();
      layer.others([instance]);
      const drawn: Object3D[] = [];
      layer.emit(drawn, lighting);
      const holder = drawn.find((o) => o.type === "Group")!, at = (name: string): Vector3 => named(holder, name).getWorldPosition(new Vector3());
      holder.updateMatrixWorld(true);
      const ahead = (p: Vector3): number => holder.worldToLocal(p.clone()).z;
      const hip = Math.min(ahead(at("thigh.L")), ahead(at("thigh.R"))), knee = Math.min(ahead(at("shin.L")), ahead(at("shin.R")));
      let thigh = Infinity, shoe = Infinity, hand = Infinity;
      holder.traverse((node) => {
        if (!(node instanceof SkinnedMesh) || !node.visible) return;
        const p = drawnPositions(node), index = node.geometry.getAttribute("skinIndex"), weight = node.geometry.getAttribute("skinWeight"), v = new Vector3();
        for (let i = 0; i < p.length / 3; i++) {
          v.set(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
          if (node.name === "shoes") shoe = Math.min(shoe, v.y);
          const z = ahead(v);
          if (z >= hip && z <= hip + .6 * (knee - hip)) thigh = Math.min(thigh, v.y);
          let most = 0;
          for (let c = 1; c < 4; c++) if (weight.getComponent(i, c) > weight.getComponent(i, most)) most = c;
          if (/^(wrist|finger)/.test(node.skeleton.bones[index.getComponent(i, most)]!.name)) hand = Math.min(hand, v.y);
        }
      });
      layer.dispose();
      expect(body.rest?.kind).toBe("desk");
      expect(Math.abs(thigh - cushionY)).toBeLessThanOrEqual(tolerance);
      expect(shoe).toBeGreaterThanOrEqual(FLOOR - tolerance);
      expect((shoe - FLOOR) / MODEL_PER_METRE).toBeLessThanOrEqual(.025);
      expect(hand).toBeGreaterThanOrEqual(deskTopY - tolerance);
      expect((hand - deskTopY) / MODEL_PER_METRE).toBeLessThanOrEqual(.025);
    }
  }, 180000);

  it("supports root-weighted pelvic trouser seams on a desk seat while keeping soles grounded", async () => {
    // Public-safe synthetic seam test on shippable custom/man and custom/woman: lower a root-weighted pelvic trouser
    // ring ahead of the hip joint by 20 mm in the loaded mesh (matching loose/full trouser tailoring) and verify the
    // seated pelvis stays on the cushion without lifting off under a low desk or floating the shoes off the floor.
    await preloadInteriorKit();
    const person: Person = { id: "worker-1", name: "Worker 1", role: "Manager", teamIds: ["office"], tools: [], traits: [],
      story: "", goal: "", instructions: "", runtime: { name: "picoclaw" } };
    const room: PlanRoom = { type: "office", name: "Office", people: [person] };
    const office: InteriorPlace = { id: "office", kind: "org", use: "office", unitSites: [], plan: { floors: [[room]] } };
    const solids = interiorMesh(office, 0).mesh;
    const body = solids.robotBodies[0]!, chair = solids.fixtures.find((f) => f.name === "office-chair")!;
    const deskFix = solids.fixtures.find((f) => f.name === "desk")!;
    const cushionY = drawnCushion("office-chair", [chair.at[0]!, chair.at[1]!, chair.at[2]!], chair.heading, [chair.scale[0]!, chair.scale[1]!, chair.scale[2]!]);
    const deskTopY = FLOOR + deskFix.scale[1]! * .75;

    for (const [character, lookId] of [["custom/man", "stage-man"], ["custom/woman", "stage-woman"]] as const) {
      const standing = await standingSkin(lookId), model = lookModel("person", lookId, "seated", false)!;
      const standingModel = lookModel("person", lookId, "standing", false)!;
      const skin = (model.close[0]?.skin ?? model.near[0]?.skin)!;
      const scaled = restingSize(model, body.scale), restPlace = restPlaceOf(body.posture, body.rest, scaled)!;
      const resting = restingPose(skin, lookId, restPlace, 50, undefined, () => false, false)!;
      const surfaces = seatSurfaces(skin.rest, restPlace);
      const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
      const layer = new PersonLayer({
        load: () => Promise.resolve(bytes),
        prepare: async (scene) => {
          scene.updateMatrixWorld(true);
          const rootBone = scene.getObjectByName("root");
          const thighL = scene.getObjectByName("thigh.L") ?? scene.getObjectByName("thighL");
          const hipPos = thighL!.getWorldPosition(new Vector3());
          scene.traverse((node) => {
            if (!(node instanceof SkinnedMesh) || node.name !== "trousers") return;
            const rootSlot = node.skeleton.bones.indexOf(rootBone as never);
            if (rootSlot < 0) return;
            const pos = node.geometry.getAttribute("position"), idx = node.geometry.getAttribute("skinIndex"), wt = node.geometry.getAttribute("skinWeight");
            const v = new Vector3();
            let shifted = 0;
            for (let i = 0; i < pos.count; i++) {
              v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(node.matrixWorld);
              if (v.z >= hipPos.z && v.z <= hipPos.z + .08 && v.y <= hipPos.y - .04 && v.y >= hipPos.y - .14) {
                pos.setY(i, pos.getY(i) - .022);
                idx.setXYZW(i, rootSlot, 0, 0, 0);
                wt.setXYZW(i, 1, 0, 0, 0);
                shifted++;
              }
            }
            expect(shifted).toBeGreaterThan(0);
            pos.needsUpdate = true;
            idx.needsUpdate = true;
            wt.needsUpdate = true;
          });
        },
      });
      await vi.waitFor(() => { if (!layer.ready(character)) throw new Error("loading"); });
      const instance: BodyInstance = {
        shape: new Float32Array(0), at: body.at, scale: scaled, turn: [Math.cos(body.heading), Math.sin(body.heading)], step: 0, ink: [1, 1, 1], deformation: null,
        character: {
          character, id: lookId, rest: skin.rest, measures: skin.measures, pose: resting.pose, surfaces,
          legs: restLegLength(standing.rest) * (standingModel.scale / scaled), time: 50, blink: false, talk: 0,
        },
      };
      layer.begin();
      layer.others([instance]);
      const drawn: Object3D[] = [];
      layer.emit(drawn, lighting);
      const holder = drawn.find((o) => o.type === "Group")!, at = (name: string): Vector3 => named(holder, name).getWorldPosition(new Vector3());
      holder.updateMatrixWorld(true);
      const ahead = (p: Vector3): number => holder.worldToLocal(p.clone()).z;
      const hip = Math.min(ahead(at("thigh.L")), ahead(at("thigh.R"))), knee = Math.min(ahead(at("shin.L")), ahead(at("shin.R")));
      let seatLow = Infinity, shoe = Infinity, hand = Infinity;
      holder.traverse((node) => {
        if (!(node instanceof SkinnedMesh) || !node.visible) return;
        const p = drawnPositions(node), index = node.geometry.getAttribute("skinIndex"), weight = node.geometry.getAttribute("skinWeight"), v = new Vector3();
        for (let i = 0; i < p.length / 3; i++) {
          v.set(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
          if (node.name === "shoes") shoe = Math.min(shoe, v.y);
          const z = ahead(v);
          if (z >= hip && z <= hip + .6 * (knee - hip)) seatLow = Math.min(seatLow, v.y);
          let most = 0;
          for (let c = 1; c < 4; c++) if (weight.getComponent(i, c) > weight.getComponent(i, most)) most = c;
          if (/^(wrist|finger)/.test(node.skeleton.bones[index.getComponent(i, most)]!.name)) hand = Math.min(hand, v.y);
        }
      });
      layer.dispose();
      expect(Math.abs(seatLow - cushionY)).toBeLessThanOrEqual(tolerance);
      expect(shoe).toBeGreaterThanOrEqual(FLOOR - tolerance);
      expect((shoe - FLOOR) / MODEL_PER_METRE).toBeLessThanOrEqual(.025);
      expect(hand).toBeGreaterThanOrEqual(deskTopY - tolerance);
      expect((hand - deskTopY) / MODEL_PER_METRE).toBeLessThanOrEqual(.025);
    }
  }, 180000);
});
