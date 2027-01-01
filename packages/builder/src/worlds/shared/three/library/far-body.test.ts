// The body of a dozen triangles against the smallest one it stands in for: what each covers and how light, how much skin and
// hair and how much arm it shows, with the pictures of the file and seen as the card draws them.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { FAR_CORNERS, FAR_GROWN, withFar } from "./far-body.ts";
import { sizeOf } from "./figure.ts";
import { loadPeopleFile } from "./files-node.ts";
import { BONES, FRAMES_ACROSS, MOTION_WIDTH, readPeople, SHAPE_WIDTH, type LibraryPerson, type PeopleData, type Range } from "./pack.ts";

interface Level { readonly w: number; readonly h: number; readonly px: Uint8Array }
interface Basis { initializeBasis(): void; KTX2File: new (bytes: Uint8Array) => { startTranscoding(): number; getLevels(): number; getImageLevelInfo(level: number, layer: number, face: number): { origWidth: number; origHeight: number };
  getImageTranscodedSizeInBytes(level: number, layer: number, face: number, format: number): number; transcodeImage(out: Uint8Array, level: number, layer: number, face: number, format: number, flags: number, a: number, b: number): number; close(): void; delete(): void } }
/** Every size of a packed picture, red green blue alpha. */
function unpack(basis: Basis, bytes: Uint8Array): Level[] {
  const RGBA = 13, file = new basis.KTX2File(bytes);
  file.startTranscoding();
  const all = Array.from({ length: file.getLevels() }, (_, l): Level => {
    const { origWidth: w, origHeight: h } = file.getImageLevelInfo(l, 0, 0), px = new Uint8Array(file.getImageTranscodedSizeInBytes(l, 0, 0, RGBA));
    expect(file.transcodeImage(px, l, 0, 0, RGBA, 0, -1, -1)).toBeTruthy();
    return { w, h, px };
  });
  file.close(); file.delete();
  return all;
}
let before: PeopleData, romans: PeopleData, picture: Level[], zones: Level[];
beforeAll(async () => {
  before = await readPeople((await loadPeopleFile("romans"))!); romans = withFar(before);
  const from = createRequire(import.meta.url), file = from.resolve("three/examples/jsm/libs/basis/basis_transcoder.js");
  const basis = await (new Function("require", "__dirname", "__filename", readFileSync(file, "utf8") + "\nreturn BASIS;")(from, dirname(file), file) as (o: object) => Promise<Basis>)({ wasmBinary: readFileSync(file.replace(/js$/, "wasm")) });
  basis.initializeBasis(); picture = unpack(basis, romans.picture); zones = unpack(basis, romans.zones);
});

