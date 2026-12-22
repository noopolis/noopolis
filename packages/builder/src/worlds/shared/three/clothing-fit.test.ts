import { CITY_UNIT, customLook } from "@noopolis/model";
import { Ray, SkinnedMesh, Vector3, type Object3D } from "three";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera, FLOOR, MODEL_PER_METRE, robotSeatHeight, sofaMeasures, trafficPoint, type RestTag } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import type { BodyPart } from "./body-parts.ts";
import { cityMesh } from "./city-mesh.ts";
import { untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances, type TrafficInstance } from "./traffic-models.ts";
import { bindFleetPart, loadVehicleFile } from "./vehicle-assets.ts";
import { fleetPassengerSeats, vehicleFrame } from "./vehicle-frame.ts";
import type { WornLook } from "./worn-look.ts";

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

interface ClothSurf {
  name: string;
  verts: Vector3[];
  tris: [number, number, number][];
  regions: Uint8Array;
  min: Vector3;
  max: Vector3;
}

function boneMask(bn: string): number {
  if (/^clavicle.*L$/i.test(bn)) return 1 | 2;
  if (/^clavicle.*R$/i.test(bn)) return 1 | 4;
  if (/^upperarm.*L$/i.test(bn)) return 2;
  if (/^upperarm.*R$/i.test(bn)) return 4;
  if (/^(lowerarm|twist|wrist|finger).*L$/i.test(bn)) return 32;
  if (/^(lowerarm|twist|wrist|finger).*R$/i.test(bn)) return 64;
  if (/^(thigh|shin|foot).*L$/i.test(bn)) return 8;
  if (/^(thigh|shin|foot).*R$/i.test(bn)) return 16;
  return 1;
}

function boneSegments(mesh: SkinnedMesh, metre: number): Map<number, [Vector3, Vector3]> {
  const segs = new Map<number, [Vector3, Vector3]>(), bones = mesh.skeleton.bones;
  const byName = new Map<string, Vector3>();
  const pos = bones.map((b) => { const p = b.getWorldPosition(new Vector3()).divideScalar(metre); byName.set(b.name, p); return p; });
  const get = (n: string): Vector3 | undefined => byName.get(n) ?? byName.get(n.replace(".", ""));
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i]!, p = pos[i]!, s = b.name.endsWith("R") ? "R" : b.name.endsWith("L") ? "L" : "";
    if (/^(lowerarm|twist)/.test(b.name) && s) {
      const a = get("lowerarm." + s), c = get("wrist." + s);
      if (a && c) { segs.set(i, [a, c]); continue; }
    }
    const child = b.children.find((c) => "isBone" in c && c.isBone && !/^(chest|clavicle)/.test(c.name));
    if (child) segs.set(i, [p, child.getWorldPosition(new Vector3()).divideScalar(metre)]);
    else if (b.parent && "isBone" in b.parent && b.parent.isBone) segs.set(i, [b.parent.getWorldPosition(new Vector3()).divideScalar(metre), p]);
    else segs.set(i, [p, p.clone().add(new Vector3(0, .1, 0))]);
  }
  return segs;
}

function sampleGarment(mesh: SkinnedMesh, metre: number): ClothSurf {
  const sp = mesh.geometry.getAttribute("position"), idx = mesh.geometry.index;
  const si = mesh.geometry.getAttribute("skinIndex"), sw = mesh.geometry.getAttribute("skinWeight");
  const bones = mesh.skeleton.bones.map((b) => b.name);
  const verts: Vector3[] = [], v = new Vector3(), vMask = new Uint8Array(sp.count);
  const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < sp.count; i++) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).divideScalar(metre);
    verts.push(v.clone());
    min.min(v); max.max(v);
    let m = 0;
    for (let j = 0; j < 4; j++) if (sw.getComponent(i, j) > .1) m |= boneMask(bones[si.getComponent(i, j)] ?? "");
    vMask[i] = m || 1;
  }
  const count = idx ? idx.count : sp.count, tris: [number, number, number][] = [];
  const regions = new Uint8Array(count / 3);
  for (let t = 0; t < count; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    tris.push([a, b, c]);
    regions[t / 3] = vMask[a]! | vMask[b]! | vMask[c]!;
  }
  return { name: mesh.name, verts, tris, regions, min, max };
}

