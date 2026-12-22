// A character's soles and seated support: measured on each wearer's own skinned meshes at rest so
// the rig (person-glb-rig.ts) grounds level feet and clears backrests without dipping into cushions.
import { Matrix4, Quaternion, SkinnedMesh, Vector3, type Bone, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute, type Object3D } from "three";

const band = .03, kept = 192;

type Attribute = BufferAttribute | InterleavedBufferAttribute;
interface Riders { index: Attribute; weight: Attribute; versions: readonly [number, number]; slots: ReadonlyMap<number, readonly number[]> }
const riders = new WeakMap<BufferGeometry, Riders>();

export function ridersOf(geometry: BufferGeometry): ReadonlyMap<number, readonly number[]> {
  const index = geometry.getAttribute("skinIndex"), weight = geometry.getAttribute("skinWeight");
  if (!index || !weight) return new Map();
  const had = riders.get(geometry), versions = [version(index), version(weight)] as const;
  if (had && had.index === index && had.weight === weight && had.versions[0] === versions[0] && had.versions[1] === versions[1]) return had.slots;
  const slots = new Map<number, number[]>();
  for (let i = 0; i < index.count; i++) {
    let top = 0;
    for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, top)) top = k;
    const slot = index.getComponent(i, top), list = slots.get(slot);
    if (list) list.push(i);
    else slots.set(slot, [i]);
  }
  riders.set(geometry, { index, weight, versions, slots });
  return slots;
}
const version = (a: Attribute): number => "version" in a ? a.version : a.data.version;

export function shown(node: Object3D, scene: Object3D): boolean {
  for (let at: Object3D | null = node; at && at !== scene; at = at.parent) if (!at.visible) return false;
  return true;
}

/** Each foot's sole or hand's points at rest on this wearer, relative to its joint (`ankles`, scene frame). */
export function personSoles(scene: Object3D, feet: readonly Bone[], ankles: readonly Vector3[], within = band, limit = kept): Vector3[][] {
  scene.updateMatrixWorld(true);
  const inverse = new Matrix4().copy(scene.matrixWorld).invert(), all = feet.map((): Vector3[] => []), owner = new Map<Bone, number>();
  feet.forEach((foot, f) => foot.traverse((node) => { if ("isBone" in node && node.isBone) owner.set(node as Bone, f); }));
  scene.traverse((node) => {
    if (!(node instanceof SkinnedMesh) || !shown(node, scene)) return;
    const world = new Matrix4().multiplyMatrices(inverse, node.matrixWorld);
    for (const [slot, vertices] of ridersOf(node.geometry)) {
      const f = owner.get(node.skeleton.bones[slot]!);
      if (f !== undefined) for (const i of vertices) all[f]!.push(node.getVertexPosition(i, new Vector3()).applyMatrix4(world));
    }
  });
  return all.map((points, i) => {
    const low = points.reduce((m, p) => Math.min(m, p.y), Infinity);
    const sole = points.filter((p) => p.y <= low + within).sort((a, b) => a.y - b.y), step = Math.max(1, sole.length / limit);
    return Array.from({ length: Math.min(sole.length, limit) }, (_, k) => sole[Math.floor(k * step)]!.clone().sub(ankles[i]!));
  });
}

/** Measures the built-in heel-to-toe slope (radians, positive when heel sits above toe) of a rest sole cloud. */
export function solePitch(sole: readonly Vector3[]): number {
  if (sole.length < 4) return 0;
  let minZ = Infinity, maxZ = -Infinity;
  for (const p of sole) { if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z; }
  const span = maxZ - minZ;
  if (span < .06) return 0;
  let heelY = Infinity, heelZ = minZ, toeY = Infinity, toeZ = maxZ;
  for (const p of sole) {
    if (p.z <= minZ + span * .35 && p.y < heelY) { heelY = p.y; heelZ = p.z; }
    if (p.z >= maxZ - span * .35 && p.y < toeY) { toeY = p.y; toeZ = p.z; }
  }
  if (!Number.isFinite(heelY) || !Number.isFinite(toeY) || toeZ - heelZ < .04) return 0;
  return Math.atan2(heelY - toeY, toeZ - heelZ);
}

const resting = .6, maxSlope = .51;
const lowerBody = /^(trousers|skirt|dress|Exposed|Skin)$/i;

interface Support { depth: number; lap: number; back: number; pelvisSeat: boolean }
export interface SeatSupport extends Support { third: number; twoThirds: number; sloped: number; scene: Object3D }

