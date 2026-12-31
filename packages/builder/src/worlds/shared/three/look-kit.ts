// Shared parts of the body look models (look-*.ts): the model cache, rounded shapes, an id hash and palettes.
// Every model faces +X with its feet on y = 0 in the normalised frame of its gait (body-gait.ts). A part painted
// `tinted` takes the instance's paint; a part painted with a slot marker takes one of the body's own colours
// (look-palette.ts), so one shared model draws a crowd of different people, coats and breeds.
import { startBodyPart } from "./body-build-budget.ts";
import { cityMesh, illuminated, type CityMesh, type Material, type MeshSink } from "./city-mesh.ts";
import { finishTintedMesh, instanceEnamel, shell, type Section } from "./robot-body-geometry.ts";
import { smoothLookMesh } from "./look-smooth.ts";
import { markedSlot, packRgb, slotMarker, type BodyGait, type Palette } from "../layout/index.ts";

export const tinted = instanceEnamel;
export { illuminated, shell, type Section };
export type { Material, MeshSink, Palette };

// The body's own colours by slot: a person's skin, hair, clothes and shoes; an animal's markings.
export const slot = [1, 2, 3, 4, 5, 6, 7, 8].map(slotMarker) as readonly string[];
export const [skin, hair, lower, accent, sleeve, shin, shoes, trim] = slot as [string, string, string, string, string, string, string, string];

// What a look draws at one level of detail: far enough away, the plain model; close up, the near one.
export type LookDraw = (m: MeshSink, near: boolean) => void;

const models = new Map<string, CityMesh>();

// Close-up (smooth) parts are heavy: a person seen up close holds megabytes, and a long walk through a city meets
// thousands. Past `detailCap` triangle corners of them, the cache lets go of the looks unseen for longest, down to half
// the cap; each builds its close-up parts again the next time it is seen close, within the frames' build budget. What
// the last frames drew stays, however much it is: letting go of it would switch a body on screen to its plain model. A
// look keeps what it built only through a memo the cache holds (`heldMemo`), so letting go frees it.
const detailCap = 1_200_000;
const maxDetailMemos = 256;
let detailCorners = 0;
interface DetailMemo { meshes(): Iterable<CityMesh> }
// Both by the frame that last asked for them, the memos the longest unseen first.
const detailKeys = new Map<string, number>(), memos = new Map<DetailMemo, number>();
// Drawn frames, counted by their budgets. Two views on one page take turns.
let frames = 0;
const recentFrames = 4;
const stamp = (): number => budget ? frames : -Infinity;
const onScreen = (asked: number): boolean => asked > frames - recentFrames;

/** A look's memo of its close-up parts: the same object until the cache lets close-up parts go, then a fresh one. */
export function heldMemo<T extends DetailMemo>(ref: { memo?: WeakRef<T> }, make: () => T): T {
  const held = ref.memo?.deref(), asked = held && memos.get(held);
  if (held && asked !== undefined) {
    if (asked < stamp()) { memos.delete(held); memos.set(held, stamp()); }
    return held;
  }
  // Shared mesh parts can stay below the corner cap while thousands of individual appearance records accumulate.
  for (const [memo, last] of memos) {
    if (memos.size < maxDetailMemos || onScreen(last)) break;
    memos.delete(memo);
  }
  const memo = make();
  memos.set(memo, stamp());
  ref.memo = new WeakRef(memo);
  return memo;
}

function letDetailGo(): void {
  const kept = new Set<CityMesh>();
  let corners = 0;
  for (const [memo, last] of [...memos].reverse()) {
    if (corners > detailCap / 2 && !onScreen(last)) { memos.delete(memo); continue; }
    for (const mesh of memo.meshes()) if (!kept.has(mesh)) { kept.add(mesh); corners += mesh.vertexCount; }
  }
  detailCorners = 0;
  for (const [key, last] of detailKeys) {
    const mesh = models.get(key)!;
    if (kept.has(mesh) || onScreen(last)) detailCorners += mesh.vertexCount;
    else { models.delete(key); detailKeys.delete(key); }
  }
}

/** Releases cached smooth close-up body meshes; when `keepCurrent` is true, keeps only meshes asked on the latest frame. */
export function releaseDetailLooks(keepCurrent = false): void {
  const kept = new Set<CityMesh>();
  for (const [memo, last] of memos) {
    if (keepCurrent && last >= frames) {
      for (const mesh of memo.meshes()) kept.add(mesh);
    } else memos.delete(memo);
  }
  detailCorners = 0;
  for (const [key, last] of detailKeys) {
    const mesh = models.get(key)!;
    if (kept.has(mesh) || (keepCurrent && last >= frames)) detailCorners += mesh.vertexCount;
    else { models.delete(key); detailKeys.delete(key); }
  }
}

// Building a part costs milliseconds, and a crowd turning the corner asks for dozens at once. A frame that draws
// bodies gives them a budget (`withinBuildBudget`); once one part is built and the budget's time is up, a part not
// yet built is refused instead, and the frame draws that body plainer until a later frame builds it.
export interface BuildBudget { until: number; built: boolean }
let budget: BuildBudget | undefined;
const pending = new Error("look part pending");

/** A budget of `ms` milliseconds from now for one frame's new look parts. */
export const buildBudget = (ms: number): BuildBudget => { frames++; return { until: performance.now() + ms, built: false }; };

