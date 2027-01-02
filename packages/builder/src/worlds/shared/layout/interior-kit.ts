// The interior kit (blender/build_interiors.py) as layout sees it: each fixture's sheet (size, contacts, hinge) from
// interior-kit.json, always at hand, and its triangles once a view has loaded the models (three/interior-kit-files.ts).
// A fixture is placed in a room's metres: its feet on the floor at FLOOR, its front turned to `heading` (the way a seat
// faces: +z is π / 2). Until the models are in, `placeFixture` answers false and the caller draws its stand-in, so a
// floor laid out in Node, in the session worker or before the models load keeps its seats, beds and walks unchanged:
// the kit only changes what a floor looks like.
import kit from "./interior-kit.json" with { type: "json" };
import { anchorsOnly, illuminated, selfLit, type Material, type MeshSink } from "./city-solids.ts";
import street from "./street-kit.json" with { type: "json" };
import type { Point3 } from "./interior-types.ts";

export type StreetFixture = keyof typeof street.fixtures;
export type FixtureName = keyof typeof kit.fixtures | StreetFixture;
export type KitDetail = "near" | "far";

/** One fixture's model as the GLB reader hands it over: positions (three floats a vertex), four fields a vertex (the
 * first its baked shade), each vertex's part number into `parts`, and triangle indices. */
export interface KitMesh {
  parts: readonly string[];
  positions: ArrayLike<number>;
  fields: ArrayLike<number>;
  partOf: ArrayLike<number>;
  indices: ArrayLike<number>;
}

export interface FixtureSheet {
  size: readonly number[];
  wall: boolean;
  contacts: Readonly<Record<string, readonly number[]>>;
  hinge?: readonly number[];
  module?: boolean;
  moving?: boolean;
  decor?: boolean;
  stretchTo?: number;
  smooth?: boolean;
  seatDepth?: number;
  display?: readonly number[];
  colors?: Readonly<Record<string, string>>;
  near: number;
  far: number;
}

const sheets: Readonly<Record<string, FixtureSheet>> = { ...kit.fixtures, ...street.fixtures };
const palette: Readonly<Record<string, string>> = kit.colors;

/** A fixture's sheet: its size [width, height, depth] in metres, contacts and hinge, in its own frame. */
export const fixtureSheet = (name: FixtureName): FixtureSheet => sheets[name]!;
/** Whether a placed fixture's name is one of the kit's (a furnishing may record stand-ins of its own, such as a TV). */
export const isFixtureName = (name: string): name is FixtureName => Object.hasOwn(sheets, name);

const models: { near?: ReadonlyMap<string, KitMesh>; far?: ReadonlyMap<string, KitMesh> } = {};
const streetModels: typeof models = {};
export function adoptStreetKit(detail: KitDetail, meshes: ReadonlyMap<string, KitMesh>): void {
  streetModels[detail] = meshes;
}
export const hasStreetKit = (detail: KitDetail): boolean => !!streetModels[detail];
let version = 0, standIns = 0;

/** Hands layout the kit's models at one level of detail; floors laid out from now on draw them. */
export function adoptInteriorKit(detail: KitDetail, meshes: ReadonlyMap<string, KitMesh>): void {
  models[detail] = meshes;
  version++;
}
/** How many kit files layout holds: a floor laid out at an earlier count may show stand-ins or far models. */
export const interiorKitVersion = (): number => standIns ? 0 : version;
/** Whether a level of detail is in. */
export const hasInteriorKit = (detail: KitDetail = "near"): boolean => !!models[detail];

// The level a floor is laid out at, chosen by the view for the floor it opens (near unless the floor is seen small).
let wanted: KitDetail = "near";
/** The level of detail currently chosen for kit fixtures. */
export const kitDetail = (): KitDetail => wanted;
/** Sets the level the next floors are laid out at; returns the one before. */
export function useKitDetail(detail: KitDetail): KitDetail {
  const before = wanted;
  wanted = detail;
  return before;
}

/** Lays out with every kit fixture as its stand-in, whatever a view has loaded. Where people stand and walk is read
 * this way, so a session compiled on a page that has drawn a cutaway is the one compiled before it or in a worker. */
export function withStandIns<T>(build: () => T): T {
  standIns++;
  try { return build(); } finally { standIns--; }
}
/** The same for work in steps: each step runs with stand-ins only. */
export function* standInSteps<T, Y>(steps: Generator<Y, T, void>): Generator<Y, T, void> {
  for (;;) {
    const step = withStandIns(() => steps.next());
    if (step.done) return step.value;
    yield step.value;
  }
}

function meshOf(name: string, detail: KitDetail): KitMesh | undefined {
  if (standIns) return undefined;
  const source = name in street.fixtures ? streetModels : models;
  const own = source[detail]?.get(`${name}/${detail}`);
  if (own) return own;
  const other: KitDetail = detail === "near" ? "far" : "near";
  return source[other]?.get(`${name}/${other}`);
}

