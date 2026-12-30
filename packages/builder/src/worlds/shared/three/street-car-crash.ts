// A car after its crash (layout/car-crash.ts): its sheets are cut along the lines they fold on (layout/car-panels.ts), every
// corner goes where its sheet goes, and a fold keeps a hard edge. Wheels and lamps are pushed as a whole, and what broke
// is gone: side glass falls out, a windscreen cracks and stays, lamps lose their lens. Worked out once a car and level, on
// the processor; while the dent grows, only the corners move between before and after.
import { CITY_UNIT } from "@noopolis/model";
import { CrashPieces } from "./street-car-pieces.ts";
import { BufferAttribute, BufferGeometry, type Object3D } from "three";
import { crashPieces, crashStains, CarFolds, type CarBody, type CarPanel, type CarWreck } from "../layout/index.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";
import type { CarModel } from "./street-car-models.ts";
import * as closeCar from "./street-car-close.ts";
import { cornersOf, cutAlong, halve, type Corners } from "./street-car-cut.ts";
import { clearCarPart, streetCarPart } from "./street-car-paint.ts";

/** A bent model, how much its nose and its tail are shorter now (m), and the call that shows it with that share of its dent, 0 to 1. */
export interface BentCar extends CarModel { readonly lost: readonly [nose: number, tail: number]; grow(share: number): void }

const rowOf = (name: string): number => streetCarPart(name, closeCar);
const rows = (...names: string[]): ReadonlySet<number> => new Set(names.map(rowOf));
const WHEEL = rows("car_tyre", "car_rim", "car_disc", "car_steel", "car_red"), LENS = rowOf("car_lens"), CRACKED = rowOf("car_cracked"), RED = rowOf("car_taillight"), PAINT = rowOf("car_paint");
const LAMP = rows("car_headlight", "car_taillight", "car_amber", "car_reverse", "car_lens", "car_bowl", "car_bowl_amber", "car_bowl_dark", "car_bulb"), EMPTY = rowOf("car_bowl_dark"), DARK = rowOf("car_trim");
// What is part of a sheet and folds with it: paint, the rubber in its gaps, strips and plates.
const SHEET = rows("car_paint", "car_trim", "car_rubber", "car_chrome", "car_plate_yellow", "car_plate_blue", "car_plate_right");
const SHEETS = ["inner", "bonnet", "wing", "door", "quarter", "hatch", "front-bumper", "front-loose", "rear-bumper", "rear-loose"] as const satisfies readonly CarPanel[];
const LAMPS = SHEETS.length, WHEELS = LAMPS + 1, INNER = 0, QUARTER = 4, HATCH = 5;
// Where the middle of a headlamp is, as shares of half the width and of the nose, and how high (m).
const LAMP_AT = [.63, .615, .875] as const;
// Edges longer than this (m) are halved where the sheet bends; slopes that differ more than this cosine make a hard edge.
const FINE = .13, HARD = .97;
// Where a head or the wheel hits the windscreen: beside the middle and up (m), and the way up along the pane.
const BLOW = [.30, 1.16, .50] as const, PANE = [.438, -.899] as const;

const noise = (x: number, y: number, z: number): number => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Gives every triangle its sheet. */
function sort(c: Corners, folds: CarFolds): void {
  const { index, position, part, normal } = c;
  for (let i = 0; i < index.length; i += 4) {
    const v = [index[i]!, index[i + 1]!, index[i + 2]!] as const, row = part[v[0]]!, mid = (k: number): number => (position[v[0] * 3 + k]! + position[v[1] * 3 + k]! + position[v[2] * 3 + k]!) / 3, x = mid(0), y = mid(1), z = mid(2);
    index[i + 3] = WHEEL.has(row) && y < .62 ? WHEELS : LAMP.has(row) && z > 1.4 ? LAMPS : LAMP.has(row) && z < -1.2 ? QUARTER
      : SHEET.has(row) && (row === PAINT || Math.abs(x) > .62 || Math.abs(z) > 1.45) ? SHEETS.indexOf(folds.panel(x, y, z)) : clearCarPart(row, closeCar) && z < -1.2 && normal[v[0] * 4 + 2]! < -30 ? HATCH : INNER;
  }
}