// Count active vertices of `inner` whose bone-radial ray hits an outer garment closer to the bone than the vertex
// (protruding > 1.5 mm strictly outside the outer surface of covering cloth).
function countPokeThrough(inner: SkinnedMesh, outers: readonly ClothSurf[], metre: number): { count: number; maxMm: number } {
  const sp = inner.geometry.getAttribute("position"), idx = inner.geometry.index;
  const active = new Set<number>();
  const triCount = idx ? idx.count : sp.count;
  for (let t = 0; t < triCount; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    if (a === b || b === c || c === a) continue;
    active.add(a); active.add(b); active.add(c);
  }
  const si = inner.geometry.getAttribute("skinIndex"), sw = inner.geometry.getAttribute("skinWeight");
  const bones = inner.skeleton.bones.map((b) => b.name), segs = boneSegments(inner, metre);
  const spineBone = inner.skeleton.bones.find((b) => b.name === "spine02")
    ?? inner.skeleton.bones.find((b) => b.name === "spine01")
    ?? inner.skeleton.bones.find((b) => b.name === "root");
  const spinePos = spineBone ? spineBone.getWorldPosition(new Vector3()).divideScalar(metre) : new Vector3();
  const v = new Vector3(), orig = new Vector3(), dir = new Vector3(), ab = new Vector3(), hit = new Vector3();
  let count = 0, maxMm = 0;
  for (const i of active) {
    let bestBone = 0, wristW = 0;
    for (let j = 0; j < 4; j++) {
      const w = sw.getComponent(i, j), bnJ = bones[si.getComponent(i, j)] ?? "";
      if (w > sw.getComponent(i, bestBone)) bestBone = j;
      if (/^(wrist|finger)/.test(bnJ)) wristW += w;
    }
    const bIdx = si.getComponent(i, bestBone), bn = bones[bIdx] ?? "";
    if (/^(head|eye|hair|finger|wrist)/.test(bn) || wristW > .35) continue;
    inner.getVertexPosition(i, v).applyMatrix4(inner.matrixWorld).divideScalar(metre);
    const seg = segs.get(bIdx);
    if (/^clavicle/.test(bn)) {
      orig.set(spinePos.x, v.y, spinePos.z);
    } else if (seg) {
      ab.subVectors(seg[1], seg[0]);
      const l2 = ab.lengthSq(), u = l2 > 1e-10 ? Math.max(0, Math.min(1, v.clone().sub(seg[0]).dot(ab) / l2)) : 0;
      orig.copy(seg[0]).addScaledVector(ab, u);
    } else orig.set(spinePos.x, v.y, spinePos.z);
    dir.subVectors(v, orig);
    const rSkin = dir.length();
    if (rSkin < .005) continue;
    dir.divideScalar(rSkin);
    const ray = new Ray(orig, dir), mask = boneMask(bn);
    let maxCloth = -Infinity;
    for (const c of outers) {
      if (v.y < c.min.y - .04 || v.y > c.max.y + .04) continue;
      for (let ti = 0; ti < c.tris.length; ti++) {
        if ((c.regions[ti]! & mask) === 0) continue;
        const [a, b, d] = c.tris[ti]!;
        if (!ray.intersectTriangle(c.verts[a]!, c.verts[b]!, c.verts[d]!, false, hit)) continue;
        const t = hit.distanceTo(orig);
        if (t > .005 && t <= rSkin + .05 && t > maxCloth) maxCloth = t;
      }
    }
    if (maxCloth > 0 && rSkin - maxCloth > .0015 && rSkin - maxCloth < .035) {
      count++;
      const mm = (rSkin - maxCloth) * 1000;
      if (mm > maxMm) maxMm = mm;
    }
  }
  return { count, maxMm: +maxMm.toFixed(1) };
}

