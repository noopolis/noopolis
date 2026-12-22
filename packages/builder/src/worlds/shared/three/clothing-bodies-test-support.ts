// Every committed character with each set of garments it can show, and the poses the live world gives them, posed by the
// live layer in plain Node. The list comes from the characters folder, so a new body is checked without an edit here.
import { readdir } from "node:fs/promises";
import { CITY_UNIT, customLook } from "@noopolis/model";
import { SkinnedMesh, Vector3, type Object3D } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { expect, vi } from "vitest";
import { bedMotion, FLOOR, MODEL_PER_METRE, robotSeatHeight, sofaMeasures, type RestTag } from "../layout/index.ts";
import type { BodyPart } from "./body-parts.ts";
import { cityMesh } from "./city-mesh.ts";
import { untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { fitPersonClothing } from "./person-glb-fit.ts";
import { glbJson, parsePersonGlb, personGlbInfo } from "./person-glb.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { rayCaster, type Tri } from "./person-glb-raycast.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

export interface Body { character: string; label: string; bytes: Uint8Array; layers?: readonly "jacket"[] }

const M = MODEL_PER_METRE, scale = 1 / CITY_UNIT / M;
const camera = { w: 800, h: 800, scale: 540, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
const lighting = { gain: [1, 1, 1] as const, glow: 0 };

export async function everyBody(): Promise<Body[]> {
  const files = (await readdir(new URL("characters/", import.meta.url))).filter((name) => name.endsWith(".glb")).sort();
  const bodies = await Promise.all(files.map(async (file): Promise<Body[]> => {
    const bytes = await untexturedBytes(file), label = file.replace(".glb", ""), character = label.replace("-", "/");
    const custom = personGlbInfo(glbJson(bytes)).customization;
    if (!custom) return [{ character, label, bytes }];
    const plain: Body = { character, label, bytes, layers: [] };
    return custom.optional.includes("jacket") ? [plain, { ...plain, label: label + " in a jacket", layers: ["jacket"] }] : [plain];
  }));
  return bodies.flat();
}

type Pose = Omit<Parameters<typeof trafficInstances>[0][number], "id" | "mode" | "at" | "heading" | "scale"> & { mode?: "walk" | "cycle"; y?: number };
const seat = (height: number, rest: object): Pose => ({ posture: "seated", moving: false, y: FLOOR + height * M - robotSeatHeight * scale, rest: { ...rest, floor: height * M } as RestTag });
const stand = (rest?: RestTag): Pose => ({ posture: "standing", moving: false, ...(rest && { rest }) });

export const everyPose: Readonly<Record<string, Pose>> = {
  stand: stand(),
  walk: { posture: "standing", moving: true, step: .35 },
  stairs: { posture: "standing", moving: true, step: .85, stride: 1.4 },
  cycle: { mode: "cycle", moving: true, step: .3 },
  sofa: seat(.42, { kind: "sofa", armrest: 1, ...sofaMeasures, act: "game" }),
  desk: seat(.45, { kind: "desk", top: .26 }),
  table: seat(.45, { kind: "table", top: .28 }),
  read: seat(.42, { kind: "sofa", armrest: 1, ...sofaMeasures, act: "read" }),
  train: seat(.46, { kind: "transit", back: .15 * M, front: .21 * M, armrest: 1 }),
  bench: seat(.45, { kind: "chair" }),
  bed: { posture: "sleeping", moving: false, bed: bedMotion({ edge: 0, id: "bed", width: .5, offset: 0, length: 1.2, height: .1 }, "p", 7 * 60) },
  cook: stand({ kind: "stove", top: .92, front: .26 } as RestTag),
  phone: stand({ kind: "stand", act: "call" } as RestTag),
  applaud: stand({ kind: "stand", act: "applaud" } as RestTag),
};

/** The live layer with one body loaded; `pose` returns the person as the layer draws it, for person `id`. */
export async function wearerOf(body: Body): Promise<{ layer: PersonLayer; pose: (name: string, id?: string) => Object3D }> {
  const custom = body.layers && customLook({ id: "id-check", age: 36, character: body.character, appearance: { wear: { layers: [...body.layers] } } });
  const looks = Object.assign(() => "person" as const, { character: () => body.character, custom: () => custom });
  const mesh = cityMesh(); mesh.looks = looks;
  const layer = new PersonLayer({ load: () => Promise.resolve(body.bytes), prepare: () => Promise.resolve() });
  await vi.waitFor(() => { expect(layer.ready(body.character)).toBe(true); }, 10000);
  return { layer, pose: (name, id = "p") => {
    const { y = FLOOR, ...how } = everyPose[name]!;
    const traffic = trafficInstances([{ id, mode: "walk", at: [0, y, 0], heading: 0, scale, ...how }], "modern", {}, undefined, looks);
    const part = robotBodyFrame(camera, mesh, null, traffic, 64, id, { tick: 2, idle: 50 }).traffic?.find((q): q is BodyPart => "character" in q && !!q.character);
    if (!part) throw Error(`no ${body.label} in pose ${name}`);
    layer.begin();
    expect(layer.take({ ...part, shape: new Float32Array(0), deformation: null })).toBe(true);
    const drawn: Object3D[] = [];
    layer.emit(drawn, lighting);
    const holder = drawn.find((o) => o.type === "Group")!;
    holder.updateMatrixWorld(true);
    return holder;
  } };
}

export const meshes = (scene: Object3D): Map<string, SkinnedMesh> => {
  const found = new Map<string, SkinnedMesh>();
  scene.updateMatrixWorld(true);
  scene.traverseVisible((node) => { if (node instanceof SkinnedMesh) { node.skeleton.update(); found.set(node.name, node); } });
  return found;
};
export const cornersOf = (mesh: SkinnedMesh): Vector3[] =>
  Array.from({ length: mesh.geometry.getAttribute("position").count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld));
export const facesOf = (mesh: SkinnedMesh): Tri[] => {
  const index = mesh.geometry.index!;
  return Array.from({ length: index.count / 3 }, (_, t): Tri => [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)]);
};
export const joints = (mesh: SkinnedMesh): Map<string, Vector3> => new Map(mesh.skeleton.bones.map((b) => [b.name.replace(".", ""), b.getWorldPosition(new Vector3())]));

/** A body as authored and as fitted, both at rest, with the garments `body` shows. */
export async function beforeAndAfter(body: Body): Promise<[Map<string, SkinnedMesh>, Map<string, SkinnedMesh>]> {
  const { scene } = await parsePersonGlb(body.bytes);
  const jacket = scene.getObjectByName("jacket");
  if (jacket && body.layers) jacket.visible = body.layers.includes("jacket");
  const fitted = clone(scene);
  fitPersonClothing(fitted);
  return [meshes(scene), meshes(fitted)];
}

/** Faces of a garment that hang on one arm, with the corners they use. */
export function armFaces(mesh: SkinnedMesh, side: string): Tri[] {
  const si = mesh.geometry.getAttribute("skinIndex"), sw = mesh.geometry.getAttribute("skinWeight");
  const on = mesh.skeleton.bones.map((b) => new RegExp(`^(upperarm|lowerarm|twist|wrist).*${side}$`).test(b.name));
  const arm = (i: number): boolean => [0, 1, 2, 3].reduce((w, j) => w + (on[si.getComponent(i, j)] ? sw.getComponent(i, j) : 0), 0) > .5;
  return facesOf(mesh).filter((face) => face.every(arm));
}

/** Whether a garment's sleeves got a new forearm. */
export const rebuilt = (before: SkinnedMesh, after: SkinnedMesh): boolean => armFaces(after, "L").some((face) => face[0] >= before.geometry.getAttribute("position").count);

/** Runs `measure` with the authored geometry on the same posed person. */
export function asAuthored<T>(holder: Object3D, authored: ReadonlyMap<string, SkinnedMesh>, measure: () => T): T {
  const worn = [...meshes(holder)].map(([name, mesh]) => ({ mesh, fitted: mesh.geometry, plain: authored.get(name)?.geometry ?? mesh.geometry }));
  for (const { mesh, plain } of worn) mesh.geometry = plain;
  const result = measure();
  for (const { mesh, fitted } of worn) mesh.geometry = fitted;
  return result;
}

const grid = Array.from({ length: 81 }, (_, k) => [Math.floor(k / 9), k % 9, 8 - Math.floor(k / 9) - (k % 9)].map((v) => v + .02)).filter((p) => p[2]! > 0);

/** Faces of the body's chest and upper arms that no cloth covers at rest: a neckline or a short sleeve leaves them bare. */
export function bareFaces(after: ReadonlyMap<string, SkinnedMesh>): Set<string> {
  const skin = after.get("Exposed")!, corners = cornersOf(skin), index = skin.geometry.getAttribute("skinIndex"), weight = skin.geometry.getAttribute("skinWeight");
  const trunk = skin.skeleton.bones.map((b) => /^(spine|clavicle|upperarm)/.test(b.name)), bare = new Set<string>();
  const cloth = [...after.values()].filter((m) => /^(top|jacket)$/.test(m.name)).map((m) => rayCaster(cornersOf(m), facesOf(m)));
  for (const face of facesOf(skin)) {
    if (!face.every((i) => [0, 1, 2, 3].reduce((w, j) => w + (trunk[index.getComponent(i, j)] ? weight.getComponent(i, j) : 0), 0) > .5)) continue;
    const [a, b, c] = face.map((i) => corners[i]!) as [Vector3, Vector3, Vector3], out = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const covered = grid.every(([x = 0, y = 0, z = 0]) => {
      const from = a.clone().multiplyScalar(x).addScaledVector(b, y).addScaledVector(c, z).divideScalar(x + y + z).addScaledVector(out, -.02);
      let hit = false;
      for (const cast of cloth) cast(from, out, .14, () => { hit = true; });
      return hit;
    });
    if (!covered) bare.add(String(face));
  }
  return bare;
}