/** The dark things under a bonnet, seen where it stands open: the wall before the cabin, engine, battery and radiator. */
function bay(c: Corners): void {
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, row: number): void => {
    if (x1 - x0 > .16) { const half = (x0 + x1) / 2; box(x0, half, y0, y1, z0, z1, row); box(half, x1, y0, y1, z0, z1, row); return; } // Short, so that it can bend.
    for (let side = 0; side < 6; side++) {
      const k = side >> 1, up = side & 1, at = c.part.length, p = (k + 1) % 3, q = (k + 2) % 3, low = [x0, y0, z0], high = [x1, y1, z1];
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
        const v = [0, 0, 0]; v[k] = up ? high[k]! : low[k]!; v[p] = a ? high[p]! : low[p]!; v[q] = b ? high[q]! : low[q]!;
        c.position.push(...v); c.normal.push(k === 0 ? up * 254 - 127 : 0, k === 1 ? up * 254 - 127 : 0, k === 2 ? up * 254 - 127 : 0, 0); c.part.push(row); c.light?.push(128, 220, 128, 110);
      }
      c.index.push(...(up ? [at, at + 1, at + 2, INNER, at, at + 2, at + 3, INNER] : [at, at + 2, at + 1, INNER, at, at + 3, at + 2, INNER]));
    }
  };
  const steel = c.light ? rowOf("car_steel") : DARK, black = c.light ? rowOf("car_rubber") : DARK;
  box(-.62, .62, .28, .86, .97, 1, black); box(-.36, .22, .30, .66, 1.16, 1.52, black); box(-.30, .10, .66, .71, 1.22, 1.44, steel); box(.34, .54, .44, .68, 1.06, 1.30, black);
  box(-.34, .30, .26, .58, 1.54, 1.58, black); box(-.62, .62, .40, .51, 1.66, 1.70, steel); box(-.60, -.40, .40, .69, 1.08, 1.40, black); box(-.62, .62, .20, .27, 1, 1.72, black);
}

/** Takes away or darkens what broke. */
function shatter(c: Corners, { broken, seed }: CarWreck, { half }: CarBody): void {
  const gone = new Set(broken), kept: number[] = [];
  for (let i = 0; i < c.index.length; i += 4) {
    const v = [c.index[i]!, c.index[i + 1]!, c.index[i + 2]!], row = c.part[v[0]!]!, mid = (k: number): number => (c.position[v[0]! * 3 + k]! + c.position[v[1]! * 3 + k]! + c.position[v[2]! * 3 + k]!) / 3;
    const x = mid(0), y = mid(1), z = mid(2), side = x > 0 ? "left" : "right", nx = c.normal[v[0]! * 4]! / 127, nz = c.normal[v[0]! * 4 + 2]! / 127;
    // Lamps break in large shards: some stay in the frame, and a tail lamp keeps its upper end.
    const lamp = LAMP.has(row) && Math.abs(z) > half && gone.has(`${z > 0 ? "head" : "tail"}light-${side}`), shard = noise(Math.floor(x * 13 + y * 5) + seed % 91, Math.floor(y * 14 - x * 4), 0);
    if (lamp && (row === LENS || row === RED || !c.light) && shard > (z > 0 ? .22 : .45) && !(z < 0 && y > 1.05)) {
      if (row === LENS) continue;
      for (const corner of v) c.part[corner] = c.light ? EMPTY : DARK;
    } else if (clearCarPart(row, closeCar) && row !== LENS) {
      if (Math.abs(nx) > .7 ? gone.has(`side-window-${side}`) : nz < 0 && gone.has("rear-window")) continue;
      if (c.light && nz > .2 && Math.abs(nx) <= .7 && gone.has("windscreen")) for (const corner of v) c.part[corner] = CRACKED;
    }
    kept.push(...v, c.index[i + 3]!);
  }
  c.index = kept;
}

type Triple = [number, number, number];
type Turn = (x: number, y: number, z: number, out: Triple, slope?: boolean) => void;
/** Moves a part as a whole: it leans about z, turns about y and goes along. */
const stiff = (x: number, y: number, z: number, [dx, dy, dz]: readonly number[], turn: number, lean: number): Turn => {
  const ct = Math.cos(turn), st = Math.sin(turn), cl = Math.cos(lean), sl = Math.sin(lean);
  return (px, py, pz, out, slope) => {
    const a = slope ? px : px - x, b = slope ? py : py - y, c = slope ? pz : pz - z, ax = a * cl - b * sl, ay = a * sl + b * cl;
    out[0] = ax * ct + c * st; out[1] = ay; out[2] = c * ct - ax * st;
    if (!slope) { out[0] += x + dx!; out[1] += y + dy!; out[2] += z + dz!; }
  };
};