function countCuffCapTris(mesh: SkinnedMesh, metre: number): number {
  const sp = mesh.geometry.getAttribute("position"), idx = mesh.geometry.index;
  const si = mesh.geometry.getAttribute("skinIndex"), sw = mesh.geometry.getAttribute("skinWeight");
  const bones = mesh.skeleton.bones.map((b) => b.name), segs = boneSegments(mesh, metre);
  const verts: Vector3[] = [], vBone = new Int32Array(sp.count), tmp = new Vector3();
  for (let i = 0; i < sp.count; i++) {
    mesh.getVertexPosition(i, tmp).applyMatrix4(mesh.matrixWorld).divideScalar(metre);
    verts.push(tmp.clone());
    let best = 0;
    for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, best)) best = j;
    vBone[i] = si.getComponent(i, best);
  }
  const proj = (p: Vector3, seg: [Vector3, Vector3], out: Vector3): Vector3 => {
    const ab = seg[1].clone().sub(seg[0]), l2 = ab.lengthSq();
    const u = l2 > 1e-10 ? Math.max(0, Math.min(1, p.clone().sub(seg[0]).dot(ab) / l2)) : 0;
    return out.copy(seg[0]).addScaledVector(ab, u);
  };
  const count = idx ? idx.count : sp.count, mid = new Vector3(), oa = new Vector3(), ob = new Vector3(), oc = new Vector3(), om = new Vector3();
  let bad = 0;
  for (let t = 0; t < count; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    if (a === b || b === c || c === a) continue;
    if (/^(lowerarm|twist)/.test(bones[vBone[a]!] ?? "") && /^(lowerarm|twist)/.test(bones[vBone[b]!] ?? "") && /^(lowerarm|twist)/.test(bones[vBone[c]!] ?? "")) {
      const seg = segs.get(vBone[a]!);
      if (!seg) continue;
      const va = verts[a]!, vb = verts[b]!, vc = verts[c]!;
      mid.copy(va).add(vb).add(vc).multiplyScalar(1 / 3);
      proj(va, seg, oa); proj(vb, seg, ob); proj(vc, seg, oc); proj(mid, seg, om);
      const meanR = (va.distanceTo(oa) + vb.distanceTo(ob) + vc.distanceTo(oc)) / 3;
      const maxEdge = Math.max(va.distanceTo(vb), vb.distanceTo(vc), vc.distanceTo(va));
      if (meanR > .025 && maxEdge > meanR * 1.45 && mid.distanceTo(om) < meanR * .45) bad++;
    }
  }
  return bad;
}

function countClampedSleeveVerts(mesh: SkinnedMesh): number {
  const sp = mesh.geometry.getAttribute("position"), v = new Vector3();
  const wrL = mesh.skeleton.bones.find((b) => /^wrist.*L$/i.test(b.name))?.getWorldPosition(new Vector3());
  const wrR = mesh.skeleton.bones.find((b) => /^wrist.*R$/i.test(b.name))?.getWorldPosition(new Vector3());
  if (!wrL || !wrR) return 0;
  let maxAbsX = 0;
  const xs = new Float32Array(sp.count);
  for (let i = 0; i < sp.count; i++) {
    mesh.getVertexPosition(i, v);
    xs[i] = Math.abs(v.x);
    if (xs[i]! > maxAbsX) maxAbsX = xs[i]!;
  }
  const wristX = Math.max(Math.abs(wrL.x - mesh.position.x), Math.abs(wrR.x - mesh.position.x));
  if (wristX <= maxAbsX + .03) return 0;
  let n = 0;
  for (let i = 0; i < xs.length; i++) if (Math.abs(xs[i]! - maxAbsX) < .004) n++;
  return n >= 12 ? n : 0;
}

function countWristWeightedSleeveVerts(mesh: SkinnedMesh): number {
  const si = mesh.geometry.getAttribute("skinIndex"), sw = mesh.geometry.getAttribute("skinWeight");
  const bones = mesh.skeleton.bones.map((b) => b.name);
  let bad = 0;
  for (let i = 0; i < si.count; i++) {
    for (let j = 0; j < 4; j++) {
      const w = sw.getComponent(i, j), bn = bones[si.getComponent(i, j)] ?? "";
      if (w > .05 && /^(wrist|finger)/.test(bn)) { bad++; break; }
    }
  }
  return bad;
}

type GlbSpec = { label: string; ch: string; build?: number; layers?: readonly ("jacket" | "hat")[] };
const glbSpecs: readonly GlbSpec[] = [
  { label: "julian", ch: "almagro/julian" },
  { label: "mara", ch: "almagro/mara" },
  { label: "diego", ch: "almagro/diego" },
  { label: "ines", ch: "almagro/ines" },
  { label: "child", ch: "almagro/child" },
  { label: "man-tee", ch: "custom/man", build: 0, layers: [] },
  { label: "man-jacket", ch: "custom/man", build: 1, layers: ["jacket"] },
  { label: "woman-tee", ch: "custom/woman", build: 0, layers: [] },
  { label: "woman-jacket", ch: "custom/woman", build: 1, layers: ["jacket"] },
];