/** Where this wearer's seat and backrest surfaces lie under load. Measured once per fit. */
export function seatSupport(scene: Object3D, thighs: readonly Bone[], shins: readonly Bone[], hip: Vector3,
  seated: (side: number, slope: number) => readonly [Quaternion, Quaternion]): SeatSupport {
  const sample = (slope: number) => personSitDepth(scene, thighs, shins, hip, (i) => seated(i, slope));
  return { ...sample(0), third: sample(maxSlope / 3).depth, twoThirds: sample(maxSlope * 2 / 3).depth,
    sloped: sample(maxSlope).depth, scene };
}

function personSitDepth(scene: Object3D, thighs: readonly Bone[], shins: readonly Bone[], hip: Vector3,
  seated: (side: number) => readonly [Quaternion, Quaternion]): Support {
  const saved = [...thighs, ...shins].map((b) => b.quaternion.clone());
  thighs.forEach((b, i) => {
    const [thigh, shin] = seated(i);
    b.quaternion.copy(thigh);
    shins[i]!.quaternion.copy(thigh).invert().multiply(shin);
  });
  const thigh = shins[0]!.position.clone().applyQuaternion(thighs[0]!.quaternion).z;
  scene.updateMatrixWorld(true);
  const inverse = new Matrix4().copy(scene.matrixWorld).invert(), p = new Vector3();
  let low = Infinity, high = -Infinity, back = 0, pelvisSeat = false;
  scene.traverse((node) => {
    if (!(node instanceof SkinnedMesh) || !shown(node, scene)) return;
    const world = new Matrix4().multiplyMatrices(inverse, node.matrixWorld);
    const torso = !/^(Hair|Eyes|Teeth|Tongue|Cornea|Lid|Brows|shoes|hat)$/i.test(node.name);
    if (torso) {
      const count = node.geometry.getAttribute("position").count;
      for (let i = 0; i < count; i++) {
        node.getVertexPosition(i, p).applyMatrix4(world);
        if (p.y > hip.y - .06 && p.y < hip.y + .54 && Math.abs(p.x) < .28) back = Math.max(back, hip.z - p.z);
      }
    }
    if (!lowerBody.test(node.name)) return;
    for (const [slot, vertices] of ridersOf(node.geometry)) {
      const attached = node.skeleton.bones[slot]!;
      const leg = thighs.includes(attached);
      if (!leg && !(node.name === "trousers" && thighs.some((b) => b.parent === attached))) continue;
      for (const i of vertices) {
        node.getVertexPosition(i, p).applyMatrix4(world);
        const along = p.z - hip.z;
        if (along >= 0 && along <= resting * thigh && p.y < low) { low = p.y; pelvisSeat = !leg; }
        if (leg && along > resting * thigh && along <= thigh) high = Math.max(high, p.y);
      }
    }
  });
  [...thighs, ...shins].forEach((b, i) => b.quaternion.copy(saved[i]!));
  scene.updateMatrixWorld(true);
  return { pelvisSeat, depth: Number.isFinite(low) ? hip.y - low + .0013 : 0, lap: Number.isFinite(high) ? high - hip.y : 0, back };
}

const topThickness = .048, lapPivot = .25, deskEdge = .85;

/** Seat height and desk clearance are measured from the floor and seat respectively, in rig metres.
 * Solves the thigh slope so the knee reaches lowerLeg cleanly without cutting the cushion or leaving a toe gap. */
export function seatedFit(support: SeatSupport, thigh: number, height: number, lowerLeg: number, top: number): { depth: number; drop: number } {
  const { depth, lap, third, twoThirds, sloped } = support;
  const pivot = support.pelvisSeat ? 0 : lapPivot;
  const clearance = Math.max(0, (depth + lap + topThickness - top) / (deskEdge - pivot));
  const limit = maxSlope * thigh;
  const depthAt = (d: number): number => {
    if (!limit) return depth;
    if (d > limit) return sloped + pivot * (d - limit);
    const u = Math.max(0, d) / limit * 3;
    if (u < 1) return depth + (third - depth) * u;
    if (u < 2) return third + (twoThirds - third) * (u - 1);
    return twoThirds + (sloped - twoThirds) * (u - 2);
  };
  let lo = 0, hi = limit;
  if (height + depthAt(0) <= lowerLeg) hi = 0;
  else if (height + depthAt(limit) - limit >= lowerLeg) lo = limit;
  else {
    for (let step = 0; step < 12; step++) {
      const mid = (lo + hi) / 2;
      if (height + depthAt(mid) - mid > lowerLeg) lo = mid;
      else hi = mid;
    }
  }
  const drop = Math.min(thigh * maxSlope, Math.max((lo + hi) / 2, clearance));
  return { drop, depth: depthAt(drop) };
}