/** The wheels with their hubs, toed and leaned by the push, and the headlamps in their frames. */
function solids(folds: CarFolds, body: CarBody, seed: number): (sheet: number, x: number, y: number, z: number) => Turn | null {
  const moved: Triple = [0, 0, 0];
  const hubs = [0, 1, 2, 3].map((i) => {
    const s = i % 2 ? -1 : 1, x = s * body.track / 2, z = body.axles[i < 2 ? 0 : 1];
    folds.move("inner", x, .5, z, moved);
    const hard = Math.hypot(moved[0], moved[2]);
    return { x, z, turn: hard > .03 ? stiff(x, .3, z, [moved[0] * .8, 0, moved[2] * .8], s * Math.min(.42, hard * .9 + .08) * (moved[2] < 0 ? -1 : 1), s * Math.min(.22, hard * .5 + .04)) : null };
  });
  const lamps = [1, -1].map((s) => {
    const [ax, y, az] = LAMP_AT, x = s * ax * body.half, z = az * body.nose, near: Triple = [0, 0, 0], far: Triple = [0, 0, 0];
    folds.move("inner", x, y, z, moved); folds.move("inner", x - s * .14, y, z, near); folds.move("inner", x + s * .14, y, z, far);
    const push = -moved[2];
    return push < .01 ? null : stiff(x, y, z, [moved[0] - s * Math.min(.05, push * .25), 0, moved[2]], Math.max(-.6, Math.min(.6, Math.atan2(-(far[2] - near[2]) * s, .28))) + (noise(seed % 97, s, 1) - .5) * Math.min(.3, push), s * Math.min(.16, push * .4));
  });
  return (sheet, x, y, z) => sheet === LAMPS ? lamps[x > 0 ? 0 : 1]! : hubs.find((h) => Math.hypot(z - h.z, y - .3) < .36 && Math.abs(x - h.x) < .2)?.turn ?? null;
}

