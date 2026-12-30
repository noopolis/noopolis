// Loads the street vehicle models and joins the parts of each into one body, with clear glass apart where it is near.
import { distanceWheels } from "./street-car-wheels.ts";
import { BoxGeometry, BufferAttribute, BufferGeometry, Matrix4, Mesh, Vector3, type Material } from "three";
import { loadModelFile } from "#body-models";
import { STREET_CAR_IDS, type StreetCarId } from "./street-car-catalog.ts";
import { panelNormal } from "./street-car-doors.ts";
import { clearCarPart, type CloseCarParts, RIGHT_STRIP_PART, STRIP_PART, streetCarPart } from "./street-car-paint.ts";

export type CarLod = "close" | "near" | "mid" | "far";
/** `more` is what the material of a close file needs. */
export interface CarModel { readonly body: BufferGeometry; readonly glass: BufferGeometry | null; readonly more?: CloseCarParts | undefined }

// From a plate's blue strip on the left to the same strip at its right end (m): a plate is 52 cm wide, a strip 6.5 cm.
const TO_RIGHT = .455, UP = new Vector3(0, 1, 0);
/** The first files were measured across the mirrors, which left the sheets too narrow: half the body (m), how much it
 * grows, how far the wheels move out, and the front ones: their hub beside and ahead of the middle and how far left and right one are turned. */
interface TrueWidth { readonly half: number; readonly grow: number; readonly out: number; readonly rear?: number; readonly far?: number | readonly [number, number]; readonly otherHalf?: number; readonly hub: readonly [number, number]; readonly turned: readonly [number, number] }
const straight = (half: number, width: number, out: number): TrueWidth => ({ half, grow: width / (half * 2), out, hub: [0, 0], turned: [0, 0] });
const TRUE_WIDTH: Partial<Record<StreetCarId, TrueWidth>> = {
  "hatch-compact-b": { half: .70, grow: 1.16, out: .08, hub: [.605, 1.128], turned: [.37, .255] },
  "hatch-compact-a": { half: .77, grow: .84 / .77, out: .040, hub: [.666, 1.23], turned: [.19, .19] },
  "hatch-city": { ...straight(.686, 1.56, .100), rear: .054, far: .645 },
  "estate-mid": { ...straight(.806, 1.8, .077), far: [.861, .823] },
  "estate-compact": { ...straight(.86, 1.746, .016), far: .789 },
  "suv-compact-b": { ...straight(.825, 1.88, .106), far: .732 },
  "van-delivery-a": straight(.831, 1.97, .124),
  "suv-compact-a": { ...straight(.814, 1.85, .101), far: [.739, .795] },
};

// The parts that keep their size in a car grown to its true width, and those that only move out.
const rowsOf = (...names: string[]): ReadonlySet<number> => new Set(names.map((name) => streetCarPart(name)));
const UNGROWN_PARTS = rowsOf("car_plate_yellow", "car_plate_blue", "car_plate_right"), MOVED_PARTS = rowsOf("car_tyre", "car_rim");

interface Piece { readonly geometry: BufferGeometry; readonly matrixWorld: Matrix4; readonly row: number }

const pieces = (meshes: readonly Mesh[], place: (mesh: Mesh) => Matrix4, more?: CloseCarParts): Piece[] => meshes.flatMap((mesh) => {
  const piece = { geometry: mesh.geometry as BufferGeometry, matrixWorld: place(mesh), row: streetCarPart((mesh.material as Material).name, more) };
  return piece.row === STRIP_PART ? [piece, { ...piece, row: RIGHT_STRIP_PART }] : [piece];
});

/** Where a part of a close file stands with the wheel on the right: what faces the driver keeps its order, all else turns over. */
function rightHand(mesh: Mesh, wheelX: number): Matrix4 {
  const part = (mesh.material as Material).name;
  if (part.endsWith("@shift")) return new Matrix4().makeTranslation(-2 * wheelX, 0, 0).multiply(mesh.matrixWorld);
  return part.endsWith("@hand") ? new Matrix4().makeScale(-1, 1, 1).multiply(mesh.matrixWorld) : mesh.matrixWorld;
}