type V = readonly [number, number, number];
/** Where a bone holds a place in a frame (shader.ts `posed`). */
function heldBy({ motion }: PeopleData, frame: number, joint: number, [px, py, pz]: V): V {
  const at = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + ((frame % FRAMES_ACROSS) * BONES + joint) * 8, n = (i: number): number => motion[at + i]!, long = Math.hypot(n(0), n(1), n(2), n(3));
  const [x, y, z, w] = [n(0) / long, n(1) / long, n(2) / long, n(3) / long], a = y * pz - z * py + w * px, b = z * px - x * pz + w * py, c = x * py - y * px + w * pz, t = (i: number): number => n(4 + i) / 32767 * 4;
  return [px + 2 * (y * c - z * b) + t(0), py + 2 * (z * a - x * c) + t(1), pz + 2 * (x * b - y * a) + t(2)];
}
const isArm = (joint: number): boolean => joint >= 11 && joint < 30 || joint >= 37 && joint < 56;
interface Corner { readonly at: V; readonly arm: number; readonly u: number; readonly v: number }
function posed(data: PeopleData, [first, count]: Range, frame: number): Corner[] {
  const { shape, span } = data;
  return Array.from({ length: count }, (_, i) => {
    const a = (first + i) * 8, rest = [shape[a]! & 65535, shape[a]! >>> 16, shape[a + 1]! & 65535].map((v) => v / 65535 * span[1] + span[0]) as unknown as V, at: [number, number, number] = [0, 0, 0];
    let arm = 0;
    for (let k = 0; k < 4; k++) {
      const joint = shape[a + 3]! >>> 8 * k & 255, w = (shape[a + 4]! >>> 8 * k & 255) / 255;
      if (!w) continue;
      heldBy(data, frame, joint, rest).forEach((v, d) => { at[d]! += w * v; });
      if (isArm(joint)) arm += w;
    }
    return { at, arm, u: (shape[a + 2]! & 65535) / 65535, v: (shape[a + 2]! >>> 16) / 65535 };
  });
}
/** A cell of 4 cm, and what a pixel shows of somebody 2.5 of them tall on a screen with two dots a pixel. */
const CELL = .04, WIDE = 56, HIGH = 60, DOT = .35;
const linear = (v: number): number => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
type Sums = [cover: number, light: number, skin: number, arm: number];
/** What a body shows from a side: cells covered, their light, how much is skin or hair, and how much is arm. */
function shows(corners: readonly Corner[], size: number, around: number, above: number): Sums {
  const deep = new Float32Array(WIDE * HIGH).fill(-Infinity), cells = [0, 1, 2].map(() => new Float32Array(WIDE * HIGH)), [c, s, cu, su] = [Math.cos(around), Math.sin(around), Math.cos(above), Math.sin(above)];
  const flat = corners.map(({ at: [x, y, z] }): V => { const near = x * s + z * c; return [(x * c - z * s) * size / CELL + WIDE / 2, (y * cu - near * su) * size / CELL + 10, y * su + near * cu]; });
  for (let t = 0; t < corners.length; t += 3) {
    const [a, b, d] = [flat[t]!, flat[t + 1]!, flat[t + 2]!], [A, B, D] = [corners[t]!, corners[t + 1]!, corners[t + 2]!], area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
    if (!area) continue;
    // The size of the picture the card takes for a triangle this small (shader.ts: .7 sharper).
    const { w: wide, h: high } = picture[0]!, texels = Math.abs(((B.u - A.u) * (D.v - A.v) - (D.u - A.u) * (B.v - A.v)) / area) * wide * high, level = Math.max(0, Math.round(Math.log2(Math.max(1e-6, Math.sqrt(texels) * DOT / CELL)) - .7));
    const read = (from: readonly Level[], u: number, v: number): Uint8Array => { const l = from[Math.min(from.length - 1, level)]!, k = (Math.min(l.h - 1, Math.floor(v * l.h)) * l.w + Math.min(l.w - 1, Math.floor(u * l.w))) * 4; return l.px.subarray(k, k + 4); };
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))); y <= Math.min(HIGH - 1, Math.max(a[1], b[1], d[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))); x <= Math.min(WIDE - 1, Math.max(a[0], b[0], d[0])); x++) {
      const v = ((x + .5 - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y + .5 - a[1])) / area, w = ((b[0] - a[0]) * (y + .5 - a[1]) - (x + .5 - a[0]) * (b[1] - a[1])) / area, u = 1 - v - w, k = y * WIDE + x, z = a[2] * u + b[2] * v + d[2] * w;
      if (u < 0 || v < 0 || w < 0 || z <= deep[k]!) continue;
      const mix = (part: "u" | "v" | "arm"): number => A[part] * u + B[part] * v + D[part] * w, ink = read(picture, mix("u"), mix("v"));
      deep[k] = z; cells[0]![k] = .3 * linear(ink[0]! / 255) + .6 * linear(ink[1]! / 255) + .1 * linear(ink[2]! / 255);
      cells[1]![k] = Math.max(read(zones, mix("u"), mix("v"))[0]! / 255, ink[3]! / 127.5 - 1, 0); cells[2]![k] = mix("arm");
    }
  }
  return [deep.filter((z) => z > -Infinity).length, ...cells.map((all) => all.reduce((x, y) => x + y, 0))] as Sums;
}
/** An act of a seat, a frame of it, whether it is sat, and which part of a stand does it when calm, after a bout and wild (colosseum-mood.ts). */
type Pose = readonly [act: string, frame: number, sits: number, ...shares: number[]];
const POSES: readonly Pose[] = [["sit", 0, 1, .68, .2, .08], ["lean", 5, 1, .17, .1, .1], ["clap", 4, 1, .08, .33, .2], ["raise", 7, 1, .025, .12, .22], ["up", 4, 0, .035, .11, .2], ["upclap", 4, 0, .01, .14, .2]];
/** What the far body shows against the smallest one, over everybody given, eight sides and the poses, each with its share. */
function against(persons: readonly LibraryPerson[], poses: readonly Pose[], share: (p: Pose) => number = () => 1): Sums {
  const sums = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (const pose of poses) for (const p of persons) [3, 4].forEach((level, n) => {
    const [act, frame, sits] = pose, corners = posed(romans, sizeOf(p, level as 3 | 4, sits), p.clips[act]![0] + frame);
    for (let side = 0; side < 8; side++) shows(corners, level === 4 ? FAR_GROWN : 1, side * Math.PI / 4 + .1, .64).forEach((v, k) => { sums[n]![k]! += v * share(pose); });
  });
  return sums[1]!.map((v, k) => v / sums[0]![k]!) as Sums;
}