// Parts that give light: a hob's rings and an oven's window glow in their own colour, a lampshade glows after dusk.
const material = (part: string, hex: string): Material =>
  ["glow", "oven-light", "stop", "go", "amber"].includes(part) ? selfLit(hex) : part === "lampshade" ? illuminated(hex) : hex;

export interface FixtureOptions {
  image?: { width: number; height: number; data: ArrayLike<number> };
  detail?: KitDetail;
  // A screen in use while someone sits within this many metres before it (kit-use.ts).
  watch?: number;
  // Stretches along the fixture's width, height and depth (a run of cabinets, a bed's width, a sofa's lanes).
  scale?: readonly [number, number, number];
  // Part colours instead of the kit's.
  colors?: Readonly<Record<string, string>>;
  // The figure the faces belong to, so a view can hide them (a fridge door while it stands open).
  figure?: string;
  // The resident whose mattress and linen the open floor can show separately.
  bedding?: string;
  // Raises everything over `to` (in the model's metres) by `by` and stretches what lies between `from` and `to` to
  // follow, so a chair's gas lift rises at its column and the rest keeps its shape.
  lift?: { from: number; to: number; by: number };
  // The id a fixture people use is recorded under, the stem of its moving parts' figures.
  id?: string;
  // Turns the model about its own hinge first (a door opening): the hinge in the model's frame and the angle.
  swing?: { hinge: readonly number[]; angle: number };
}

function drawImage(m: MeshSink, sheet: FixtureSheet, image: NonNullable<FixtureOptions["image"]>, at: Point3,
  heading: number, scale: readonly number[]): void {
  const { width, height, data } = image;
  const screen = sheet.contacts.screen;
  if (!screen || !sheet.display || width < 1 || height < 1 || data.length !== width * height * 4) return;
  const [w = 0, h = 0, z = 0] = sheet.display;
  const shrink = Math.max(1, width / 32, height / 32);
  const cols = Math.max(1, Math.round(width / shrink)), rows = Math.max(1, Math.round(height / shrink));
  const point = (x: number, y: number) => fixturePoint(at, heading,
    [screen[0]! + w * (x / cols - .5), screen[1]! + h * (.5 - y / rows), z + .0007], scale);
  const channel = (i: number) => Math.round(data[i]! / 17) * 17;
  for (let y = 0; y < rows; y++) {
    const row = Math.floor((y + .5) * height / rows) * width;
    let start = 0, prior = -1;
    for (let x = 0; x <= cols; x++) {
      const i = (row + Math.floor((x + .5) * width / cols)) * 4;
      const color = x === cols || data[i + 3]! < 128 ? -1 : (channel(i) << 16) | (channel(i + 1) << 8) | channel(i + 2);
      if (color === prior) continue;
      if (prior >= 0) m.face([point(start, y + 1), point(x, y + 1), point(x, y), point(start, y)],
        selfLit("#" + prior.toString(16).padStart(6, "0")));
      start = x;
      prior = color;
    }
  }
}

/** Where a point of a fixture's frame lands in the room: `at` its feet, facing `heading`, stretched by `scale`. */
export function fixturePoint(at: Point3, heading: number, local: readonly number[], scale: readonly number[] = [1, 1, 1]): Point3 {
  const t = heading - Math.PI / 2, c = Math.cos(t), s = Math.sin(t);
  const x = (local[0] ?? 0) * (scale[0] ?? 1), y = (local[1] ?? 0) * (scale[1] ?? 1), z = (local[2] ?? 0) * (scale[2] ?? 1);
  return [at[0] + x * c - z * s, at[1] + y, at[2] + x * s + z * c];
}

function height(sheet: FixtureSheet, y: number, scale: number, above = 1): number {
  const limit = sheet.stretchTo;
  return limit !== undefined && y > limit ? limit * scale + (y - limit) * above : y * scale;
}

/** Draws a fixture's model into the mesh with its feet at `at` (y the floor's top), or answers false while the kit is
 * not loaded so the caller draws its stand-in. */