/** Grows the sheets to the true width; wheels only move out with them, set straight, and number plates stay as they are. */
function widen(at: Vector3, normal: Vector3, row: number, width: TrueWidth): void {
  if (UNGROWN_PARTS.has(row)) return;
  const { out, rear, hub, turned } = width, side = Math.sign(at.x);
  if (MOVED_PARTS.has(row) && at.y < .8 && Math.abs(at.x) > .36) {
    if (at.z < 0) { at.x += side * (rear ?? out); return; }
    const turn = turned[side > 0 ? 0 : 1], x = side * hub[0];
    at.set(at.x - x, at.y, at.z - hub[1]).applyAxisAngle(UP, turn);
    at.x += x + side * out; at.z += hub[1];
    normal.applyAxisAngle(UP, turn);
    return;
  }
  const half = side > 0 && width.otherHalf ? width.otherHalf : width.half, grow = width.half * width.grow / half;
  if (Math.abs(at.x) < half) { normal.x /= grow; normal.normalize(); }
  at.x = Math.abs(at.x) >= half ? at.x + side * half * (grow - 1) : at.x * grow;
}

function join(meshes: readonly Piece[], width?: TrueWidth, id?: StreetCarId): BufferGeometry {
  const paint = streetCarPart("car_paint");
  let corners = 0, count = 0;
  for (const { geometry } of meshes) { corners += geometry.getAttribute("position").count; count += geometry.getIndex()?.count ?? geometry.getAttribute("position").count; }
  const position = new Float32Array(corners * 3), normal = new Int8Array(corners * 4), part = new Uint8Array(corners), index = new Uint32Array(count), v = new Vector3(), side = new Vector3();
  const light = meshes[0]?.geometry.hasAttribute("color") ? new Uint8Array(corners * 4) : null;
  let at = 0, i = 0;
  for (const { geometry, matrixWorld, row } of meshes) {
    const p = geometry.getAttribute("position"), n = geometry.getAttribute("normal"), c = geometry.getAttribute("color"), order = geometry.getIndex();
    const total = order?.count ?? p.count, over = matrixWorld.determinant() < 0; // A mirrored part turns its triangles round.
    for (let k = 0; k < total; k++) { const from = over ? k - k % 3 + 2 - k % 3 : k; index[i++] = at + (order ? order.getX(from) : from); }
    for (let k = 0; k < p.count; k++, at++) {
      v.fromBufferAttribute(p, k).applyMatrix4(matrixWorld);
      if (row === RIGHT_STRIP_PART) v.x += Math.sign(v.z) * TO_RIGHT;
      side.fromBufferAttribute(n, k).transformDirection(matrixWorld);
      if (width) widen(v, side, row, width);
      if (id && row === paint) panelNormal(id, v, side);
      v.toArray(position, at * 3);
      v.copy(side).multiplyScalar(127);
      normal.set([Math.round(v.x), Math.round(v.y), Math.round(v.z)], at * 4);
      part[at] = row;
      if (light && !c) light.set([128, 255, 128, 255], at * 4);
      else if (light) {
        v.fromBufferAttribute(c, k).multiplyScalar(255 / 127).addScalar(-128 / 127).transformDirection(matrixWorld).multiplyScalar(127).addScalar(128);
        light.set([Math.round(v.x), Math.round(v.y), Math.round(v.z), Math.round(c.getW(k) * 255)], at * 4);
      }
    }
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(position, 3));
  out.setAttribute("normal", new BufferAttribute(normal, 4, true));
  out.setAttribute("carPart", new BufferAttribute(part, 1));
  if (light) out.setAttribute("carLight", new BufferAttribute(light, 4, true));
  out.setIndex(new BufferAttribute(index, 1));
  return out;
}