it("keeps GLB body under cloth, sleeves clean of wrist weights, and clothes clear of seats across standing, walking and sitting", async () => {
  pinQuality("high");
  const cab = bindFleetPart(Object.assign(cityMesh(), { radius: 10 }), { name: "sbahn-br481", section: "cab", unit: 1 });
  const bytesCache = new Map<string, Uint8Array>();
  const faults: string[] = [];

  for (const spec of glbSpecs) {
    if (!bytesCache.has(spec.ch)) bytesCache.set(spec.ch, await untexturedBytes(spec.ch.replace("/", "-") + ".glb"));
    const custom = spec.ch.startsWith("custom/")
      ? customLook({ id: "cloth-check", age: 36, character: spec.ch, appearance: {
        body: { legs: spec.build ?? 0, hips: spec.build ?? 0, build: spec.build ?? 0, waist: spec.build ?? 0, chest: spec.build ?? 0, shoulders: spec.build ?? 0 },
        wear: { layers: [...(spec.layers ?? [])] },
      } }) : undefined;
    const looks = Object.assign(() => "person" as const, { character: () => spec.ch, custom: () => custom });
    const mesh = cityMesh(); mesh.looks = looks;
    const layer = new PersonLayer({ load: () => Promise.resolve(bytesCache.get(spec.ch)!), prepare: () => Promise.resolve() });
    await vi.waitFor(() => { expect(layer.ready(spec.ch)).toBe(true); });

    const poses: Array<{ name: string; metre: number; traffic: readonly import("./body-parts.ts").BodyTraffic[]; trainSeat?: { sx: number; sz: number } }> = [
      { name: "standing", metre: MODEL_PER_METRE, traffic: trafficInstances([{ id: "p", mode: "walk", at: [0, FLOOR, 0], heading: 0, scale, posture: "standing", moving: false }], "modern", {}, undefined, looks) },
      { name: "walking", metre: MODEL_PER_METRE, traffic: trafficInstances([{ id: "p", mode: "walk", at: [0, FLOOR, 0], heading: 0, scale, posture: "standing", moving: true, step: .35 }], "modern", {}, undefined, looks) },
      { name: "sofa-game", metre: MODEL_PER_METRE, traffic: trafficInstances([{ id: "p", mode: "walk", at: [0, FLOOR + .42 * MODEL_PER_METRE - robotSeatHeight * scale, 0], heading: 0, scale, posture: "seated", moving: false,
        rest: { kind: "sofa", armrest: 1, ...sofaMeasures, floor: .42 * MODEL_PER_METRE, act: "game" } as RestTag }], "modern", {}, undefined, looks) },
      { name: "desk", metre: MODEL_PER_METRE, traffic: trafficInstances([{ id: "p", mode: "walk", at: [0, FLOOR + .45 * MODEL_PER_METRE - robotSeatHeight * scale, 0], heading: 0, scale, posture: "seated", moving: false,
        rest: { kind: "desk", top: .26, floor: .45 * MODEL_PER_METRE } as RestTag }], "modern", {}, undefined, looks) },
    ];
    const trainId = "matrix-rider";
    const [seat] = fleetPassengerSeats({ mode: "rail", railSeats: [null, trainId] }, 0, 1, cab);
    const car: TrafficInstance = { id: "car", mode: "train", model: "train", at: [0, 0, 0], heading: 0, turn: [1, 0], scale: unit, step: 0, ink: [1, 1, 1], mesh: cab,
      fleet: { index: 0, count: 1, looks, pose: { mode: "rail", railSeats: [null, trainId] } } };
    poses.push({ name: "train", metre: unit, traffic: vehicleFrame([car], wideCam)!, trainSeat: { sx: seat!.along, sz: seat!.cross } });

    for (const p of poses) {
      const id = p.trainSeat ? trainId : "p";
      const frame = robotBodyFrame(simpleCam, mesh, null, p.traffic, 64, id, { tick: 2, idle: p.name === "train" ? 10 : 50 });
      const part = frame.traffic?.find((q): q is BodyPart => "character" in q && !!q.character);
      if (!part) throw Error(`missing part for ${spec.label} ${p.name}`);
      layer.begin();
      expect(layer.take({ ...part, shape: new Float32Array(0), deformation: null })).toBe(true);
      const drawn: Object3D[] = [];
      layer.emit(drawn, lighting);
      const holder = drawn.find((o) => o.type === "Group")!;
      holder.updateMatrixWorld(true);

      let exposed: SkinnedMesh | null = null, topMesh: SkinnedMesh | null = null, jacketMesh: SkinnedMesh | null = null;
      const clothes: ClothSurf[] = [];
      holder.traverseVisible((n) => {
        if (!(n instanceof SkinnedMesh)) return;
        if (n.name === "Exposed") exposed = n;
        if (n.name === "top") topMesh = n;
        if (n.name === "jacket") jacketMesh = n;
        if (/^(top|jacket|trousers|coat|skirt|dress)$/i.test(n.name)) clothes.push(sampleGarment(n, p.metre));
      });
      if (p.name === "standing") {
        if (topMesh) {
          const bad = countWristWeightedSleeveVerts(topMesh);
          if (bad > 0) faults.push(`${spec.label}: top has ${bad} wrist-weighted sleeve vertices`);
          const clamped = countClampedSleeveVerts(topMesh);
          if (clamped > 0) faults.push(`${spec.label}: top has ${clamped} X-clamped sleeve vertices`);
          const caps = countCuffCapTris(topMesh, p.metre);
          if (caps > 0) faults.push(`${spec.label}: top has ${caps} cross-arm cuff cap triangles`);
        }
        if (jacketMesh) {
          const bad = countWristWeightedSleeveVerts(jacketMesh);
          if (bad > 0) faults.push(`${spec.label}: jacket has ${bad} wrist-weighted sleeve vertices`);
        }
      }
      if (exposed) {
        const poke = countPokeThrough(exposed, clothes, p.metre);
        if (poke.count > 0) faults.push(`${spec.label} @ ${p.name}: ${poke.count} body vertices poke outside cloth (max ${poke.maxMm}mm)`);
      }
      if (p.trainSeat) {
        const { sx, sz } = p.trainSeat;
        let minBack = Infinity, minCush = Infinity;
        for (const c of clothes) for (const pt of c.verts) {
          const x = pt.x - sx, y = pt.y - 1, z = pt.z - sz;
          minBack = Math.min(minBack, Math.max(Math.abs(x + .198) - .045, Math.abs(y - .705) - .26, Math.abs(z) - .215));
          minCush = Math.min(minCush, Math.max(Math.abs(x) - .21, Math.abs(y - .405) - .055, Math.abs(z) - .215));
        }
        if (minBack < -.002) faults.push(`${spec.label} @ train: cloth cuts seat back by ${(minBack * 1000).toFixed(1)}mm`);
        if (minCush < -.002) faults.push(`${spec.label} @ train: cloth cuts seat cushion by ${(minCush * 1000).toFixed(1)}mm`);
      }
    }
    layer.dispose();
  }
  expect(faults).toEqual([]);
}, 120000);

