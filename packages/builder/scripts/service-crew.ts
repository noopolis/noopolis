// Fit the finished street library's sitting motion once, in metres relative to the cushion.
// Store colours with the geometry so a passing vehicle never asks for a crowd texture.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Matrix3, Matrix4, Quaternion, Vector3 } from "three";
import { MeshoptSimplifier } from "meshoptimizer";
import { BONES, readNear, readPeople, type NearBody, type PeopleData } from "../src/worlds/shared/three/library/pack.ts";
import { carRider } from "../src/worlds/shared/three/car-riders.ts";

const directory = process.argv[2]!;
const source = (key: string) => readFileSync(new URL("../src/worlds/shared/three/library/files/" + key + ".bin", import.meta.url));

function image(file: string) {
  const dds = readFileSync(join(directory, file + "_RGBA32.dds"));
  const width = dds.readUInt32LE(16), height = dds.readUInt32LE(12);
  if (dds.readUInt32LE(128) !== 28) throw new Error("Expected RGBA8");
  return (u: number, v: number) => {
    const at = 148 + (Math.min(height - 1, Math.floor(v * height)) * width + Math.min(width - 1, Math.floor(u * width))) * 4;
    return Array.from(dds.subarray(at, at + 4), c => c / 255);
  };
}

function cloth(body: NearBody, uniform: boolean) {
  writeFileSync(join(directory, "coat.ktx2"), body.picture);
  writeFileSync(join(directory, "zones.ktx2"), body.zones);
  execFileSync("basisu", ["-export_dds", "RGBA32", "coat.ktx2", "zones.ktx2", "-no_multithreading"], { cwd: directory });
  const picture = image("coat"), zones = image("zones");
  return (i: number) => {
    const u = body.uv[i * 2]! / 65535, v = body.uv[i * 2 + 1]! / 65535;
    const c = picture(u, v), [, top, bottom] = zones(u, v);
    const dye = uniform ? Math.min(1, top! + bottom!) : 0;
    const luminance = .299 * c[0]! + .587 * c[1]! + .114 * c[2]!;
    return [...[37, 50, 79].map((n, k) => Math.min(1, (1 - dye) * c[k]! + dye * luminance * n / 67)), 1];
  };
}

function transform(data: PeopleData, frame: number, joint: number): Matrix4 {
  const at = (frame * BONES + joint) * 8;
  const q = new Quaternion().fromArray(data.motion, at).normalize();
  return new Matrix4().makeRotationFromQuaternion(q).setPosition(new Vector3().fromArray(data.motion, at + 4).multiplyScalar(4 / 32767));
}

// The point that two consecutive bones share stays put in both frames. Solve across
// several poses so a straight elbow in any one frame does not lose its axis.
function pivot(poses: Matrix4[][], parent: number, child: number): Vector3 {
  const lhs = new Matrix3().multiplyScalar(0), rhs = new Vector3();
  for (const pose of poses) {
    const a = pose[parent]!, b = pose[child]!;
    const diff = new Matrix3().setFromMatrix4(a);
    const other = new Matrix3().setFromMatrix4(b);
    diff.elements.forEach((v, k) => { diff.elements[k] = v - other.elements[k]!; });
    const transpose = diff.clone().transpose();
    rhs.add(new Vector3().setFromMatrixPosition(b).sub(new Vector3().setFromMatrixPosition(a)).applyMatrix3(transpose));
    const product = transpose.multiply(diff);
    product.elements.forEach((v, k) => { lhs.elements[k] = lhs.elements[k]! + v; });
  }
  return rhs.applyMatrix3(lhs.invert()).applyMatrix4(poses[0]![child]!);
}

function frames(data: PeopleData, id: string) {
  const { clips } = data.persons.find(p => p.id === id)!;
  const starts = [clips["sit"]![0], ...Object.values(clips).flatMap(([start, count]) => [start, start + Math.floor(count / 3)])];
  return starts.map(n => data.joints.map((_, j) => transform(data, n, j)));
}

function poseBody(body: NearBody, pose: Matrix4[], seat: number) {
  const points: number[][] = [];
  for (let k = 0; k < body.places.length; k += 4) {
    const rest = new Vector3().fromArray(body.places, k).multiplyScalar(body.span[1] / 65535).addScalar(body.span[0]);
    const placed = new Vector3();
    for (let j = k; j < k + 4; j++) if (body.weights[j]) {
      placed.addScaledVector(rest.clone().applyMatrix4(pose[body.joints[j]! & 127]!), body.weights[j]! / 255);
    }
    points.push([placed.z, placed.y - seat, -placed.x]);
  }
  return points;
}

