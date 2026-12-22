import { CITY_UNIT, customLook, type Person } from "@noopolis/model";
import { Quaternion, SkinnedMesh, Vector3, type Object3D } from "three";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { carried, chairAt, chairSitPose, eyeCamera, FLOOR, interiorMesh, MODEL_PER_METRE, robotSeatHeight, rollingChair, trafficPoint } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { cityMesh } from "./city-mesh.ts";
import { untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances, type TrafficInstance } from "./traffic-models.ts";
import { bindFleetPart, loadVehicleFile, vehicleAsset } from "./vehicle-assets.ts";
import { fleetPassengerSeats, vehicleFrame } from "./vehicle-frame.ts";

beforeAll(async () => {
  await Promise.all([preloadBodyModels(["far", "people-mid", "people-near"]), preloadInteriorKit(),
    loadVehicleFile("sbahn-br481-near"), loadVehicleFile("sbahn-br481-far")]);
});
afterEach(() => pinQuality(null));

const unit = 1 / CITY_UNIT, id = "traveller", walking = unit / MODEL_PER_METRE;
const camera = eyeCamera([0, 2 * unit, 16 * unit], 0, .05, 50, 1280, 720);

for (const [character, legs] of [["custom/man", 1], ["custom/woman", -1], ["almagro/mara", 0]] as const) {
  it(`keeps ${character} clear of the cab on the way down and back up`, async () => {
    pinQuality("high");
    const mesh = cityMesh(), raw = cityMesh();
    raw.radius = 10;
    const custom = legs ? customLook({ id, age: 36, character, appearance: { body: { legs, hips: legs, build: legs } } }) : undefined;
    const looks = mesh.looks = Object.assign(() => "person" as const, { character: () => character, custom: () => custom });
    const car: TrafficInstance = { id: "car", model: "train", mode: "train", at: [0, 0, 0], heading: 0, turn: [1, 0], scale: unit, step: 0, ink: [1, 1, 1],
      mesh: bindFleetPart(raw, { name: "sbahn-br481", section: "cab", unit: 1 }), fleet: { index: 0, count: 1, looks, pose: { mode: "rail", railSeats: [null, id] } } };
    const [vehicle] = vehicleFrame([car], camera)!;
    const rider = vehicle!.riders![0]!, [x, , z] = rider.at as [number, number, number];
    expect(x / unit).toBeCloseTo(7.225);
    const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
    const layer = new PersonLayer({ load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() });
    await vi.waitFor(() => { expect(layer.ready(character)).toBe(true); });
    const stand = [x + .34 * unit, unit, z] as const;
    const sample = (u: number) => {
      const flow = { id, mode: "walk", scale: walking, at: [...stand], heading: 0, moving: false, rest: rider.rest,
        ...(u > 0 && { at: [x, 1.46 * unit - robotSeatHeight * walking, z], posture: "seated", sit: { settled: u, stand: [...stand] as [number, number, number], facing: 0 } }) };
      const traffic = u === 1 ? [vehicle!] : trafficInstances([flow], "modern", {}, undefined, looks);
      const frame = robotBodyFrame(camera, mesh, null, traffic, 64, id, { tick: 2, idle: 50 });
      const part = frame.traffic!.find(p => "character" in p && p.character);
      if (!part || !("character" in part)) throw Error("missing passenger");
      layer.begin();
      expect(layer.take({ ...part, shape: new Float32Array(0), deformation: null })).toBe(true);
      const drawn: Object3D[] = [];
      layer.emit(drawn, { gain: [1, 1, 1], glow: 0 });
      const holder = drawn.find((o) => o.type === "Group")!;
      const joint = (name: string) => holder!.getObjectByName(name)!;
      const at = (name: string) => joint(name).getWorldPosition(new Vector3()).divideScalar(unit);
      const p = new Vector3();
      let front = 0, low = Infinity, bottom = Infinity;
      holder!.traverseVisible(node => {
        if (!(node instanceof SkinnedMesh) || !["trousers", "shoes"].includes(node.name)) return;
        for (let i = 0; i < node.geometry.getAttribute("position").count; i++) {
          node.getVertexPosition(i, p).applyMatrix4(node.matrixWorld).divideScalar(unit);
          if (p.y < 1.515) front = Math.max(front, p.x);
          if (Math.abs(p.x - x / unit) < .21 && Math.abs(p.z - z / unit) < .215) bottom = Math.min(bottom, p.y);
          low = Math.min(low, p.y);
        }
      });
      return { holder, size: holder!.scale.x, front, low, bottom, foot: at("footL"), hip: at("root"), wrist: at("wristL"),
        curl: joint("finger34").quaternion.angleTo(new Quaternion()) };
    };
    const frames = Array.from({ length: 61 }, (_, k) => sample(k / 60));
    expect(Math.max(...frames.map(f => f.front))).toBeLessThan(7.799);
    expect(Math.min(...frames.map(f => f.bottom))).toBeGreaterThan(1.456);
    expect(frames.at(-1)!.bottom).toBeLessThan(1.464);
    expect(Math.min(...frames.map(f => f.low))).toBeGreaterThan(1 - .004);
    expect(Math.max(...frames.map(f => f.low))).toBeLessThan(1 + .007);
    expect(Math.min(...frames.map(f => f.curl))).toBeGreaterThan(.08);
    for (const [i, f] of frames.entries()) {
      expect(f.holder).toBe(frames[0]!.holder);
      expect(f.size).toBeCloseTo(frames[0]!.size, 7);
      if (!i) continue;
      const prev = frames[i-1]!;
      expect(f.hip.distanceTo(prev.hip)).toBeLessThan(.03);
      expect(f.foot.distanceTo(prev.foot)).toBeLessThan(.01);
      expect(f.wrist.distanceTo(prev.wrist)).toBeLessThan(.04);
      expect(sample((60-i)/60).hip.distanceTo(frames[60-i]!.hip)).toBeLessThan(.00001);
    }
    layer.dispose();
  });
}

