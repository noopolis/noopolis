// Arm-driven pose-space correctives for one asset version. The custom man's jacket carries unnamed, numbered morph
// targets that hold its shoulder clear of the shirt where plain skinning folds it in; no shared contract describes
// them. This file holds the driver for exactly that build, found by a fingerprint of the targets' own numbers, so a
// model without them or with targets it does not know (an older cached copy, a later build) draws as plain skinning,
// as does any loader that knows nothing of this (the targets rest at weight 0, the jacket as authored).
// The driver: an upper arm's bone way in its clavicle's frame (its rest axis, toward the elbow, turned by the joint's
// local turn). A key pulls by exp(-(angle / width)^2); the rest way pulls too but has no shape; a target's weight is
// its pull over the sum of all pulls, or over 1 when that sum is under 1, so a pose far from every key fades to 0.
import { Vector3, type Bone, type BufferGeometry, type Mesh, type Object3D } from "three";
import customMan from "./characters/custom-man-correctives.json" with { type: "json" };

// A unit direction [x, y, z]; checkCorrectives holds it to three finite numbers.
type Way = readonly number[];
/** One asset version's driver: the mesh, its targets' fingerprint and each arm's keys (target by index). */
export interface CorrectiveSpec {
  mesh: string;
  version: string;
  width: number;
  // Upper arms only ("upperarm.L", "upperarm.R"); checkCorrectives rejects any other joint.
  drivers: readonly { joint: string; keys: readonly { way: Way; target: number }[] }[];
}

// characters/custom-man.glb's jacket: the fit's keys (each a unit direction and a target) and the version of the
// targets they were fitted to. The test beside this file fails when either changes without the other, and with
// NOOPOLIS_UPDATE_CORRECTIVES set it writes the file again from the fit and the packed model (correctivesJson).
export const knownCorrectives: readonly CorrectiveSpec[] = [customMan];

/** A spec as its file holds it: directions to six decimals, one key a line, so a regeneration is byte-identical. */
export function correctivesJson(spec: CorrectiveSpec): string {
  const round = (x: number) => Math.round(x * 1e6) / 1e6 || 0;
  const drivers = spec.drivers.map((d) => `    { "joint": ${JSON.stringify(d.joint)}, "keys": [\n${d.keys.map((k) =>
    `      { "way": ${JSON.stringify(k.way.map(round))}, "target": ${k.target} }`).join(",\n")}\n    ] }`);
  return `{\n  "mesh": ${JSON.stringify(spec.mesh)},\n  "version": ${JSON.stringify(spec.version)},\n  "width": ${round(spec.width)},\n` +
    `  "drivers": [\n${drivers.join(",\n")}\n  ]\n}\n`;
}

const elbow: Readonly<Record<string, string>> = { "upperarm.L": "lowerarm.L", "upperarm.R": "lowerarm.R" };
const bits = new Float32Array(1), word = new Uint32Array(bits.buffer);
const seen = new WeakMap<BufferGeometry, string>();

/** A geometry's morph targets as a version: their count and an FNV-1a hash of every position and normal delta's bits. */
export function targetFingerprint(geometry: BufferGeometry): string {
  const known = seen.get(geometry);
  if (known) return known;
  const targets = geometry.morphAttributes["position"] ?? [];
  let hash = 0x811c9dc5;
  for (const target of [...targets, ...geometry.morphAttributes["normal"] ?? []]) for (let i = 0; i < target.count; i++) for (let c = 0; c < 3; c++) {
    bits[0] = target.getComponent(i, c);
    hash = Math.imul(hash ^ word[0]!, 0x01000193) >>> 0;
  }
  const version = `${targets.length}:${hash.toString(16).padStart(8, "0")}`;
  seen.set(geometry, version);
  return version;
}

/** Throws unless the spec can drive a mesh with `targets` morph targets: a finite positive width, one driver for each
 * upper arm, unit directions and each target an index in range used once. */
export function checkCorrectives(spec: CorrectiveSpec, targets: number): void {
  const fail = (why: string): never => { throw new Error(`pose correctives for ${spec.mesh}: ${why}`); };
  if (!Number.isFinite(spec.width) || spec.width <= 0) fail("width " + spec.width);
  const used = new Set<number>(), joints = new Set<string>();
  for (const { joint } of spec.drivers) {
    if (!elbow[joint]) fail("joint " + joint);
    if (joints.has(joint)) fail(joint + " twice");
    joints.add(joint);
  }
  for (const joint of Object.keys(elbow)) if (!joints.has(joint)) fail("no driver for " + joint);
  for (const { joint, keys } of spec.drivers) {
    if (!keys.length) fail("no keys on " + joint);
    for (const { way, target } of keys) {
      if (way.length !== 3 || !way.every(Number.isFinite) || Math.abs(Math.hypot(...way) - 1) > 1e-3) fail("direction " + way.join(","));
      if (!Number.isInteger(target) || target < 0 || target >= targets) fail("target " + target);
      if (used.has(target)) fail("target " + target + " twice");
      used.add(target);
    }
  }
}

interface Driver { mesh: Mesh; bone: Bone; axis: Vector3; keys: { way: Vector3; target: number }[]; width: number }
/** A character's correctives, bound to its meshes and bones. */
export type PoseCorrectives = readonly Driver[];

/** The correctives of every mesh under `scene` whose targets match a known version; `bones` by contract name. */
export function poseCorrectives(scene: Object3D, bones: ReadonlyMap<string, Bone>, specs = knownCorrectives): PoseCorrectives {
  const out: Driver[] = [];
  scene.traverse((node) => {
    if (!("isMesh" in node && node.isMesh)) return;
    const mesh = node as Mesh, count = mesh.morphTargetInfluences?.length ?? 0;
    if (!count || !specs.some((s) => s.mesh === mesh.name)) return;
    const version = targetFingerprint(mesh.geometry), spec = specs.find((s) => s.mesh === mesh.name && s.version === version);
    if (!spec) return;
    checkCorrectives(spec, count);
    for (const { joint, keys } of spec.drivers) {
      const bone = bones.get(joint), child = bones.get(elbow[joint]!);
      if (!bone || !child) throw new Error("pose correctives: no joint " + joint);
      out.push({ mesh, bone, axis: child.position.clone().normalize(), width: spec.width,
        keys: keys.map(({ way, target }) => ({ way: new Vector3(...way), target })) });
    }
  });
  return out;
}

const now = new Vector3();
/** Sets each corrective's weight from its joint's turn this frame. */
export function driveCorrectives(correctives: PoseCorrectives): void {
  for (const { mesh, bone, axis, keys, width } of correctives) {
    const influences = mesh.morphTargetInfluences!;
    now.copy(axis).applyQuaternion(bone.quaternion);
    const pull = (way: Vector3): number => Math.exp(-((Math.acos(Math.min(1, Math.max(-1, way.dot(now)))) / width) ** 2));
    const pulls = keys.map((key) => pull(key.way)), total = Math.max(1, pull(axis) + pulls.reduce((a, b) => a + b, 0));
    keys.forEach((key, i) => { influences[key.target] = pulls[i]! / total; });
  }
}