function drive(data: PeopleData, poses: Matrix4[][], patrol: boolean, size: number, scale: number) {
  const pose = poses[0]!.map(m => m.clone());
  const controls = carRider(patrol ? "suv-compact-b" : "van-delivery-a", "driver")!;
  const joint = (name: string) => data.joints.indexOf(name);
  for (const [i, side] of ["L", "R"].entries()) {
    const upper = joint("upperarm" + side), lower = joint("lowerarm" + side);
    const wrist = joint("wrist" + side), end = joint(side === "L" ? "clavicleR" : "neck01");
    const shoulder = pivot(poses, upper - 1, upper), elbow = pivot(poses, upper, lower), hand = pivot(poses, wrist - 1, wrist);
    const [x, y, z] = controls.arms[i]!.end, [a, b, c] = controls.pelvis;
    const target = new Vector3(c - z, y - b, x - a).multiplyScalar(scale / size).add(new Vector3(0, .45, .05));
    // Bend below and just outside the rim. Keep both bone lengths through the turn.
    const u = elbow.distanceTo(shoulder), v = elbow.distanceTo(hand);
    const line = target.clone().sub(shoulder), reach = Math.min(line.length(), u + v - .001);
    line.normalize();
    const along = (u * u - v * v + reach * reach) / (2 * reach);
    const down = new Vector3(i ? -.32 : .32, -1, 0).addScaledVector(line, -line.dot(new Vector3(i ? -.32 : .32, -1, 0))).normalize();
    const bend = shoulder.clone().addScaledVector(line, along).addScaledVector(down, Math.sqrt(Math.max(0, u * u - along * along)));
    const swing = (from: Vector3, to: Vector3, start: Vector3, stop: Vector3) => {
      const q = new Quaternion().setFromUnitVectors(to.clone().sub(from).normalize(), stop.clone().sub(start).normalize());
      return new Matrix4().makeRotationFromQuaternion(q).setPosition(start.clone().sub(from.clone().applyQuaternion(q)));
    };
    const arm = swing(shoulder, elbow, shoulder, bend), forearm = swing(elbow, hand, bend, target);
    for (let j = upper; j < end; j++) pose[j]!.premultiply(j === upper ? arm : forearm);
  }
  return pose;
}

function bake(data: PeopleData, body: NearBody, id: string, patrol: boolean, scale: number, driver: boolean, close: boolean) {
  const poses = frames(data, id), size = patrol ? .829 : .967;
  const pose = driver ? drive(data, poses, patrol, size, scale) : poses[0]!;
  const points = poseBody(body, pose, .45).map(([x, y, z]) => [(x! - .05) * size, y! * size, z! * size]);
  const paint = cloth(body, patrol);
  const [triangles] = MeshoptSimplifier.simplify(Uint32Array.from(body.index.subarray(0, body.solid)),
    Float32Array.from(points.flat()), 3, (close ? 3600 : 1250) * 3, .025);
  const used = new Map<number, number>();
  for (const i of triangles) if (!used.has(i)) used.set(i, used.size);
  const faces: number[][] = [];
  for (let i = 0; i < triangles.length; i += 3) faces.push([0, 1, 2].map(k => used.get(triangles[i + k]!)!));
  return ["crew", [...used.keys()].map(i => points[i]), [...used.keys()].map(paint), faces];
}

const data = await readPeople(source("people"));
await MeshoptSimplifier.ready;
const vehicle = process.argv[3]!, patrol = vehicle === "berlin-police", tow = vehicle === "flatbed";
const people = patrol ? ["security-1", "worker-blue"] : tow ? ["worker-orange", "worker-yellow"] : ["worker-blue", "worker-orange"];
const seats = [];
for (const [i, id] of people.entries()) {
  const body = await readNear(source(id));
  seats.push(["seat" + i, [bake(data, body, id, patrol, patrol ? 1 : tow ? 1.10 : 1.08, !i, process.argv[4] === "close")]]);
}
writeFileSync(join(directory, "crew.json"), JSON.stringify(seats));