function bent(source: BufferGeometry, wreck: CarWreck, body: CarBody, right: boolean): Pick<BentCar, "lost" | "grow"> & { geometry: BufferGeometry } {
  const c = cornersOf(source), folds = new CarFolds(wreck, body), solid = solids(folds, body, wreck.seed);
  const middle = (i: number, k: number): number => (c.position[c.index[i]! * 3 + k]! + c.position[c.index[i + 1]! * 3 + k]! + c.position[c.index[i + 2]! * 3 + k]!) / 3;
  const those = (is: (triangle: number) => boolean): number[] => { const out: number[] = []; for (let i = 0; i < c.index.length; i += 4) if (is(i)) out.push(i); return out; };
  const outside = those((i) => SHEET.has(c.part[c.index[i]!]!));
  for (const { cut, near } of folds.seams()) cutAlong(c, cut, outside, (i) => near(middle(i, 0), middle(i, 1), middle(i, 2)));
  sort(c, folds);
  if (folds.front.most > .06 && source.getAttribute("carPart").count > 2000 && c.part.includes(PAINT)) bay(c);
  SHEETS.forEach((name, sheet) => { const cuts = folds.creases(name), own = cuts.length ? those((i) => c.index[i + 3] === sheet && (sheet !== INNER || Math.abs(middle(i, 0)) > .5 || middle(i, 2) > .95)) : []; for (const cut of cuts) cutAlong(c, cut, own); });
  halve(c, FINE, 3, (sheet) => sheet !== INNER && sheet < LAMPS);
  shatter(c, wreck, body);

  const from: number[] = [], to: number[] = [], flat: number[] = [], normal: number[] = [], part: number[] = [], light: number[] = [], index: number[] = [], crack: number[] = [];
  const places = new Map<number, Triple | null>(), known = new Map<number, number[]>(), sums: Triple[] = [], stays = new Int32Array(c.part.length).fill(-1);
  /** Where a corner goes with its sheet, or null where it stays. */
  const place = (v: number, sheet: number): Triple | null => {
    const key = v * 16 + sheet, was = places.get(key);
    if (was !== undefined) return was;
    const x = c.position[v * 3]!, y = c.position[v * 3 + 1]!, z = c.position[v * 3 + 2]!, out: Triple = [x, y, z];
    let goes = false;
    if (sheet >= LAMPS) { const turn = solid(sheet, x, y, z); if (turn) { turn(x, y, z, out); goes = true; } }
    else if (folds.move(SHEETS[sheet]!, x, y, z, out)) { out[0] += x; out[1] += y; out[2] += z; goes = true; }
    const at = goes ? out : null;
    places.set(key, at);
    return at;
  };
  const corner = (v: number, sheet: number, at: Triple, slope: Triple): number => {
    // Corners at one place share their slope up to a hard edge.
    const key = v * 16 + sheet, all = known.get(key) ?? [];
    for (const id of all) { const s = sums[id]!, l = Math.hypot(...s) || 1; if ((s[0] * slope[0] + s[1] * slope[1] + s[2] * slope[2]) / l > HARD) { s[0] += slope[0]; s[1] += slope[1]; s[2] += slope[2]; return id; } }
    all.push(sums.length); known.set(key, all);
    return add(v, at, slope);
  };
  const add = (v: number, at: ArrayLike<number>, slope: Triple): number => {
    const id = sums.length;
    sums.push([...slope]);
    for (let k = 0; k < 3; k++) { from.push(c.position[v * 3 + k]!); to.push(at[k]!); }
    for (let k = 0; k < 4; k++) { flat.push(c.normal[v * 4 + k]!); if (c.light) light.push(c.light[v * 4 + k]!); }
    part.push(c.part[v]!);
    crack.push(c.position[v * 3]! - (right ? -1 : 1) * BLOW[0], (c.position[v * 3 + 1]! - BLOW[1]) * PANE[0] + (c.position[v * 3 + 2]! - BLOW[2]) * PANE[1], 1 + wreck.seed % 61);
    return id;
  };
  const u: Triple = [0, 0, 0], w: Triple = [0, 0, 0], was: Triple = [0, 0, 0], now: Triple = [0, 0, 0];
  const cross = (a: ArrayLike<number>, b: ArrayLike<number>, d: ArrayLike<number>, out: Triple): number => {
    for (let k = 0; k < 3; k++) { u[k] = b[k]! - a[k]!; w[k] = d[k]! - a[k]!; }
    out[0] = u[1] * w[2] - u[2] * w[1]; out[1] = u[2] * w[0] - u[0] * w[2]; out[2] = u[0] * w[1] - u[1] * w[0];
    const l = Math.hypot(...out); if (l > 0) { out[0] /= l; out[1] /= l; out[2] /= l; }
    return l;
  };
  const start = (v: number): Triple => [c.position[v * 3]!, c.position[v * 3 + 1]!, c.position[v * 3 + 2]!], upright = (v: number): Triple => [c.normal[v * 4]! / 127, c.normal[v * 4 + 1]! / 127, c.normal[v * 4 + 2]! / 127];
  for (let i = 0; i < c.index.length; i += 4) {
    const sheet = c.index[i + 3]!, v = [c.index[i]!, c.index[i + 1]!, c.index[i + 2]!] as const, to3 = [place(v[0], sheet), place(v[1], sheet), place(v[2], sheet)] as const;
    if (!to3[0] && !to3[1] && !to3[2]) { for (const q of v) { if (stays[q]! < 0) stays[q] = add(q, start(q), upright(q)); index.push(stays[q]!); } continue; }
    const old = v.map(start), at = [to3[0] ?? old[0]!, to3[1] ?? old[1]!, to3[2] ?? old[2]!] as const, size = cross(old[0]!, old[1]!, old[2]!, was), grown = cross(at[0], at[1], at[2], now);
    v.forEach((q, k) => {
      const n = upright(q);
      // The slope turns as its triangle does.
      if (size > 1e-9 && grown > 1e-9) {
        const ax = was[1] * now[2] - was[2] * now[1], ay = was[2] * now[0] - was[0] * now[2], az = was[0] * now[1] - was[1] * now[0], co = was[0] * now[0] + was[1] * now[1] + was[2] * now[2];
        if (co < .999999) { const f = 1 / Math.max(.02, 1 + co), dot = (ax * n[0] + ay * n[1] + az * n[2]) * f, [x, y, z] = n; n[0] = x * co + ay * z - az * y + ax * dot; n[1] = y * co + az * x - ax * z + ay * dot; n[2] = z * co + ax * y - ay * x + az * dot; }
      }
      index.push(corner(q, sheet, at[k]!, n));
    });
  }
  for (const [i, [x, y, z]] of sums.entries()) { const m = 127 / (Math.hypot(x, y, z) || 1); normal.push(Math.round(x * m), Math.round(y * m), Math.round(z * m), flat[i * 4 + 3]!); }

  const geometry = new BufferGeometry(), position = new BufferAttribute(Float32Array.from(to), 3), slope = new BufferAttribute(Int8Array.from(normal), 4, true);
  geometry.setAttribute("position", position);
  geometry.setAttribute("normal", slope);
  geometry.setAttribute("carPart", new BufferAttribute(Uint8Array.from(part), 1));
  if (c.light) geometry.setAttribute("carLight", new BufferAttribute(Uint8Array.from(light), 4, true));
  if (part.includes(CRACKED)) geometry.setAttribute("carCrack", new BufferAttribute(Float32Array.from(crack), 3));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(index), 1));
  const mix = (into: Float32Array | Int8Array, a: ArrayLike<number>, b: ArrayLike<number>, share: number): void => { for (let i = 0; i < into.length; i++) into[i] = a[i]! + (b[i]! - a[i]!) * share; };
  const ends = (at: number[]): [number, number] => { let nose = -Infinity, tail = Infinity; for (let i = 0; i < part.length; i++) if (part[i] === PAINT) { nose = Math.max(nose, at[i * 3 + 2]!); tail = Math.min(tail, at[i * 3 + 2]!); } return [nose, tail]; };
  const [nose, tail] = ends(from), [nose1, tail1] = ends(to);
  return { geometry, lost: [nose - nose1, tail1 - tail], grow: (share) => {
    mix(position.array as Float32Array, from, to, share); mix(slope.array as Int8Array, flat, normal, share);
    position.needsUpdate = slope.needsUpdate = true;
  } };
}