export function placeFixture(m: MeshSink, name: FixtureName, at: Point3, heading: number, options: FixtureOptions = {}): boolean {
  const scale = options.scale ?? [1, 1, 1];
  // A moving part belongs to the fixture recorded before it.
  const sheet = sheets[name]!;
  if (!sheet.moving) m.fixture?.({ name, at, heading, scale: sheet.stretchTo ? [...scale, 1] : scale,
    ...(options.id !== undefined && { id: options.id }), ...(options.watch !== undefined && { watch: options.watch }) });
  const mesh = meshOf(name, options.detail ?? wanted);
  if (!mesh) return false;
  if (m.face === anchorsOnly.face) return true;
  const colors = options.colors, own = sheet.colors;
  const { positions: p, fields, partOf, indices } = mesh;
  const swing = options.swing, lift = options.lift, sc = swing ? Math.cos(swing.angle) : 1, ss = swing ? Math.sin(swing.angle) : 0;
  const cosine = Math.cos(heading - Math.PI / 2), sine = Math.sin(heading - Math.PI / 2);
  const paints = mesh.parts.map(part => material(part, colors?.[part] ?? own?.[part] ?? palette[part] ?? "#c8c2b6"));
  const corner = (i: number): Point3 => {
    let x = p[i * 3]!, z = p[i * 3 + 2]!;
    if (swing) {
      const hx = swing.hinge[0] ?? 0, hz = swing.hinge[2] ?? 0, dx = x - hx, dz = z - hz;
      x = hx + dx * sc + dz * ss;
      z = hz - dx * ss + dz * sc;
    }
    x *= scale[0];
    z *= scale[2];
    const y = p[i * 3 + 1]!, raised = lift ? y + lift.by * Math.min(1, Math.max(0, (y - lift.from) / (lift.to - lift.from))) : y;
    return [at[0] + x * cosine - z * sine, at[1] + height(sheet, raised, scale[1]), at[2] + x * sine + z * cosine];
  };
  const close = options.id && (name === "basin" || name === "sink-60" || name === "cooker-60") ? options.id + "/trim" : undefined;
  // These fixed pieces share a span label so the close kitchen and bathroom can replace them together.
  const fixed = options.figure ?? (/^(base-60|wall-60|sink-60|kettle|plates|basin|toilet|fridge)$/.test(name) ? "galley/fitted"
    : /^(shower|cooker-60|hood-60|rug|coffee-table|tv-unit|books|bed)$/.test(name) ? "galley/room" : undefined);
  let figure = fixed;
  if (figure !== undefined) m.figure(figure);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t]!, b = indices[t + 1]!, c = indices[t + 2]!;
    // Raised grain strips on the dining surface look like deep cuts at a seated eye height.
    if (name === "dining-table" && mesh.parts[partOf[a]!] === "grain") continue;
    if (close) {
      // The worked fixtures replace just these faces. Never stack a second glass pane or a water plane.
      const part = mesh.parts[partOf[a]!], y = p[a * 3 + 1]!;
      const trim = name === "basin" ? part === "porcelain" || part === "water" || part === "carcass" || part === "glass" || part === "chrome" && y > .81
        : name === "sink-60" ? part === "chrome" || part === "carcass" && y > .84 && p[b * 3 + 1]! > .84 && p[c * 3 + 1]! > .84
        : part === "oven-glass" || part === "handle" && y > .76;
      const next = trim ? close : fixed;
      if (next !== figure) { m.figure(next ?? null); figure = next; }
    }
    if (options.bedding) {
      const part = mesh.parts[partOf[a]!];
      const layer = part === "duvet" || part === "sheet" ? "sheet" : part === "mattress" || part === "pillow" ? "pad" : undefined;
      const next = layer ? `bedding/${options.bedding}/${layer}` : fixed;
      if (next !== figure) { m.figure(next ?? null); figure = next; }
    }
    if (sheet.smooth) {
      m.face([corner(a), corner(b), corner(c)], paints[partOf[a]!]!, 1, [fields[a * 4]!, fields[b * 4]!, fields[c * 4]!]);
      continue;
    }
    const f = (fields[a * 4]! + fields[b * 4]! + fields[c * 4]!) / 3;
    // The scene lights each face by its own normal; the baked shade darkens it where the fixture hides it from the room.
    m.face([corner(a), corner(b), corner(c)], paints[partOf[a]!]!, Math.round(f * 16) / 16);
  }
  if (options.image) drawImage(m, sheet, options.image, at, heading, scale);
  if (figure !== undefined) m.figure(null);
  return true;
}

/** Draws only a display fixture's picture, as placeFixture's `image` does, for a picture shown apart from its model. */
export function fixtureImage(m: MeshSink, name: FixtureName, at: Point3, heading: number,
  image: NonNullable<FixtureOptions["image"]>, scale: readonly number[] = [1, 1, 1]): void {
  drawImage(m, sheets[name]!, image, at, heading, scale);
}

/** Draws a fixture, or its stand-in while the kit is not loaded. */
export function fixture(m: MeshSink, name: FixtureName, at: Point3, heading: number, options: FixtureOptions,
  standIn: () => void): void {
  if (!placeFixture(m, name, at, heading, options)) standIn();
}

/** A fixture's contact point (its "seat", "tap", "handle", ...) in the room, or undefined when it has none. */
export function fixtureContact(name: FixtureName, contact: string, at: Point3, heading: number,
  scale?: readonly number[]): Point3 | undefined {
  const local = sheets[name]?.contacts[contact];
  if (!local) return undefined;
  const [x, , z] = fixturePoint(at, heading, local, scale);
  return [x, at[1] + height(sheets[name]!, local[1]!, scale?.[1] ?? 1, scale?.[3]), z];
}

/** The ground a fixture covers in the room, as [left, right, back, front], for keeping doors and walks clear. */
export function fixtureFootprint(name: FixtureName, at: Point3, heading: number, scale: readonly number[] = [1, 1, 1]): [number, number, number, number] {
  const [w = 0, , d = 0] = sheets[name]!.size;
  const corners = [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, 0, d / 2], [-w / 2, 0, d / 2]].map((q) => fixturePoint(at, heading, q, scale));
  const xs = corners.map((q) => q[0]), zs = corners.map((q) => q[2]);
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
}
