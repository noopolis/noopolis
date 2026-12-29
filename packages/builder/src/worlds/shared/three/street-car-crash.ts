// A car after its crash (layout/car-crash.ts): the parts of its model are cut fine where the sheet gives way, every
// corner goes where the dent puts it (layout/car-shell.ts) and gets the slope of the new sheet, wheels are pushed as a
// whole, and what broke is gone: side glass falls out, a windscreen cracks and stays, lamps lose their lens. Worked out
// once a car and level, on the processor; while the dent grows, only the corners move between before and after.
import { BufferAttribute, BufferGeometry } from "three";
import { carDent, type CarBody, type CarWreck } from "../layout/index.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";
import type { CarModel } from "./street-car-models.ts";
import * as closeCar from "./street-car-close.ts";
import { clearCarPart, streetCarPart } from "./street-car-paint.ts";

/** A bent model, how much its nose and its tail are shorter now (m), and the call that shows it with that share of its dent, 0 to 1. */
export interface BentCar extends CarModel { readonly lost: readonly [nose: number, tail: number]; grow(share: number): void }

const rowOf = (name: string): number => streetCarPart(name, closeCar);
const rows = (...names: string[]): ReadonlySet<number> => new Set(names.map(rowOf));
const WHEEL = rows("car_tyre", "car_rim", "car_disc", "car_steel", "car_red"), LENS = rowOf("car_lens"), CRACKED = rowOf("car_cracked");
const LAMP = rows("car_headlight", "car_taillight", "car_amber", "car_reverse"), EMPTY = rowOf("car_bowl_dark"), DARK = rowOf("car_trim");
// Longer edges than this (m) are halved where the sheet bends, so many times at most.
const FINE = .055, HALVINGS = 5, SLIP = .004;

interface Corners { position: number[]; normal: number[]; part: number[]; light: number[] | null; index: number[] }

function cornersOf(geometry: BufferGeometry): Corners {
  const at = (name: string): number[] => Array.from(geometry.getAttribute(name).array);
  return { position: at("position"), normal: at("normal"), part: at("carPart"), light: geometry.hasAttribute("carLight") ? at("carLight") : null, index: Array.from(geometry.getIndex()!.array) };
}

/** Halves the long edges of the triangles that `moves` names. Two sheets that share an edge halve it at the same place. */
function refine(c: Corners, moves: (corner: number) => boolean): void {
  for (let pass = 0; pass < HALVINGS; pass++) {
    const halves = new Map<number, number>(), size = c.position.length / 3 + 1, out: number[] = [];
    const long = (a: number, b: number): boolean => Math.hypot(c.position[a * 3]! - c.position[b * 3]!, c.position[a * 3 + 1]! - c.position[b * 3 + 1]!, c.position[a * 3 + 2]! - c.position[b * 3 + 2]!) > FINE && (moves(a) || moves(b));
    const half = (a: number, b: number): number => {
      const key = Math.min(a, b) * size * 4 + Math.max(a, b), known = halves.get(key);
      if (known !== undefined) return known;
      const at = c.position.length / 3;
      for (let i = 0; i < 3; i++) c.position.push((c.position[a * 3 + i]! + c.position[b * 3 + i]!) / 2);
      for (let i = 0; i < 4; i++) { c.normal.push((c.normal[a * 4 + i]! + c.normal[b * 4 + i]!) / 2); c.light?.push((c.light[a * 4 + i]! + c.light[b * 4 + i]!) / 2); }
      c.part.push(c.part[a]!);
      halves.set(key, at);
      return at;
    };
    for (let i = 0; i < c.index.length; i += 3) {
      const v = [c.index[i]!, c.index[i + 1]!, c.index[i + 2]!] as const, cut = [long(v[0], v[1]), long(v[1], v[2]), long(v[2], v[0])], many = cut.filter(Boolean).length;
      if (!many) { out.push(...v); continue; }
      // Turned so that the first edge is cut, and with two cuts the last one is not.
      const turn = many === 1 ? cut.indexOf(true) : many === 2 ? (cut.indexOf(false) + 1) % 3 : 0, [a, b, d] = [v[turn]!, v[(turn + 1) % 3]!, v[(turn + 2) % 3]!], ab = half(a, b);
      if (many === 1) { out.push(a, ab, d, ab, b, d); continue; }
      const bd = half(b, d);
      if (many === 2) { out.push(ab, b, bd, a, ab, bd, a, bd, d); continue; }
      const da = half(d, a);
      out.push(a, ab, da, ab, b, bd, da, bd, d, ab, bd, da);
    }
    c.index = out;
    if (!halves.size) return;
  }
}

