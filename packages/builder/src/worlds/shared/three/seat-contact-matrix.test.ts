import { CITY_UNIT, customLook, type Person } from "@noopolis/model";
import { Quaternion, SkinnedMesh, Vector3, type Object3D } from "three";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera, FLOOR, interiorMesh, MODEL_PER_METRE, robotSeatHeight, sofaMeasures, trafficPoint, type RestTag } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { fitTransitStandIn } from "./cabin-riders.ts";
import { cityMesh } from "./city-mesh.ts";
import { untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances, type TrafficInstance } from "./traffic-models.ts";
import { bindFleetPart, loadVehicleFile, vehicleAsset } from "./vehicle-assets.ts";
import { fleetPassengerSeats, vehicleFrame } from "./vehicle-frame.ts";

beforeAll(async () => {
  await Promise.all([
    preloadBodyModels(["far", "people-mid", "people-near"]), preloadInteriorKit(),
    loadVehicleFile("sbahn-br481-near"), loadVehicleFile("sbahn-br481-far"), loadVehicleFile("sedan-near"),
  ]);
});
afterEach(() => pinQuality(null));

const unit = 1 / CITY_UNIT;
const lighting = { gain: [1, 1, 1] as const, glow: 0 };
const simpleCam = { w: 800, h: 800, scale: 540, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
const wideCam = eyeCamera([0, 2 * unit, 16 * unit], 0, .05, 50, 1280, 720);

interface ShoeMetric { heelMm: number; toeMm: number; pitchDeg: number }
interface HandMetric { maxCutMm: number; cutPart: string; lapGapMm: number | null }

function measureShoes(holder: Object3D, floorY: number, metre: number): [ShoeMetric, ShoeMetric] {
  const shoes = holder.getObjectByName("shoes") as SkinnedMesh;
  const pos = shoes.geometry.getAttribute("position"), idx = shoes.geometry.getAttribute("skinIndex"), wt = shoes.geometry.getAttribute("skinWeight");
  const boneNames = shoes.skeleton.bones.map((b) => b.name);
  const footBones = [holder.getObjectByName("footL"), holder.getObjectByName("footR")];
  const out: ShoeMetric[] = [];
  for (let side = 0; side < 2; side++) {
    const fb = footBones[side], fp = new Vector3(), fq = new Quaternion();
    if (fb) { fb.getWorldPosition(fp); fb.getWorldQuaternion(fq); }
    const fwd = new Vector3(0, 0, 1).applyQuaternion(fq).setY(0);
    if (fwd.lengthSq() < 1e-6) fwd.set(1, 0, 0); else fwd.normalize();
    const pts: { along: number; h: number }[] = [], v = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      let best = 0;
      for (let j = 1; j < 4; j++) if (wt.getComponent(i, j) > wt.getComponent(i, best)) best = j;
      if ((boneNames[idx.getComponent(i, best)]?.endsWith("R") ? 1 : 0) !== side) continue;
      shoes.getVertexPosition(i, v).applyMatrix4(shoes.matrixWorld);
      pts.push({ along: v.clone().sub(fp).dot(fwd) / metre, h: (v.y - floorY) / metre });
    }
    const minA = Math.min(...pts.map((p) => p.along)), maxA = Math.max(...pts.map((p) => p.along)), span = maxA - minA || .25;
    const hPts = pts.filter((p) => p.along <= minA + span * .35), tPts = pts.filter((p) => p.along >= maxA - span * .35);
    const hp = hPts.reduce((a, b) => (b.h < a.h ? b : a)), tp = tPts.reduce((a, b) => (b.h < a.h ? b : a));
    const pitchDeg = Math.atan2(hp.h - tp.h, Math.max(.05, tp.along - hp.along)) * 180 / Math.PI;
    out.push({ heelMm: +(hp.h * 1000).toFixed(1), toeMm: +(tp.h * 1000).toFixed(1), pitchDeg: +pitchDeg.toFixed(1) });
  }
  return [out[0]!, out[1]!];
}