it("assigns unobstructed BR 481 seats first and grounds fallback transit passengers on the floor", () => {
  pinQuality("high");
  const raw = cityMesh();
  raw.radius = 10;
  const part = { name: "sbahn-br481", section: "cab", unit: 1 } as const;
  const mesh = bindFleetPart(raw, part), asset = vehicleAsset(part, true)!;
  const riders = Array.from({ length: 12 }, (_, i) => `rider-${i}`);
  const assigned = fleetPassengerSeats({ id: "s7", mode: "rail", vehicleModel: "sbahn-br481", railSeats: riders }, 0, 1, mesh);
  expect(assigned).toHaveLength(12);
  for (const seat of assigned) {
    const ahead = asset.seats.filter(([along, , cross]) => Math.abs(cross - seat.cross) < .2 && along > seat.along + .05);
    for (const [nextAlong] of ahead) expect(nextAlong - seat.along).toBeGreaterThanOrEqual(.78);
  }
  const rest = { kind: "transit" as const, floor: .46 * unit, back: .15 * unit, front: .21 * unit, armrest: -1 as const };
  const flow = { id, mode: "walk", scale: walking, at: [7.225 * unit, 1.46 * unit - robotSeatHeight * walking, -1.069 * unit], heading: 0,
    moving: false, posture: "seated", rest, sit: { settled: .5, stand: [7.565 * unit, unit, -1.069 * unit] as [number, number, number], facing: 0 } };
  const looks = Object.assign(() => "person" as const);
  const scene = cityMesh();
  scene.looks = looks;
  const parts = robotBodyFrame(camera, scene, null, trafficInstances([flow], "modern", {}, undefined, looks), 64, id, { tick: 2, idle: 50 }).traffic!;
  let minY = Infinity;
  for (const p of parts) {
    if (p.id !== id || !("mesh" in p)) continue;
    for (const face of p.mesh.faces) for (const pt of face.points) minY = Math.min(minY, trafficPoint(pt, p)[1]! / unit);
  }
  expect(minY).toBeGreaterThan(.97);
});