// These five shells have round strips along the openings at the coarser
// levels. Remove only triangles wholly inside a 3.6 mm strip at a measured
// station. Retain the handles, sills, mirror supports and every painted face.
function omitDoorTubes(body: BufferGeometry, id: StreetCarId, trim: number): void {
  const edges: Partial<Record<StreetCarId, readonly number[]>> = {
    "saloon-mid": [-.245, .74, -1.288], "box-city": [-.241, .711, -1.203],
    "hatch-classic": [-.375, .608, -1.17], "suv-large": [-.157, .923, -1.307],
    "pickup-crew": [.106, 1.148, -1.675],
  };
  const cuts = edges[id];
  if (!cuts) return;
  const p = body.getAttribute("position"), rows = body.getAttribute("carPart"), tri = body.getIndex()!;
  const near = (i: number, z: number) => Math.abs(p.getZ(i) - z) < .004 && Math.abs(p.getX(i)) > .58;
  let end = 0;
  for (let k = 0; k < tri.count; k += 3) {
    const a = tri.getX(k), b = tri.getX(k + 1), c = tri.getX(k + 2);
    if (rows.getX(a) === trim && cuts.some(z => near(a, z) && near(b, z) && near(c, z))) continue;
    if (k !== end) tri.setXYZ(end, a, b, c);
    end += 3;
  }
  body.setIndex(new BufferAttribute(tri.array.subarray(0, end), 1));
}

/** `right` seats the driver of a close car on the right. */
export async function loadCarModel(id: StreetCarId, lod: CarLod, clearGlass: boolean, right = false): Promise<CarModel> {
  const [bytes, { GLTFLoader }, { MeshoptDecoder }, more] = await Promise.all([
    loadModelFile(`street-cars/${id}-${lod}`),
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
    lod === "close" ? import("./street-car-close.ts") : undefined,
  ]);
  await MeshoptDecoder.ready;
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, ""), meshes: Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o instanceof Mesh) meshes.push(o); });
  const clear = (m: Mesh): boolean => clearGlass && clearCarPart(streetCarPart((m.material as Material).name, more), more);
  const wheelX = Number(scene.userData["wheelX"] ?? 0), place = (mesh: Mesh): Matrix4 => right ? rightHand(mesh, wheelX) : mesh.matrixWorld;
  const spec = lod === "close" ? undefined : TRUE_WIDTH[id], glass = meshes.filter(clear);
  // A coarse silhouette sometimes has a different beam after simplification. Keep the same door width.
  let width = spec;
  if (lod === "far" && spec) {
    const far = spec.far ?? spec.half, [half, otherHalf] = typeof far === "number" ? [far, far] as const : far;
    width = { ...spec, half, otherHalf, grow: spec.half * spec.grow / half };
    if (id === "hatch-city") width = { ...width, rear: .027, out: .068 };
    if (id === "hatch-compact-a") width = { ...width, out: .010, turned: [0, 0] };
  }
  const body = pieces(meshes.filter((m) => !clear(m)), place, more);
  if (more) {
    for (const name of ["car_cloth", "car_fabric"]) {
      const row = streetCarPart(name, more), finish = streetCarPart(more.upholstery(id, name), more);
      if (row !== finish) for (const [i, part] of body.entries()) if (part.row === row) body[i] = { ...part, row: finish };
    }
  }
  // One saloon file serves taxis and private cars. Only a taxi lights the blank roof sign.
  if (id === "saloon-mid") {
    const sign = new BoxGeometry(.44, .127, .155), p = sign.getAttribute("position");
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * .81, p.getY(i), p.getZ(i) * .64);
    sign.computeVertexNormals();
    body.push({ geometry: sign, matrixWorld: new Matrix4().makeTranslation(0, 1.503, -.23), row: streetCarPart("car_taxi") });
  }
  const model = { body: join(body, width, id), glass: glass.length ? join(pieces(glass, place, more), width) : null, more };
  if (more) {
    omitDoorTubes(model.body, id, streetCarPart("car_trim"));
    // The paint takes light from the street like the ordinary shell. Its first
    // spare light byte selects the door profile, including after a crash cut.
    const light = model.body.getAttribute("carLight"), parts = model.body.getAttribute("carPart");
    const paint = streetCarPart("car_paint"), profile = STREET_CAR_IDS.indexOf(id) / 255;
    for (let i = 0; i < parts.count; i++) if (parts.getX(i) === paint) light.setX(i, profile);
  }
  if (more && model.glass) model.glass = more.sealPanes(model.glass, streetCarPart("car_window", more));
  if (lod !== "close") distanceWheels(model.body, id, lod);
  for (const { geometry, material } of meshes) { geometry.dispose(); (material as Material).dispose(); }
  return model;
}