function measureHands(holder: Object3D, metre: number, checkLap: boolean, allLap = false): HandMetric {
  type Tri = readonly [number, number, number, number, number, number, number, number, number, number, number, number, number, number];
  const garments: { name: string; minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; tris: Tri[] }[] = [];
  const fingers: { p: Vector3; side: number }[] = [], v = new Vector3();
  const thighL = holder.getObjectByName("thighL") ?? holder.getObjectByName("thigh.L");
  const hipY = thighL ? thighL.getWorldPosition(new Vector3()).y / metre : Infinity;
  const fingerSide = new Map<string, number>();
  for (const [s, wn] of [[1, "wristL"], [-1, "wristR"]] as const) {
    holder.getObjectByName(wn)?.traverse((b) => { if (/^finger\d+$/.test(b.name)) fingerSide.set(b.name, s); });
  }
  holder.traverseVisible((n) => {
    if (!(n instanceof SkinnedMesh)) return;
    if (/^(trousers|jacket|top|coat|skirt|dress)$/i.test(n.name)) {
      const sp = n.geometry.getAttribute("position"), gi = n.geometry.getAttribute("skinIndex"), gw = n.geometry.getAttribute("skinWeight");
      const gbones = n.skeleton.bones.map((b) => b.name), pts = new Float32Array(sp.count * 3), cuff = new Int8Array(sp.count);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < sp.count; i++) {
        n.getVertexPosition(i, v).applyMatrix4(n.matrixWorld);
        const x = v.x / metre, y = v.y / metre, z = v.z / metre;
        pts[i * 3] = x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = z;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        let top = 0;
        for (let j = 1; j < 4; j++) if (gw.getComponent(i, j) > gw.getComponent(i, top)) top = j;
        const bn = gbones[gi.getComponent(i, top)] ?? "";
        if (/^(lowerarm|twist|wrist)\.?L$/.test(bn)) cuff[i] = 1;
        else if (/^(lowerarm|twist|wrist)\.?R$/.test(bn)) cuff[i] = -1;
      }
      const index = n.geometry.index, count = index ? index.count : sp.count, tris: Tri[] = [];
      for (let t = 0; t < count; t += 3) {
        const i0 = index ? index.getX(t) : t, i1 = index ? index.getX(t + 1) : t + 1, i2 = index ? index.getX(t + 2) : t + 2;
        const a = i0 * 3, b = i1 * 3, c = i2 * 3;
        const ax = pts[a]!, ay = pts[a + 1]!, az = pts[a + 2]!, bx = pts[b]!, by = pts[b + 1]!, bz = pts[b + 2]!, cx = pts[c]!, cy = pts[c + 1]!, cz = pts[c + 2]!;
        const cs = cuff[i0]! && cuff[i0] === cuff[i1] && cuff[i0] === cuff[i2] ? cuff[i0]! : 0;
        tris.push([ax, ay, az, bx, by, bz, cx, cy, cz, Math.min(ax, bx, cx), Math.max(ax, bx, cx), Math.min(az, bz, cz), Math.max(az, bz, cz), cs]);
      }
      garments.push({ name: n.name, minX, maxX, minY, maxY, minZ, maxZ, tris });
    }
    if (n.name === "Exposed") {
      const sp = n.geometry.getAttribute("position"), idx = n.geometry.getAttribute("skinIndex"), wt = n.geometry.getAttribute("skinWeight");
      const bones = n.skeleton.bones.map((b) => b.name);
      for (let i = 0; i < sp.count; i++) {
        let best = 0;
        for (let j = 1; j < 4; j++) if (wt.getComponent(i, j) > wt.getComponent(i, best)) best = j;
        const bn = bones[idx.getComponent(i, best)] ?? "";
        if (/^finger/.test(bn)) {
          n.getVertexPosition(i, v).applyMatrix4(n.matrixWorld);
          fingers.push({ p: v.clone().divideScalar(metre), side: fingerSide.get(bn) ?? 0 });
        }
      }
    }
  });
  let maxCutMm = 0, cutPart = "none", minGapMm = Infinity;
  for (const g of garments) {
    for (const { p, side } of fingers) {
      if (p.x < g.minX || p.x > g.maxX || p.z < g.minZ || p.z > g.maxZ) continue;
      if (!checkLap && (p.y < g.minY || p.y > g.maxY)) continue;
      let upHits = 0, dnHits = 0, nearUp = Infinity, nearDn = Infinity;
      for (const [ax, ay, az, bx, by, bz, cx, cy, cz, tx0, tx1, tz0, tz1, cs] of g.tris) {
        if ((cs && cs === side) || p.x < tx0 || p.x > tx1 || p.z < tz0 || p.z > tz1) continue;
        const d = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
        if (Math.abs(d) < 1e-10) continue;
        const u = ((p.x - ax) * (cz - az) - (p.z - az) * (cx - ax)) / d;
        const w = ((bx - ax) * (p.z - az) - (bz - az) * (p.x - ax)) / d;
        if (u < 0 || w < 0 || u + w > 1) continue;
        const y = ay + u * (by - ay) + w * (cy - ay);
        if (y >= p.y) { upHits++; if (y - p.y < nearUp) nearUp = y - p.y; }
        else { dnHits++; if (p.y - y < nearDn) nearDn = p.y - y; }
      }
      if (upHits % 2 === 1 && dnHits % 2 === 1) {
        const depth = Math.min(nearUp, nearDn) * 1000;
        if (depth > maxCutMm) { maxCutMm = depth; cutPart = g.name; }
      } else if (checkLap && (allLap || p.y <= hipY + .18) && dnHits > 0 && dnHits % 2 === 0) {
        minGapMm = Math.min(minGapMm, nearDn * 1000);
      }
    }
  }
  return { maxCutMm: +maxCutMm.toFixed(1), cutPart, lapGapMm: Number.isFinite(minGapMm) ? +minGapMm.toFixed(1) : null };
}