const noise = (x: number, y: number, z: number): number => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Takes away or darkens what broke. */
function shatter(c: Corners, { broken, seed }: CarWreck, { half }: CarBody): void {
  const gone = new Set(broken), kept: number[] = [];
  for (let i = 0; i < c.index.length; i += 3) {
    const v = [c.index[i]!, c.index[i + 1]!, c.index[i + 2]!], row = c.part[v[0]!]!, mid = (k: number): number => (c.position[v[0]! * 3 + k]! + c.position[v[1]! * 3 + k]! + c.position[v[2]! * 3 + k]!) / 3;
    const x = mid(0), y = mid(1), z = mid(2), side = x > 0 ? "left" : "right", nx = c.normal[v[0]! * 4]! / 127, nz = c.normal[v[0]! * 4 + 2]! / 127;
    // Lamps break in pieces: a few stay in the frame.
    const lamp = row === LENS || LAMP.has(row), piece = noise(Math.floor(x * 32) + seed % 91, Math.floor(y * 32), Math.floor(z * 32));
    if (lamp && Math.abs(z) > half && gone.has(`${z > 0 ? "head" : "tail"}light-${side}`) && piece > .22) {
      if (row === LENS) continue;
      for (const corner of v) c.part[corner] = c.light ? EMPTY : DARK;
    } else if (clearCarPart(row, closeCar) && row !== LENS) {
      if (Math.abs(nx) > .7 ? gone.has(`side-window-${side}`) : nz < 0 && gone.has("rear-window")) continue;
      if (c.light && nz > .2 && Math.abs(nx) <= .7 && gone.has("windscreen")) for (const corner of v) c.part[corner] = CRACKED;
    }
    kept.push(...v);
  }
  c.index = kept;
}

function bent(source: BufferGeometry, wreck: CarWreck, body: CarBody): Pick<BentCar, "lost" | "grow"> & { geometry: BufferGeometry } {
  const c = cornersOf(source), moved: [number, number, number] = [0, 0, 0], dent = carDent(wreck, body), put = (x: number, y: number, z: number): boolean => dent(x, y, z, moved);
  const known: (boolean | undefined)[] = [], moves = (corner: number): boolean => known[corner] ??= !WHEEL.has(c.part[corner]!) && put(c.position[corner * 3]!, c.position[corner * 3 + 1]!, c.position[corner * 3 + 2]!);
  refine(c, moves);
  shatter(c, wreck, body);
  const from = Float32Array.from(c.position), to = from.slice(), normal = Int8Array.from(c.normal), flat = normal.slice(), n = from.length / 3;
  // Each wheel goes with its hub, toed and leaned by the push.
  const hubs = [0, 1, 2, 3].map((i) => {
    const x = (i % 2 ? -1 : 1) * (body.track / 2), z = body.axles[i < 2 ? 0 : 1];
    put(x, .5, z);
    const push = [moved[0] * .8, moved[2] * .8] as const, hard = Math.hypot(moved[0], moved[2]);
    return { x, z, push, toe: hard > .05 ? (i % 2 ? 1 : -1) * Math.min(.42, hard * .9) * (moved[2] < 0 ? -1 : 1) : 0, lean: hard > .05 ? (i % 2 ? 1 : -1) * Math.min(.22, hard * .5) : 0 };
  });
  for (let i = 0; i < n; i++) {
    const o = i * 3, x = from[o]!, y = from[o + 1]!, z = from[o + 2]!, row = c.part[i]!;
    if (WHEEL.has(row) && y < .62) {
      const hub = hubs.find((h) => Math.hypot(z - h.z, y - .3) < .33 && Math.abs(x - h.x) < .16);
      if (hub) {
        const co = Math.cos(hub.toe), si = Math.sin(hub.toe), cl = Math.cos(hub.lean), sl = Math.sin(hub.lean);
        const turn = (vx: number, vy: number, vz: number): [number, number, number] => { const ax = vx * cl - vy * sl, ay = vx * sl + vy * cl; return [ax * co + vz * si, ay, vz * co - ax * si]; };
        const [ax, ay, az] = turn(x - hub.x, y - .02, z - hub.z), [bx, by, bz] = turn(normal[i * 4]!, normal[i * 4 + 1]!, normal[i * 4 + 2]!);
        to[o] = hub.x + hub.push[0] + ax; to[o + 1] = ay + .02; to[o + 2] = hub.z + hub.push[1] + az;
        normal[i * 4] = Math.round(bx); normal[i * 4 + 1] = Math.round(by); normal[i * 4 + 2] = Math.round(bz);
        continue;
      }
    }
    if (!put(x, y, z)) continue;
    const [mx, my, mz] = moved;
    to[o] = x + mx; to[o + 1] = y + my; to[o + 2] = z + mz;
    // The slope of the bent sheet, from two steps along it.
    const nx = normal[i * 4]! / 127, ny = normal[i * 4 + 1]! / 127, nz = normal[i * 4 + 2]! / 127, up = Math.abs(ny) < .8;
    let ax = up ? -nz : 0, ay = up ? 0 : nz, az = up ? nx : -ny;
    const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
    const bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax;
    put(x + ax * SLIP, y + ay * SLIP, z + az * SLIP);
    const px = ax * SLIP + moved[0] - mx, py = ay * SLIP + moved[1] - my, pz = az * SLIP + moved[2] - mz;
    put(x + bx * SLIP, y + by * SLIP, z + bz * SLIP);
    const qx = bx * SLIP + moved[0] - mx, qy = by * SLIP + moved[1] - my, qz = bz * SLIP + moved[2] - mz;
    const cx = py * qz - pz * qy, cy = pz * qx - px * qz, cz = px * qy - py * qx, m = 127 / (Math.hypot(cx, cy, cz) || 1);
    normal[i * 4] = Math.round(cx * m); normal[i * 4 + 1] = Math.round(cy * m); normal[i * 4 + 2] = Math.round(cz * m);
  }
  const geometry = new BufferGeometry(), position = new BufferAttribute(to.slice(), 3), slope = new BufferAttribute(normal.slice(), 4, true);
  geometry.setAttribute("position", position);
  geometry.setAttribute("normal", slope);
  geometry.setAttribute("carPart", new BufferAttribute(Uint8Array.from(c.part), 1));
  if (c.light) geometry.setAttribute("carLight", new BufferAttribute(Uint8Array.from(c.light), 4, true));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(c.index), 1));
  const mix = (into: Float32Array | Int8Array, a: ArrayLike<number>, b: ArrayLike<number>, share: number): void => { for (let i = 0; i < into.length; i++) into[i] = a[i]! + (b[i]! - a[i]!) * share; };
  const ends = (at: Float32Array): [number, number] => { let nose = -Infinity, tail = Infinity; for (let i = 2; i < at.length; i += 3) { nose = Math.max(nose, at[i]!); tail = Math.min(tail, at[i]!); } return [nose, tail]; };
  const [nose, tail] = ends(from), [nose1, tail1] = ends(to);
  return { geometry, lost: [nose - nose1, tail1 - tail], grow: (share) => {
    mix(position.array as Float32Array, from, to, share); mix(slope.array as Int8Array, flat, normal, share);
    position.needsUpdate = slope.needsUpdate = true;
  } };
}