/** Bends a model of a car, whose driver may sit on the `right`; the model itself stays as it is. */
export function bendCar(model: CarModel, wreck: CarWreck, body: CarBody, right = false): BentCar {
  const sheets = bent(model.body, wreck, body, right), glass = model.glass && bent(model.glass, wreck, body, right);
  let shown = 1;
  return { body: sheets.geometry, glass: glass?.geometry ?? null, lost: sheets.lost, grow: (share) => { if (share !== shown) { shown = share; sheets.grow(share); glass?.grow(share); } } };
}

// So many bent models stay ready, a level each; the one not drawn for longest goes first.
const BENT_MOST = 12;

/** The bent models of the crashed cars. `gone` hears the key of each that is given up. */
export class BentCars {
  private readonly debris = new Map<object, CrashPieces>();
  private readonly cars = new Map<string, BentCar>();
  private readonly wrecks = new WeakMap<object, number>();
  private count = 0;
  private readonly gone: (key: string) => void;

  constructor(gone: (key: string) => void) { this.gone = gone; }

  /** `model` bent as far as `share` says, made the first time a wreck is drawn at a level, and its key. */
  of(key: string, model: CarModel, { dents, body, share }: NonNullable<StreetCarPlacement["wreck"]>): readonly [string, CarModel, BentCar["lost"]?] {
    let n = this.wrecks.get(dents);
    if (n === undefined) this.wrecks.set(dents, n = ++this.count);
    const own = `${key}:crash${n}`, car = this.cars.get(own) ?? bendCar(model, dents, body, key.endsWith(":right"));
    this.cars.delete(own); this.cars.set(own, car); // Refresh insertion order when an older wreck comes back into view.
    if (share) car.grow(share);
    for (const [old, { body: sheet, glass }] of this.cars) {
      if (this.cars.size <= BENT_MOST) break;
      this.gone(old);
      sheet.dispose(); glass?.dispose(); this.cars.delete(old);
    }
    return share ? [own, car, car.lost] : [key, model]; // Until the blow it is only made ready.
  }

  fragments(cars: readonly StreetCarPlacement[], depth: { value: number[] }, list: Object3D[]): void {
    for (const [crash, pieces] of this.debris) if (!cars.some(c => c.debris?.crash === crash)) {
      pieces.dispose();
      this.debris.delete(crash);
    }
    for (const { debris, at } of cars) if (debris) {
      const { crash, bodies, time } = debris;
      let pieces = this.debris.get(crash);
      if (!pieces) {
        pieces = new CrashPieces(crashPieces(crash, bodies), CITY_UNIT, depth, crashStains(crash, bodies));
        this.debris.set(crash, pieces);
        for (const part of [pieces.mesh, ...pieces.pools]) {
          part.position.x += debris.at[0]; part.position.y += (debris.y ?? at[1]) + .003; part.position.z += debris.at[1];
          part.updateMatrixWorld();
        }
      }
      pieces.at(time, debris.sweep);
      list.push(pieces.mesh, ...pieces.pools.filter(m => m.visible));
    }
  }

  dispose(): void {
    for (const pieces of this.debris.values()) pieces.dispose();
    this.debris.clear();
    for (const { body, glass } of this.cars.values()) { body.dispose(); glass?.dispose(); }
    this.cars.clear();
  }
}