it("keeps procedural coats draped on the seat, bags grounded clear of seat backs, and train coats persistent", () => {
  pinQuality("high");
  const cab = bindFleetPart(Object.assign(cityMesh(), { radius: 10 }), { name: "sbahn-br481", section: "cab", unit: 1 });
  const faults: string[] = [];

  // 1. Ingrid Braun on S3 train: coat and bag must NOT vanish between sitting down (settled=0.96) and seated (vehicleFrame).
  const id = "ingrid-braun";
  const looks = () => "person" as const;
  const mesh = cityMesh(); mesh.looks = looks;
  const pose = { id: "s3", mode: "rail" as const, vehicleModel: "sbahn-br481", railSeats: [null, id] };
  const [seat] = fleetPassengerSeats(pose, 0, 1, cab);
  const sx = seat!.along, sz = seat!.cross;
  const car: TrafficInstance = { id: "car", mode: "train", model: "train", at: [0, 0, 0], heading: 0, turn: [1, 0], scale: unit, step: 0, ink: [1, 1, 1], mesh: cab,
    fleet: { index: 0, count: 1, looks, pose } };
  const [v] = vehicleFrame([car], wideCam)!;
  const stand: [number, number, number] = [(sx + .34) * unit, 1 * unit, sz * unit];
  const seatAt: [number, number, number] = [sx * unit, seat!.level * unit - robotSeatHeight * scale, sz * unit];
  const rest: RestTag = { kind: "transit", floor: (seat!.level - 1) * unit, back: .15 * unit, front: .21 * unit, armrest: sz < 0 ? -1 : 1 };
  const tMid = trafficInstances([{ id, mode: "walk", at: seatAt, heading: 0, scale, posture: "seated", moving: false, rest, sit: { settled: .96, stand, facing: 0, rising: false } }], "modern", {}, undefined, looks);
  const fMid = robotBodyFrame(simpleCam, mesh, null, tMid, 64, id, { tick: 2, idle: 50 });
  const fSat = robotBodyFrame(simpleCam, mesh, null, [v!], 64, id, { tick: 2, idle: 50 });
  const midParts = fMid.traffic!.filter((q) => q.id === id);
  const satParts = fSat.traffic!.filter((q) => q.id === id);
  if (midParts.length !== satParts.length) {
    faults.push(`ingrid-braun @ S3: outfit changed on sit completion (${midParts.length} parts -> ${satParts.length} parts)`);
  }

  // Check every point of ingrid-braun seated in S3: no bag hanging behind backrest (x < -0.165) and no coat cutting cushion/backrest or rising into an angled lap flap.
  for (const [tag, parts] of [["S3-sit=0.96", midParts], ["S3-seated", satParts]] as const) {
    let minX = Infinity, minCush = Infinity, minBack = Infinity, maxCoatLapY = -Infinity;
    for (const [pi, p] of parts.entries()) {
      const check = (pt: readonly number[]): void => {
        const w = trafficPoint(pt, p);
        const x = w[0]! / unit - sx, y = w[1]! / unit - 1, z = w[2]! / unit - sz;
        if (x < minX) minX = x;
        minCush = Math.min(minCush, Math.max(Math.abs(x) - .21, Math.abs(y - .405) - .055, Math.abs(z) - .215));
        minBack = Math.min(minBack, Math.max(Math.abs(x + .198) - .045, Math.abs(y - .705) - .26, Math.abs(z) - .215));
        if (pi === 4 && x > .12 && y < .78 && y > maxCoatLapY) maxCoatLapY = y;
      };
      if (p.mesh.vertices.length) for (let i = 0; i < p.mesh.vertices.length; i += 6) check([p.mesh.vertices[i]!, p.mesh.vertices[i + 1]!, p.mesh.vertices[i + 2]!]);
      else for (const f of p.mesh.faces) for (const pt of f.points) check(pt);
    }
    if (minX < -.165) faults.push(`ingrid-braun @ ${tag}: bag or coat hangs behind seat back (minX=${(minX * 1000).toFixed(1)}mm)`);
    if (minBack < -.012) faults.push(`ingrid-braun @ ${tag}: cuts seat back by ${(minBack * 1000).toFixed(1)}mm`);
    if (minCush < -.004) faults.push(`ingrid-braun @ ${tag}: cuts seat cushion by ${(minCush * 1000).toFixed(1)}mm`);
    if (maxCoatLapY > .695) faults.push(`ingrid-braun @ ${tag}: coat lap flap rises too high (${(maxCoatLapY * 1000).toFixed(1)}mm)`);
  }

  // 2. Check all procedural outerwear/garment + bag combinations in standing and seated poses (not indoors putBy).
  const outfits: readonly { label: string; worn: WornLook }[] = [
    { label: "coat+bag", worn: { outer: "coat", carry: "bag" } },
    { label: "coat+basket", worn: { outer: "coat", carry: "basket" } },
    { label: "jacket+bag", worn: { outer: "jacket", carry: "bag" } },
    { label: "skirt+bag", worn: { legs: "skirt", carry: "bag" } },
    { label: "tunic+bag", worn: { top: "tunic", carry: "bag" } },
    { label: "raincoat", worn: { outer: "raincoat" } },
  ];
  for (const { label, worn } of outfits) {
    const seated = lookModel("person", "ingrid-braun", "seated", false, worn)!;
    const seatY = seated.close[0]!.skin!.rest.seat;
    for (const part of seated.close) {
      let minX = Infinity, minY = Infinity;
      const check = (x: number, y: number): void => { if (x < minX) minX = x; if (y < minY) minY = y; };
      if (part.vertices.length) for (let i = 0; i < part.vertices.length; i += 6) check(part.vertices[i]!, part.vertices[i + 1]!);
      else for (const f of part.faces) for (const pt of f.points) check(pt[0]!, pt[1]!);
      if (minX < -.165) faults.push(`procedural ${label} seated: part hangs behind seat back (minX=${(minX * 1000).toFixed(1)}mm, seatY=${(seatY * 1000).toFixed(1)}mm)`);
    }
  }
  expect(faults).toEqual([]);
});