/** Bends a model of a car; the model itself stays as it is. */
export function bendCar(model: CarModel, wreck: CarWreck, body: CarBody): BentCar {
  const sheets = bent(model.body, wreck, body), glass = model.glass && bent(model.glass, wreck, body);
  let shown = 1;
  return { body: sheets.geometry, glass: glass?.geometry ?? null, lost: sheets.lost, grow: (share) => { if (share !== shown) { shown = share; sheets.grow(share); glass?.grow(share); } } };
}

// So many bent models stay ready, a level each; the one not drawn for longest goes first.
const BENT_MOST = 12;

/** The bent models of the crashed cars. `gone` hears the key of each that is given up. */
export class BentCars {
  private readonly cars = new Map<string, BentCar>();
  private readonly wrecks = new WeakMap<object, number>();
  private count = 0;
  private readonly gone: (key: string) => void;

  constructor(gone: (key: string) => void) { this.gone = gone; }

  /** `model` bent as far as `share` says, made the first time a wreck is drawn at a level, and its key. */
  of(key: string, model: CarModel, { dents, body, share }: NonNullable<StreetCarPlacement["wreck"]>): readonly [string, CarModel, BentCar["lost"]?] {
    let n = this.wrecks.get(dents);
    if (n === undefined) this.wrecks.set(dents, n = ++this.count);
    const own = `${key}:crash${n}`, car = this.cars.get(own) ?? bendCar(model, dents, body);
    this.cars.delete(own); this.cars.set(own, car); // The last one drawn stands last.
    if (share) car.grow(share);
    for (const [old, { body: sheet, glass }] of this.cars) {
      if (this.cars.size <= BENT_MOST) break;
      this.gone(old);
      sheet.dispose(); glass?.dispose(); this.cars.delete(old);
    }
    return share ? [own, car, car.lost] : [key, model]; // Until the blow it is only made ready.
  }

  dispose(): void {
    for (const { body, glass } of this.cars.values()) { body.dispose(); glass?.dispose(); }
    this.cars.clear();
  }
}
