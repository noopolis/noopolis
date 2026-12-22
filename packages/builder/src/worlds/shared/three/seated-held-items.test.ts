import { CITY_UNIT, customLook } from "@noopolis/model";
import { SkinnedMesh, Triangle, Vector3, type Object3D } from "three";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera, FLOOR, MODEL_PER_METRE, robotSeatHeight, seatSurfaces, sofaMeasures, trafficPoint, type RestTag } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import type { BodyPart } from "./body-parts.ts";
import { restingPose, restPlaceOf } from "./body-rest-acting.ts";
import { cityMesh } from "./city-mesh.ts";
import { untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances, type TrafficInstance } from "./traffic-models.ts";
import { bindFleetPart, loadVehicleFile } from "./vehicle-assets.ts";
import { vehicleFrame } from "./vehicle-frame.ts";

beforeAll(async () => {
  await Promise.all([
    preloadBodyModels(["far", "people-mid", "people-near"]), preloadInteriorKit(),
    loadVehicleFile("sbahn-br481-near"), loadVehicleFile("sbahn-br481-far"),
  ]);
});
afterEach(() => pinQuality(null));

const unit = 1 / CITY_UNIT;
const scale = unit / MODEL_PER_METRE;
const lighting = { gain: [1, 1, 1] as const, glow: 0 };
const simpleCam = { w: 800, h: 800, scale: 540, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
const wideCam = eyeCamera([0, 2 * unit, 16 * unit], 0, .05, 50, 1280, 720);

function propTriangles(props: readonly BodyPart[], metre: number): Triangle[] {
  const tris: Triangle[] = [];
  for (const p of props) {
    if (p.mesh.vertices.length) {
      const vs = p.mesh.vertices;
      for (let i = 0; i + 17 < vs.length; i += 18) {
        const a = trafficPoint([vs[i]!, vs[i + 1]!, vs[i + 2]!], p);
        const b = trafficPoint([vs[i + 6]!, vs[i + 7]!, vs[i + 8]!], p);
        const c = trafficPoint([vs[i + 12]!, vs[i + 13]!, vs[i + 14]!], p);
        tris.push(new Triangle(new Vector3(...a).divideScalar(metre), new Vector3(...b).divideScalar(metre), new Vector3(...c).divideScalar(metre)));
      }
    }
    for (const f of p.mesh.faces) {
      const pts = f.points.map((pt) => new Vector3(...trafficPoint(pt, p)).divideScalar(metre));
      for (let i = 1; i + 1 < pts.length; i++) tris.push(new Triangle(pts[0]!, pts[i]!, pts[i + 1]!));
    }
  }
  return tris;
}

function handToPropMm(holder: Object3D, tris: readonly Triangle[], metre: number): readonly [number, number] {
  const fSide = new Map<string, number>();
  for (const [s, wn] of [[0, "wristL"], [1, "wristR"]] as const) {
    holder.getObjectByName(wn)?.traverse((b) => { if (/^finger\d+$/.test(b.name) || b.name === wn) fSide.set(b.name, s); });
  }
  const best: [number, number] = [Infinity, Infinity];
  const v = new Vector3(), q = new Vector3();
  holder.traverseVisible((n) => {
    if (!(n instanceof SkinnedMesh) || n.name !== "Exposed") return;
    const sp = n.geometry.getAttribute("position"), idx = n.geometry.getAttribute("skinIndex"), wt = n.geometry.getAttribute("skinWeight");
    const bones = n.skeleton.bones.map((b) => b.name);
    for (let i = 0; i < sp.count; i++) {
      let top = 0;
      for (let j = 1; j < 4; j++) if (wt.getComponent(i, j) > wt.getComponent(i, top)) top = j;
      const s = fSide.get(bones[idx.getComponent(i, top)] ?? "");
      if (s === undefined) continue;
      n.getVertexPosition(i, v).applyMatrix4(n.matrixWorld).divideScalar(metre);
      for (const t of tris) {
        t.closestPointToPoint(v, q);
        const d = v.distanceTo(q) * 1000;
        if (d < best[s]!) best[s] = d;
      }
    }
  });
  return [+best[0].toFixed(1), +best[1].toFixed(1)];
}

type PoseCase = { name: string; id: string; idle: number; kind?: "train"; rest?: RestTag; seatY?: number };
const cases: readonly PoseCase[] = [
  { name: "sofa-controller", id: "p", idle: 50, rest: { kind: "sofa", armrest: 1, ...sofaMeasures, floor: .42 * MODEL_PER_METRE, act: "game" }, seatY: FLOOR + .42 * MODEL_PER_METRE },
  { name: "sofa-phone", id: "p", idle: 50, rest: { kind: "sofa", armrest: 1, ...sofaMeasures, floor: .42 * MODEL_PER_METRE, act: "scroll" }, seatY: FLOOR + .42 * MODEL_PER_METRE },
  { name: "sofa-meme", id: "p", idle: 50, rest: { kind: "sofa", armrest: 1, ...sofaMeasures, floor: .42 * MODEL_PER_METRE, act: "meme" }, seatY: FLOOR + .42 * MODEL_PER_METRE },
  { name: "sofa-book", id: "p", idle: 50, rest: { kind: "sofa", armrest: 1, ...sofaMeasures, floor: .42 * MODEL_PER_METRE, act: "read" }, seatY: FLOOR + .42 * MODEL_PER_METRE },
  { name: "chair-phone", id: "p", idle: 50, rest: { kind: "chair", floor: .45 * MODEL_PER_METRE, act: "scroll" }, seatY: FLOOR + .45 * MODEL_PER_METRE },
  { name: "chair-book", id: "p", idle: 50, rest: { kind: "chair", floor: .45 * MODEL_PER_METRE, act: "read" }, seatY: FLOOR + .45 * MODEL_PER_METRE },
  { name: "transit-phone", id: "matrix-rider", idle: 50, kind: "train" },
  { name: "desk-laptop", id: "desk-u", idle: 10, rest: { kind: "desk", top: .26, floor: .45 * MODEL_PER_METRE }, seatY: FLOOR + .45 * MODEL_PER_METRE },
  { name: "table-fork", id: "eat-u", idle: 10, rest: { kind: "table", top: .26, floor: .45 * MODEL_PER_METRE }, seatY: FLOOR + .45 * MODEL_PER_METRE },
  { name: "table-mixer", id: "p", idle: 50, rest: { kind: "table", top: .26, floor: .45 * MODEL_PER_METRE, act: "tinker" }, seatY: FLOOR + .45 * MODEL_PER_METRE },
];

type PersonSpec = { label: string; ch: string; build?: number; layers?: readonly ("jacket" | "hat")[] };
const people: readonly PersonSpec[] = [
  { label: "julian", ch: "almagro/julian" },
  { label: "mara", ch: "almagro/mara" },
  { label: "child", ch: "almagro/child" },
  { label: "woman-heavy", ch: "custom/woman", build: 1, layers: ["jacket"] },
  { label: "man-heavy", ch: "custom/man", build: 1, layers: ["jacket"] },
];

it("keeps every seated held item within 10 mm of the holding palm(s) across bodies and coats", async () => {
  pinQuality("high");
  const cab = bindFleetPart(Object.assign(cityMesh(), { radius: 10 }), { name: "sbahn-br481", section: "cab", unit: 1 });
  const faults: string[] = [];

  for (const spec of people) {
    const bytes = await untexturedBytes(spec.ch.replace("/", "-") + ".glb");
    const custom = spec.ch.startsWith("custom/")
      ? customLook({ id: "held-rider", age: 36, character: spec.ch, appearance: {
        body: { legs: spec.build ?? 0, hips: spec.build ?? 0, build: spec.build ?? 0, waist: spec.build ?? 0, chest: spec.build ?? 0, shoulders: spec.build ?? 0 },
        wear: { layers: [...(spec.layers ?? [])] },
      } }) : undefined;
    const looks = Object.assign(() => "person" as const, { character: () => spec.ch, custom: () => custom });
    const mesh = cityMesh();
    mesh.looks = looks;
    const layer = new PersonLayer({ load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() });
    await vi.waitFor(() => { expect(layer.ready(spec.ch)).toBe(true); });

    for (const c of cases) {
      let traffic, metre = MODEL_PER_METRE;
      if (c.kind === "train") {
        const car: TrafficInstance = { id: "car", mode: "train", model: "train", at: [0, 0, 0], heading: 0, turn: [1, 0], scale: unit, step: 0, ink: [1, 1, 1], mesh: cab,
          fleet: { index: 0, count: 1, looks, pose: { mode: "rail", railSeats: [null, c.id] } } };
        traffic = vehicleFrame([car], wideCam);
        metre = unit;
      } else {
        traffic = trafficInstances([{ id: c.id, mode: "walk", at: [0, c.seatY! - robotSeatHeight * scale, 0], heading: 0, scale, posture: "seated", moving: false, rest: c.rest }], "modern", {}, undefined, looks);
      }
      const frame = robotBodyFrame(simpleCam, mesh, null, traffic, 64, c.id, { tick: 2, idle: c.idle });
      const part = frame.traffic?.find((p): p is BodyPart => "character" in p && !!p.character);
      const props = frame.traffic?.filter((p): p is BodyPart => !("character" in p && p.character) && p.id === c.id) ?? [];
      if (!part?.character || !props.length) { faults.push(`${spec.label} @ ${c.name}: missing character or prop`); continue; }
      const held = part.character.held;
      if (!held || (!held[0] && !held[1])) { faults.push(`${spec.label} @ ${c.name}: held flag missing`); continue; }
      layer.begin();
      expect(layer.take({ ...part, shape: new Float32Array(0), deformation: null })).toBe(true);
      const drawn: Object3D[] = [];
      layer.emit(drawn, lighting);
      const holder = drawn.find((o) => o.type === "Group")!;
      holder.updateMatrixWorld(true);
      const tris = propTriangles(props, metre);
      expect(tris.length).toBeGreaterThan(0);
      const [dL, dR] = handToPropMm(holder, tris, metre);
      if (held[0] && dL > 10) faults.push(`${spec.label} @ ${c.name}: left palm ${dL}mm from item (>10mm)`);
      if (held[1] && dR > 10) faults.push(`${spec.label} @ ${c.name}: right palm ${dR}mm from item (>10mm)`);
      // Regression check: dropping held on sofa-controller lets hands fall onto thighs (>10mm away).
      if (spec.label === "mara" && c.name === "sofa-controller") {
        layer.begin();
        expect(layer.take({ ...part, character: { ...part.character, held: undefined }, shape: new Float32Array(0), deformation: null })).toBe(true);
        const dropDrawn: Object3D[] = [];
        layer.emit(dropDrawn, lighting);
        const dropHolder = dropDrawn.find((o) => o.type === "Group")!;
        dropHolder.updateMatrixWorld(true);
        const [uL, uR] = handToPropMm(dropHolder, tris, metre);
        expect(Math.max(uL, uR)).toBeGreaterThan(10);
      }
    }

    // Cup held in the right hand while seated (drawProp "cup" contract).
    const look = lookModel("person", "cup-test", "seated")!;
    const skin = look.near[0]!.skin!;
    const place = restPlaceOf("seated", { kind: "chair", floor: .45 * MODEL_PER_METRE, act: "scroll" }, scale)!;
    const resting = restingPose(skin, "cup-test", place, 50, undefined, () => false, false)!;
    const cupMesh = look.prop("cup");
    expect(cupMesh).toBeTruthy();
    const at: [number, number, number] = [0, FLOOR + .45 * MODEL_PER_METRE - robotSeatHeight * scale, 0];
    const cupPart: BodyPart = {
      mesh: look.near[0]!, id: "cup-test", at, scale, turn: [1, 0], step: 0, ink: [1, 1, 1], pose: resting.pose,
      character: { character: spec.ch, ...(custom && { custom }), id: "cup-test", rest: skin.rest, measures: skin.measures, pose: resting.pose,
        surfaces: seatSurfaces(skin.rest, place), legs: .45, time: 50, blink: false, talk: 0, held: [false, true] },
    };
    layer.begin();
    expect(layer.take({ ...cupPart, shape: new Float32Array(0), deformation: null })).toBe(true);
    const cupDrawn: Object3D[] = [];
    layer.emit(cupDrawn, lighting);
    const cupHolder = cupDrawn.find((o) => o.type === "Group")!;
    cupHolder.updateMatrixWorld(true);
    const cupTris = propTriangles([{ mesh: cupMesh!, id: "cup-test", at, scale, turn: [1, 0], step: 0, ink: [1, 1, 1], pose: resting.pose }], MODEL_PER_METRE);
    const [, cupR] = handToPropMm(cupHolder, cupTris, MODEL_PER_METRE);
    if (cupR > 10) faults.push(`${spec.label} @ seated-cup: right palm ${cupR}mm from cup (>10mm)`);

    layer.dispose();
  }

  expect(faults).toEqual([]);
}, 120000);