describe("the body of a dozen triangles", () => {
  it("is there for every Roman, standing and seated, behind shapes that stay as they were", () => {
    expect(romans.persons.every(({ far }) => far?.every(([, count]) => count === FAR_CORNERS))).toBe(true);
    const bytes = ({ shape }: PeopleData): Buffer => Buffer.from(shape.buffer, shape.byteOffset, before.corners * 32);
    expect(bytes(romans).equals(bytes(before))).toBe(true);
    expect(romans.persons.map(({ levels, seats }) => [levels, seats])).toEqual(before.persons.map(({ levels, seats }) => [levels, seats]));
    expect(romans.shape.length % (SHAPE_WIDTH * 4)).toBe(0); expect(romans.shape.byteLength - before.shape.byteLength, "bytes on the card").toBeLessThan(150_000);
    for (const { far, levels, seats } of romans.persons) far!.forEach(([first], sits) => {
      const [from, count] = (sits ? seats! : levels)[3], corners = new Set(Array.from({ length: count }, (_, i) => romans.shape.subarray((from + i) * 8, (from + i + 1) * 8).join()));
      for (let i = 0; i < FAR_CORNERS; i++) expect(corners.has(romans.shape.subarray((first + i) * 8, (first + i + 1) * 8).join())).toBe(true);
    });
  });
  it.each(POSES.map((pose) => ({ act: pose[0], pose })))("shows each motion with the same cover, light, skin, hair and arms: $act", ({ pose }) => {
    const [cover, light, skin, arm] = against(romans.persons, [pose]);
    expect(Math.abs(cover - 1), `cover ${cover}`).toBeLessThan(.08); expect(Math.abs(light - 1), `light ${light}`).toBeLessThan(.08);
    expect(Math.abs(skin - 1), `skin and hair ${skin}`).toBeLessThan(.1); expect(Math.abs(arm - 1), `arms ${arm}`).toBeLessThan(.1);
  });
  it.each([["calm", 3], ["after a bout", 4], ["wild", 5]] as const)("leaves the light of a whole stand as it was: %s", (_mood, at) => {
    const [, light] = against(romans.persons, POSES, (pose) => pose[at] as number);
    expect(Math.abs(light - 1), `light ${light}`).toBeLessThan(.03);
  });
  it("lifts the arms of each of them", () => {
    for (const p of romans.persons) expect(against([p], POSES.slice(3, 4))[3], p.id).toBeGreaterThan(.6);
  });
});