/** Runs `draw` with new look parts built within `frame`'s budget; undefined if a part was refused. */
export function withinBuildBudget<T>(frame: BuildBudget, draw: () => T): T | undefined {
  const outer = budget;
  budget = frame;
  try { return draw(); } catch (error) {
    if (error === pending) return undefined;
    throw error;
  } finally { budget = outer; }
}

/** A finished look model: instance paint and palette slots marked for the painters, with its reach and gait. */
export function finishLookMesh(sink: CityMesh, gait: BodyGait, reach?: number): CityMesh {
  const radius = reach ?? .22 + sink.faces.reduce((r, f) => Math.max(r, ...f.points.map((p) => Math.hypot(...p))), 0);
  for (const face of sink.faces) {
    const marked = markedSlot(...face.paint.rgb);
    if (marked) Object.assign(face, { tint: marked.light, slot: marked.slot });
  }
  const mesh = finishTintedMesh(sink, radius), vertices = mesh.vertices;
  for (let i = 3; i < vertices.length; i += 6) {
    const marked = markedSlot(vertices[i] ?? 0, vertices[i + 1] ?? 0, vertices[i + 2] ?? 0);
    if (marked) { vertices[i] = marked.slot; vertices[i + 1] = -marked.light; vertices[i + 2] = 0; }
  }
  mesh.gait = gait;
  return mesh;
}

/** The cached model of a look part, drawn once and shared by every body that wears it; `smooth` (close up) gives it
 * smooth normals and light (look-smooth.ts). */
export function lookPart(key: string, gait: BodyGait, draw: (m: MeshSink) => void, smooth = false): CityMesh {
  let mesh = models.get(key);
  if (!mesh) {
    if (budget?.built && performance.now() > budget.until) throw pending;
    if (smooth && detailCorners > detailCap) letDetailGo();
    startBodyPart();
    const sink = cityMesh();
    draw(sink);
    mesh = finishLookMesh(sink, gait);
    if (smooth) {
      smoothLookMesh(mesh);
      detailCorners += mesh.vertexCount;
    }
    models.set(key, mesh);
    if (budget) budget.built = true;
  }
  if (smooth) detailKeys.set(key, stamp());
  return mesh;
}

/** The cached model of a look variant at one level of detail, with its gait for the shader; smooth close up. */
export const lookMesh = (key: string, near: boolean, gait: BodyGait, draw: LookDraw): CityMesh =>
  lookPart(key + (near ? "/near" : "/mid"), gait, (m) => draw(m, near), near);

/** A rounded lump centred at x, y, z with radii along x, y and z. */
export function ball(m: MeshSink, x: number, y: number, z: number, rx: number, ry: number, rz: number, paint: Material, sides = 8): void {
  shell(m, "y", [
    [x, y - ry, z, rx * .35, rz * .35], [x, y - ry * .62, z, rx * .86, rz * .86], [x, y, z, rx, rz],
    [x, y + ry * .62, z, rx * .86, rz * .86], [x, y + ry, z, rx * .35, rz * .35],
  ], paint, sides, .8);
}

/** A limb or tube between two points along y, x or a slant, as a rounded loft through its sections. */
export function limb(m: MeshSink, from: readonly [number, number, number, number], to: readonly [number, number, number, number],
  paint: Material, sides = 8, mid?: number): void {
  const [x0, y0, z0, r0] = from, [x1, y1, z1, r1] = to, axis = Math.abs(x1 - x0) > Math.abs(y1 - y0) ? "x" : "y";
  const between: Section = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, mid ?? (r0 + r1) / 2, mid ?? (r0 + r1) / 2];
  shell(m, axis, [[x0, y0, z0, r0 * .7, r0 * .7], [x0, y0, z0, r0, r0], between, [x1, y1, z1, r1, r1], [x1, y1, z1, r1 * .7, r1 * .7]].map(
    ([x, y, z, a, b]): Section => axis === "x" ? [x, y, z, b, a] : [x, y, z, a, b]), paint, sides, .9);
}

/** A seeded 32-bit hash of an id and a salt, so each trait of a body varies on its own. */
export function idHash(id: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}

export const pickOf = <T>(list: readonly T[], id: string, salt: number): T => list[idHash(id, salt) % list.length]!;
/** A seeded number in [0, 1) for one trait of a body. */
export const unitOf = (id: string, salt: number): number => idHash(id, salt) / 4294967296;

/** Eight colours (hex, or undefined for black) as a body's palette. */
export const paletteOf = (colors: readonly (string | undefined)[]): Palette =>
  Array.from({ length: 8 }, (_, i) => packRgb(colors[i] ?? "#000000"));

// Clothes and coats the instance paint picks from.
export const shirtColors = ["#3f6fb0", "#c9453f", "#e0b13a", "#3e8f62", "#efe9dc", "#2f3438", "#8a5aa8", "#e07a3e",
  "#5bb0c8", "#b8475f", "#6b7d3a", "#d99aa5", "#2e4a7a", "#9c8466", "#f2d24b", "#47a39a"] as const;
export const horseCoats = ["#6f4127", "#9a5a32", "#b9b4ab", "#2b2522", "#b89466"] as const;
export const pigeonGreys = ["#8c8f99", "#9a9aa3", "#767883", "#b7b4ad", "#857568"] as const;
export const robotPaints = ["#e0cda3", "#68c6c6", "#91b563", "#ebbe50", "#e88a62", "#7c9ee1", "#be90cf", "#cf8098", "#d9dee0"] as const;