it("lifts seated shoes clear during a rolling office chair swivel so planted soles do not slide", async () => {
  const worker: Person = { id: "worker-1", name: "Worker 1", role: "Manager", teamIds: ["office"], tools: [], traits: [],
    story: "", goal: "", instructions: "", runtime: { name: "picoclaw" } };
  const solids = interiorMesh({ id: "office", kind: "org", use: "office", unitSites: [], plan: { floors: [[{ type: "office", name: "Office", people: [worker] }]] } }, 0).mesh;
  const body = solids.robotBodies[0]!, fix = solids.fixtures.find((f) => f.name === "office-chair")!;
  const chair = rollingChair("office-chair", [fix.at[0]!, fix.at[1]!, fix.at[2]!], fix.heading, [fix.scale[0]!, fix.scale[1]!, fix.scale[2]!], 1, "chair-1");
  chair.height = body.at[1]! + robotSeatHeight * body.scale - chair.at[1];
  const out = carried(chair, chairAt(chair, 1), body.at, body.heading);
  const stand: [number, number, number] = [out.at[0] + .36 * MODEL_PER_METRE * body.scale * Math.cos(out.heading), chair.at[1],
    out.at[2] + .36 * MODEL_PER_METRE * body.scale * Math.sin(out.heading)];
  const officeCam = { w: 800, h: 800, scale: 400, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  for (const [character, legs] of [["custom/man", 1], ["custom/woman", -1]] as const) {
    const mesh = cityMesh();
    const custom = customLook({ id: worker.id, age: 36, character, appearance: { body: { legs, hips: legs, build: legs } } })!;
    const looks = mesh.looks = Object.assign(() => "person" as const, { character: () => character, custom: () => custom });
    const bytes = await untexturedBytes(character.replace("/", "-") + ".glb");
    const layer = new PersonLayer({ load: () => Promise.resolve(bytes), prepare: () => Promise.resolve() });
    await vi.waitFor(() => { expect(layer.ready(character)).toBe(true); });
    const samples: [number, number, number][][][] = [];
    for (let k = 0; k <= 64; k++) {
      const posed = chairSitPose({ id: worker.id, mode: "walk", at: [...body.at], heading: body.heading, scale: body.scale, posture: "seated",
        moving: false, rest: body.rest, sit: { settled: k / 64, stand: [...stand], facing: out.heading + Math.PI / 2, chair } });
      const frame = robotBodyFrame(officeCam, mesh, null, trafficInstances([posed], "modern", {}, undefined, looks), 64, worker.id, { tick: 2, idle: 50 });
      const part = frame.traffic!.find((p) => "character" in p && p.character);
      if (!part || !("character" in part)) throw Error("missing office worker");
      layer.begin();
      expect(layer.take({ ...part, shape: new Float32Array(0), deformation: null })).toBe(true);
      const drawn: Object3D[] = [];
      layer.emit(drawn, { gain: [1, 1, 1], glow: 0 });
      const holder = drawn.find((o) => o.type === "Group")!;
      const shoes = holder!.getObjectByName("shoes") as SkinnedMesh;
      const pos = shoes.geometry.getAttribute("position"), idx = shoes.geometry.getAttribute("skinIndex"), wt = shoes.geometry.getAttribute("skinWeight");
      const feet: [number, number, number][][] = [[], []], v = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        let best = 0;
        for (let j = 1; j < 4; j++) if (wt.getComponent(i, j) > wt.getComponent(i, best)) best = j;
        const side = shoes.skeleton.bones[idx.getComponent(i, best)]!.name.endsWith("R") ? 1 : 0;
        shoes.getVertexPosition(i, v).applyMatrix4(shoes.matrixWorld);
        feet[side]!.push([v.x / MODEL_PER_METRE, (v.y - FLOOR) / MODEL_PER_METRE, v.z / MODEL_PER_METRE]);
      }
      samples.push(feet);
    }
    let maxSlide = 0;
    for (let k = 1; k < samples.length; k++) for (const side of [0, 1]) {
      const grounded = samples[k - 1]![side]!.map((p, i) => [p, samples[k]![side]![i]!] as const).filter(([p, q]) => p[1] < .003 && q[1] < .003);
      if (grounded.length) maxSlide = Math.max(maxSlide, Math.min(...grounded.map(([p, q]) => Math.hypot(q[0] - p[0], q[2] - p[2]))));
    }
    expect(maxSlide).toBeLessThan(.02);
    layer.dispose();
  }
});