type BodySpec = { label: string; character: string; legs?: number; build?: number; layers?: ("jacket" | "hat")[] };
const bodies: readonly BodySpec[] = [
  { label: "man-short-tee", character: "custom/man", legs: -1, build: -1, layers: [] },
  { label: "man-typ-jacket", character: "custom/man", legs: 0, build: 0, layers: ["jacket"] },
  { label: "man-heavy-jacket", character: "custom/man", legs: 1, build: 1, layers: ["jacket"] },
  { label: "woman-short-tee", character: "custom/woman", legs: -1, build: -1, layers: [] },
  { label: "woman-typ-jacket", character: "custom/woman", legs: 0, build: 0, layers: ["jacket"] },
  { label: "woman-heavy-jacket", character: "custom/woman", legs: 1, build: 1, layers: ["jacket"] },
  { label: "almagro-mara", character: "almagro/mara" },
  { label: "almagro-diego", character: "almagro/diego" },
  { label: "almagro-ines", character: "almagro/ines" },
  { label: "almagro-julian", character: "almagro/julian" },
  { label: "almagro-child", character: "almagro/child" },
];

type SeatKind = "train" | "office" | "sofa" | "bench" | "car" | "parliament";

it("seats every body and coat cleanly across train, office chair, sofa, bench, car and parliament", async () => {
  pinQuality("high");
  const id = "matrix-rider";
  const worker: Person = { id, name: "Rider", role: "Member", teamIds: ["t"], tools: [], traits: [], story: "", goal: "", instructions: "", runtime: { name: "picoclaw" } };
  const officeBody = interiorMesh({ id: "off", kind: "org", use: "office", unitSites: [], plan: { floors: [[{ type: "office", name: "O", people: [worker] }]] } }, 0).mesh.robotBodies[0]!;
  const parlBody = interiorMesh({ id: "parl", kind: "org", use: "assembly", unitSites: [], plan: { floors: [[{ type: "assembly", name: "P", people: [worker] }]] } }, 0).mesh.robotBodies[0]!;
  const cab = bindFleetPart(Object.assign(cityMesh(), { radius: 10 }), { name: "sbahn-br481", section: "cab", unit: 1 });
  const bytesCache = new Map<string, Uint8Array>();
  const faults: string[] = [], rows: string[] = [];

  for (const spec of bodies) {
    if (!bytesCache.has(spec.character)) bytesCache.set(spec.character, await untexturedBytes(spec.character.replace("/", "-") + ".glb"));
    const custom = spec.character.startsWith("custom/")
      ? customLook({ id, age: 36, character: spec.character, appearance: {
        body: { legs: spec.legs ?? 0, hips: spec.build ?? 0, build: spec.build ?? 0, waist: spec.build ?? 0, chest: spec.build ?? 0, shoulders: spec.build ?? 0 },
        wear: { layers: spec.layers ?? [] },
      } }) : undefined;
    const looks = Object.assign(() => "person" as const, { character: () => spec.character, custom: () => custom });
    const mesh = cityMesh();
    mesh.looks = looks;
    const layer = new PersonLayer({ load: () => Promise.resolve(bytesCache.get(spec.character)!), prepare: () => Promise.resolve() });
    await vi.waitFor(() => { expect(layer.ready(spec.character)).toBe(true); });

    const seats: readonly SeatKind[] = ["train", "office", "sofa", "bench", "car", "parliament"];
    for (const kind of seats) {
      let traffic: readonly BodyTraffic[] | undefined, floorY = FLOOR, metre = MODEL_PER_METRE, checkShoes = true, checkLap = false;
      if (kind === "train") {
        const car: TrafficInstance = { id: "car", mode: "train", model: "train", at: [0, 0, 0], heading: 0, turn: [1, 0], scale: unit, step: 0, ink: [1, 1, 1], mesh: cab,
          fleet: { index: 0, count: 1, looks, pose: { mode: "rail", railSeats: [null, id] } } };
        traffic = vehicleFrame([car], wideCam);
        floorY = 1 * unit; metre = unit; checkLap = true;
      } else if (kind === "office" || kind === "parliament") {
        const b = kind === "office" ? officeBody : parlBody;
        traffic = trafficInstances([{ id, mode: "walk", at: [...b.at], heading: b.heading, scale: b.scale, posture: "seated", moving: false, rest: b.rest }], "modern", {}, undefined, looks);
      } else if (kind === "sofa") {
        const seatY = FLOOR + .42 * MODEL_PER_METRE;
        const rest: RestTag = { kind: "sofa", armrest: 1, ...sofaMeasures, floor: .42 * MODEL_PER_METRE };
        traffic = trafficInstances([{ id, mode: "walk", at: [0, seatY - robotSeatHeight * officeBody.scale, 0], heading: 0, scale: officeBody.scale, posture: "seated", moving: false, rest }], "modern", {}, undefined, looks);
        checkLap = true;
      } else if (kind === "bench") {
        const seatY = FLOOR + .45 * MODEL_PER_METRE;
        const rest: RestTag = { kind: "chair", floor: .45 * MODEL_PER_METRE };
        traffic = trafficInstances([{ id, mode: "walk", at: [0, seatY - robotSeatHeight * officeBody.scale, 0], heading: 0, scale: officeBody.scale, posture: "seated", moving: false, rest }], "modern", {}, undefined, looks);
        checkLap = true;
      } else {
        const drive = trafficInstances([{ id: "veh-car", mode: "drive", at: [0, 0, 0], heading: 0, scale: unit, driver: id, moving: true }], "modern", {}, undefined, looks);
        traffic = vehicleFrame(drive, wideCam);
        floorY = 0; metre = unit; checkShoes = false;
      }
      const frame = robotBodyFrame(simpleCam, mesh, null, traffic, 64, id, { tick: 2, idle: 10 });
      const part = frame.traffic?.find((p) => "character" in p && p.character);
      if (!part || !("character" in part)) throw Error(`missing part for ${spec.label} on ${kind}`);
      layer.begin();
      expect(layer.take({ ...part, shape: new Float32Array(0), deformation: null })).toBe(true);
      const drawn: Object3D[] = [];
      layer.emit(drawn, lighting);
      const holder = drawn.find((o) => o.type === "Group")!;
      holder.updateMatrixWorld(true);

      const shoes = checkShoes ? measureShoes(holder, floorY, metre) : null;
      const held = part.character?.held;
      const checkUnheldLap = checkLap && !held?.[0] && !held?.[1];
      const hands = measureHands(holder, metre, checkUnheldLap, kind === "train");
      const worstShoe = shoes ? (shoes[0].heelMm >= shoes[1].heelMm ? shoes[0] : shoes[1]) : null;
      if (worstShoe) {
        const grounded = Math.abs(worstShoe.heelMm) <= 5 && Math.abs(worstShoe.toeMm) <= 5;
        const levelHang = worstShoe.heelMm >= -5 && worstShoe.toeMm >= -5 && Math.abs(worstShoe.heelMm - worstShoe.toeMm) <= 5 && Math.abs(worstShoe.pitchDeg) <= 3;
        if (!grounded && !levelHang) faults.push(`${spec.label} @ ${kind}: shoe heel=${worstShoe.heelMm}mm toe=${worstShoe.toeMm}mm pitch=${worstShoe.pitchDeg}deg`);
      }
      if (hands.maxCutMm > 0) faults.push(`${spec.label} @ ${kind}: hand cuts ${hands.cutPart} by ${hands.maxCutMm}mm`);
      if (checkUnheldLap && hands.lapGapMm !== null && hands.lapGapMm > 5) faults.push(`${spec.label} @ ${kind}: lap hand floats ${hands.lapGapMm}mm above cloth`);
      rows.push(`${spec.label.padEnd(18)} ${kind.padEnd(10)} heel=${worstShoe ? worstShoe.heelMm.toFixed(1) : "n/a"}mm toe=${worstShoe ? worstShoe.toeMm.toFixed(1) : "n/a"}mm pitch=${worstShoe ? worstShoe.pitchDeg.toFixed(1) : "n/a"}deg cut=${hands.maxCutMm}mm(${hands.cutPart}) lap=${hands.lapGapMm ?? "n/a"}mm`);

      if (kind === "train") {
        // Check BR 481 cab backrest, cushion, wall and bulkhead clearance for every body and coat.
        const [seat] = fleetPassengerSeats({ mode: "rail", railSeats: [null, id] }, 0, 1, cab);
        const [sx, , sz] = [seat!.along, 1, seat!.cross];
        const v = new Vector3();
        let minBack = Infinity, minCush = Infinity, minBulk = Infinity, minWall = Infinity;
        holder.traverseVisible((n) => {
          if (!(n instanceof SkinnedMesh) || /^(Hair|Eyes|Teeth|Tongue|Cornea|Lid|Brows)/.test(n.name)) return;
          const sp = n.geometry.getAttribute("position");
          for (let i = 0; i < sp.count; i++) {
            n.getVertexPosition(i, v).applyMatrix4(n.matrixWorld);
            const x = v.x / unit - sx, y = v.y / unit - 1, z = v.z / unit - sz;
            const box = (cx: number, cy: number, cz: number, dx: number, dy: number, dz: number) =>
              Math.max(Math.abs(x - cx) - dx, Math.abs(y - cy) - dy, Math.abs(z - cz) - dz);
            minBack = Math.min(minBack, box(-.198, .705, 0, .045, .26, .215));
            minCush = Math.min(minCush, box(0, .405, 0, .21, .055, .215));
            if (y < .515) minBulk = Math.min(minBulk, 7.8 - sx - x);
            minWall = Math.min(minWall, 1.486 - Math.abs(z + sz));
          }
        });
        if (minBack < -.002) faults.push(`${spec.label} @ train: back cut ${(minBack * 1000).toFixed(1)}mm`);
        if (minCush < -.002) {
          let worstPart = "", worstPt = "";
          holder.traverseVisible((n) => {
            if (!(n instanceof SkinnedMesh) || /^(Hair|Eyes|Teeth|Tongue|Cornea|Lid|Brows)/.test(n.name)) return;
            const sp = n.geometry.getAttribute("position");
            for (let i = 0; i < sp.count; i++) {
              n.getVertexPosition(i, v).applyMatrix4(n.matrixWorld);
              const x = v.x / unit - sx, y = v.y / unit - 1, z = v.z / unit - sz;
              const d = Math.max(Math.abs(x) - .21, Math.abs(y - .405) - .055, Math.abs(z) - .215);
              if (d < minCush + .0002) { worstPart = n.name; worstPt = `(${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)})`; }
            }
          });
          faults.push(`${spec.label} @ train: cushion cut ${(minCush * 1000).toFixed(1)}mm [${worstPart} ${worstPt}]`);
        }
        if (minBulk < -.002) faults.push(`${spec.label} @ train: bulkhead cut ${(minBulk * 1000).toFixed(1)}mm`);
        if (minWall < -.002) faults.push(`${spec.label} @ train: wall cut ${(minWall * 1000).toFixed(1)}mm`);
      }
    }
    layer.dispose();
  }

  // Fallback robot (armoured) and procedural coated person (ingrid-braun) on BR 481 S7/S3.
  const asset = vehicleAsset({ name: "sbahn-br481", section: "cab", unit: 1 }, true)!;
  expect(asset.seats.length).toBeGreaterThan(2);
  for (const [kind, riderId] of [["robot", "bot-0"], ["person", "ingrid-braun"]] as const) {
    const looks = () => kind;
    const mesh = cityMesh(); mesh.looks = looks;
    const pose = { id: "s7", mode: "rail" as const, vehicleModel: "sbahn-br481", railSeats: [null, riderId] };
    const [seat] = fleetPassengerSeats(pose, 0, 1, cab);
    const car: TrafficInstance = { id: "car", mode: "train", model: "train", at: [0, 0, 0], heading: 0, turn: [1, 0], scale: unit, step: 0, ink: [1, 1, 1], mesh: cab,
      fleet: { index: 0, count: 1, looks, pose } };
    const [v] = vehicleFrame([car], wideCam)!;
    const walking = unit / MODEL_PER_METRE, sx = seat!.along, sz = seat!.cross;
    const stand: [number, number, number] = [(sx + .34) * unit, 1 * unit, sz * unit];
    const seatAt: [number, number, number] = [sx * unit, seat!.level * unit - robotSeatHeight * walking, sz * unit];
    const rest: RestTag = { kind: "transit", floor: (seat!.level - 1) * unit, back: .15 * unit, front: .21 * unit, armrest: sz < 0 ? -1 : 1 };
    let minBack = Infinity, minCush = Infinity, minBulk = Infinity, minWall = Infinity, minY = Infinity, seatedMinY = Infinity, pts = 0;
    let seatedMinX = Infinity, seatedMaxX = -Infinity, firstSitHipMinX = Infinity, firstSitHipMaxX = -Infinity;
    const why = { back: "", cush: "", bulk: "", wall: "", floor: "" };
    const samples: Array<{ tag: string; traffic: readonly BodyTraffic[] }> = [{ tag: "seated", traffic: [v!] }];
    for (const rising of [false, true]) {
      for (let k = 0; k <= 20; k++) {
        const u = k / 20;
        const poseSit = u > 0
          ? { id: riderId, mode: "walk" as const, at: seatAt, heading: 0, scale: walking, posture: "seated" as const, moving: false, rest, sit: { settled: u, stand, facing: 0, rising } }
          : { id: riderId, mode: "walk" as const, at: stand, heading: 0, scale: walking, moving: false, rest };
        samples.push({ tag: `${rising ? "rise" : "sit"}=${u.toFixed(2)}`, traffic: trafficInstances([poseSit], "modern", {}, undefined, looks) });
      }
    }
    // Ingrid's first sitting frame (settled=0.95) must share the settled seat X (no 11 cm forward jump off cushion).
    if (kind === "person") {
      const firstSit = samples.find((s) => s.tag === "sit=0.95")!.traffic[0]!;
      expect(Math.abs(firstSit.at[0]! / unit - sx)).toBeLessThan(.005);
    }
    for (const { tag, traffic } of samples) {
      const frame = robotBodyFrame(simpleCam, mesh, null, traffic, 64, riderId, { tick: 2, idle: 50 });
      for (const p of frame.traffic!.filter((q) => q.id === riderId)) {
        const checkPt = (pt: readonly number[]): void => {
          pts++;
          const w = trafficPoint(pt, p);
          const x = w[0]! / unit - sx, y = w[1]! / unit - 1, z = w[2]! / unit - sz;
          const box = (cx: number, cy: number, cz: number, dx: number, dy: number, dz: number) =>
            Math.max(Math.abs(x - cx) - dx, Math.abs(y - cy) - dy, Math.abs(z - cz) - dz);
          const db = box(-.198, kind === "robot" ? .98 : .705, 0, .045, kind === "robot" ? .54 : .26, .215), dc = box(0, .405, 0, .21, .055, .215);
          const dk = y < .515 ? 7.8 - sx - x : Infinity, dw = 1.486 - Math.abs(z + sz);
          if (db < minBack) { minBack = db; why.back = tag; }
          if (dc < minCush) { minCush = dc; why.cush = tag; }
          if (dk < minBulk) { minBulk = dk; why.bulk = tag; }
          if (dw < minWall) { minWall = dw; why.wall = tag; }
          if (tag !== "sit=0.00" && tag !== "rise=0.00" && y < minY) { minY = y; why.floor = tag; }
          if (tag === "seated") {
            if (y < seatedMinY) seatedMinY = y;
            if (x < seatedMinX) seatedMinX = x;
            if (x > seatedMaxX) seatedMaxX = x;
          }
          if (tag === "sit=0.95" && y >= .44 && y <= .66 && x > -.22) {
            if (x < firstSitHipMinX) firstSitHipMinX = x;
            if (x > firstSitHipMaxX) firstSitHipMaxX = x;
          }
        };
        if (p.mesh.vertices.length) {
          for (let i = 0; i < p.mesh.vertices.length; i += 6) checkPt([p.mesh.vertices[i]!, p.mesh.vertices[i + 1]!, p.mesh.vertices[i + 2]!]);
        } else {
          for (const face of p.mesh.faces) for (const pt of face.points) checkPt(pt);
        }
      }
    }
    expect(pts).toBeGreaterThan(10000);
    const backLimit = kind === "robot" ? -.002 : -.015;
    if (minBack < backLimit) faults.push(`fallback-${kind} @ s7: back cut ${(minBack * 1000).toFixed(1)}mm [${why.back}]`);
    if (minCush < -.002) faults.push(`fallback-${kind} @ s7: cushion cut ${(minCush * 1000).toFixed(1)}mm [${why.cush}]`);
    if (minBulk < -.002) faults.push(`fallback-${kind} @ s7: bulkhead cut ${(minBulk * 1000).toFixed(1)}mm [${why.bulk}]`);
    if (minWall < -.002) faults.push(`fallback-${kind} @ s7: wall cut ${(minWall * 1000).toFixed(1)}mm [${why.wall}]`);
    if (minY < -.003) faults.push(`fallback-${kind} @ s7: floor cut ${(minY * 1000).toFixed(1)}mm [${why.floor}]`);
    // Catch floating or sinking over cushion/floor (+10 cm seat height mutation fails both robot and person).
    if (kind === "robot" && (seatedMinY < .455 || seatedMinY > .495)) {
      faults.push(`fallback-robot @ s7: seated base y=${(seatedMinY * 1000).toFixed(1)}mm (expect 455..495mm on 460mm cushion)`);
    }
    if (kind === "person" && (seatedMinY < -.003 || seatedMinY > .06)) {
      faults.push(`fallback-person @ s7: seated sole y=${(seatedMinY * 1000).toFixed(1)}mm (expect -3..60mm on floor)`);
    }
    if (kind === "robot" && (seatedMinX > .05 || seatedMaxX < .10)) {
      faults.push(`fallback-robot @ s7: slid off cushion x=[${(seatedMinX * 1000).toFixed(1)}, ${(seatedMaxX * 1000).toFixed(1)}]mm`);
    }
    if (kind === "person") {
      const onCush = Math.max(0, Math.min(firstSitHipMaxX, .21) - Math.max(firstSitHipMinX, -.21)) / Math.max(.01, firstSitHipMaxX - firstSitHipMinX);
      if (onCush < .6) faults.push(`fallback-person @ s3 first sit: only ${(onCush * 100).toFixed(1)}% of thigh/seat on cushion`);
    }
  }
  // Wide fallback robot near the side wall: catches wallRoom regressions (+13 cm mutation pushes 115 mm into the wall).
  const wideBot = cityMesh();
  wideBot.box(0, .35, 0, .24, .7, 1.04, "#888");
  const wallSeatZ = 1.069 * unit;
  const wideFit = fitTransitStandIn([wideBot], unit, .46 * unit, .15 * unit, 1, [0, .46 * unit - robotSeatHeight * unit, wallSeatZ], [1, 0]);
  const wideMaxZ = wideFit.at[2] / unit + .52 * wideFit.scale / unit;
  if (wideMaxZ > 1.486) faults.push(`fallback-robot wide wall cut: maxZ=${(wideMaxZ * 1000).toFixed(1)}mm > 1486mm`);

  if (process.env.MATRIX_REPORT) console.log(rows.join("\n"));
  expect(rows.length).toBe(bodies.length * 6);
  expect(faults).toEqual([]);
}, 120000);
