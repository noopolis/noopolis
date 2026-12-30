// A galley of the arena as one model: hull, ram, stern, benches and fourteen oars, in metres, bow towards +X, the waterline
// at 0. Size, twelve rowers and the red and white paint after the ship found at Pisa (San Rossore C, first century); the
// sheathed ram after the small warship of Phanagoria; eye, curled stem and fan at the stern after Trajan's column and
// Pompeian paintings of sea fights. The oars turn on the bones of a skin, so a fleet is one draw.
import { boneCount, euler, mul, poseFloats, type Mat3 } from "../../../shared/layout/index.ts";
import { lookPart, tinted, type CityMesh } from "../../../shared/three/index.ts";
import { HULL } from "../layout/colosseum-ships-plan.ts";

type P = readonly [x: number, y: number, z: number];
const PITCH = "#2e2622", WHITE = "#e6dcc6", WOOD = "#8b6a45", INNER = "#6f5436", DECK = "#94734c", BRONZE = "#9c7436", RED = "#8e3226", EYE = "#1d1a18", OAR = "#b08d5e";
const HALF = HULL.wide / 2 - .06, RAIL = 1.58 - HULL.draught;
/** Where the oars pass the side, and how much of each is inside; the seats, the floor and the decks over the waterline. */
export const PORT = { y: .74, z: 1.24, inside: .95 } as const;
export const SEAT = .52, PLANKS = .08, DECKS = .72;
/** Where the port of oar `k` of a side is, from the bow to the stern. */
export const benchAt = (k: number): number => 1.7 - k * .95;
/** A rower sits this much nearer the bow than the port of the oar, and this far from the middle. */
export const SITS = { x: .42, z: .6 } as const;

const lift = (x: number, from: number, to: number): number => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t; };
const keelAt = (x: number): number => -HULL.draught + lift(-x, 3.4, 6.25) * 1.15 + lift(x, 4.6, 6.2) * .22;
const railAt = (x: number): number => RAIL + lift(-x, 2.6, 6.25) * .75 + lift(x, 3, 6.2) * .42;
export const beamAt = (x: number): number => HALF * Math.max(.02, 1 - Math.abs(x / 6.2) ** 3) ** .8;
/** A point of the side: `t` from the keel (0) to the rail (1), `out` metres off the planks. */
export function sideAt(x: number, t: number, side: number, out = 0): P {
  const a = t * Math.PI / 2, keel = keelAt(x);
  return [x, keel + (railAt(x) - keel) * (1 - Math.cos(a)) ** 1.05, side * (beamAt(x) * Math.sin(a) ** .75 + out)];
}

const turned = (points: readonly P[], outwards: P): readonly P[] => {
  const [a, b, c] = [points[0]!, points[1]!, points[2]!], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
  return n[0] * outwards[0] + n[1] * outwards[1] + n[2] * outwards[2] < 0 ? [...points].reverse() : points;
};
type Sink = Parameters<Parameters<typeof lookPart>[2]>[0];
type Paint = Parameters<Sink["face"]>[1];
const put = (m: Sink, points: readonly P[], paint: Paint, outwards: P, shade = 1): void => { m.face(turned(points, outwards).map((p) => [...p]), paint, shade); };

/** A bar through the given places, `wide` and `high` at each of them. */
function bar(m: Sink, places: readonly (readonly [at: P, wide: number, high: number])[], paint: Paint, shade = 1): void {
  const ring = places.map(([[x, y, z], wide, high], i): readonly P[] => {
    const a = places[Math.max(0, i - 1)]![0], b = places[Math.min(places.length - 1, i + 1)]![0], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, l = Math.hypot(...d) || 1;
    // Across the bar: level where it can be, and square to both.
    const side: P = Math.abs(d[2]) / l > .7 ? [1, 0, 0] : [0, 0, 1], up: P = [(d[1] * side[2] - d[2] * side[1]) / -l, (d[2] * side[0] - d[0] * side[2]) / -l, (d[0] * side[1] - d[1] * side[0]) / -l];
    return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, t]): P => [x + side[0] * wide * s! / 2 + up[0] * high * t! / 2, y + side[1] * wide * s! / 2 + up[1] * high * t! / 2, z + side[2] * wide * s! / 2 + up[2] * high * t! / 2]);
  });
  for (let i = 0; i + 1 < ring.length; i++) for (let k = 0; k < 4; k++) {
    const a = ring[i]!, b = ring[i + 1]!, q = (k + 1) % 4, c = places[i]![0], quad = [a[k]!, a[q]!, b[q]!, b[k]!], middle = [0, 1, 2].map((n) => quad.reduce((s, p) => s + p[n]!, 0) / 4 - (c[n]! + places[i + 1]![0][n]!) / 2);
    put(m, quad, paint, [middle[0]!, middle[1]!, middle[2]!], shade);
  }
  for (const [i, j] of [[0, 1], [ring.length - 1, ring.length - 2]] as const) { const p = places[i]![0], q = places[j]![0]; put(m, ring[i]!, paint, [p[0] - q[0], p[1] - q[1], p[2] - q[2]], shade); }
}

/** The bands of the side from the keel up: pitch under the water and a little over it, then the paint of the fleet. */
const BANDS: readonly (readonly [t: number, paint: Paint])[] = [[0, PITCH], [.2, PITCH], [.4, PITCH], [.58, PITCH], [.68, WHITE], [.78, tinted], [.87, tinted], [.94, WHITE], [1, WHITE]];
const STATIONS = Array.from({ length: 23 }, (_, i) => { const s = i / 11 - 1; return Math.sign(s) * (1 - (1 - Math.abs(s)) ** 1.35) * 6.18; });

function drawHull(m: Sink): void {
  for (const side of [-1, 1]) for (let i = 0; i + 1 < STATIONS.length; i++) {
    const a = STATIONS[i]!, b = STATIONS[i + 1]!, out: P = [0, -.1, side];
    for (let k = 0; k + 1 < BANDS.length; k++) put(m, [sideAt(a, BANDS[k]![0], side), sideAt(b, BANDS[k]![0], side), sideAt(b, BANDS[k + 1]![0], side), sideAt(a, BANDS[k + 1]![0], side)], BANDS[k + 1]![1], out);
    // The wale under the paint, the rail, and the planks inside.
    put(m, [sideAt(a, .6, side, .07), sideAt(b, .6, side, .07), sideAt(b, .67, side, .07), sideAt(a, .67, side, .07)], WOOD, out);
    put(m, [sideAt(a, .67, side, .07), sideAt(b, .67, side, .07), sideAt(b, .67, side), sideAt(a, .67, side)], WOOD, [0, 1, 0]);
    put(m, [sideAt(a, 1, side, .05), sideAt(b, 1, side, .05), sideAt(b, 1, side, -.07), sideAt(a, 1, side, -.07)], WOOD, [0, 1, 0]);
    put(m, [sideAt(a, .94, side, .05), sideAt(b, .94, side, .05), sideAt(b, 1, side, .05), sideAt(a, 1, side, .05)], RED, out);
    if (Math.abs(a) < 6.1 && Math.abs(b) < 6.1) put(m, [sideAt(a, .5, side, -.07), sideAt(b, .5, side, -.07), sideAt(b, 1, side, -.07), sideAt(a, 1, side, -.07)], INNER, [0, 0, -side], .8);
  }
  const within = (x: number, y: number, inset: number): number => { let t = .3; while (t < .99 && sideAt(x, t, 1)[1] < y) t += .01; return Math.max(.03, sideAt(x, t - .01, 1)[2] - inset); };
  const level = (x0: number, x1: number, y: number, paint: Paint, inset = .1): void => {
    const steps = 6, wide = (x: number): number => within(x, y, inset);
    for (let i = 0; i < steps; i++) { const a = x0 + (x1 - x0) * i / steps, b = x0 + (x1 - x0) * (i + 1) / steps; put(m, [[a, y, -wide(a)], [b, y, -wide(b)], [b, y, wide(b)], [a, y, wide(a)]], paint, [0, 1, 0], i % 2 ? .93 : 1); }
  };
  level(-3.5, 3.1, PLANKS, DECK, .04);
  level(3.1, 5.9, DECKS, DECK); level(-5.8, -3.5, DECKS, DECK);
  for (const [x, way] of [[3.1, -1], [-3.5, 1]] as const) put(m, [[x, PLANKS, -within(x, PLANKS, .05)], [x, PLANKS, within(x, PLANKS, .05)], [x, DECKS, within(x, DECKS, .05)], [x, DECKS, -within(x, DECKS, .05)]], INNER, [way, 0, 0], .8);
  for (let k = 0; k < HULL.oars; k++) { const x = benchAt(k) + SITS.x, wide = within(x - .13, SEAT - .06, .06); bar(m, [[[x, SEAT - .03, -wide], .26, .06], [[x, SEAT - .03, wide], .26, .06]], WOOD, .95); }
  drawEnds(m);
}

function drawEnds(m: Sink): void {
  // The ram at the waterline: a core and three fins, in bronze over the timber.
  bar(m, [[[5.5, -.06, 0], .34, .5], [[6.35, -.02, 0], .22, .42], [[6.98, .02, 0], .12, .3]], BRONZE, .95);
  for (const y of [-.13, .02, .17]) bar(m, [[[6.25, y, 0], .3, .05], [[7.1, y * .85 + .01, 0], .34, .035]], BRONZE, 1.05);
  // The stem over it, curled back at its head.
  const curl = (list: readonly (readonly [number, number, number])[], wide: number, paint: Paint): void => { bar(m, list.map(([x, y, h]) => [[x, y, 0], wide, h]), paint); };
  curl([[6.02, .1, .4], [6.12, .8, .34], [6.22, 1.5, .28], [6.5, 1.98, .24], [6.68, 2.3, .2], [6.5, 2.56, .17], [6.24, 2.5, .14], [6.2, 2.32, .1]], .15, RED);
  // The sternpost, bent in over the helmsman, with its fan of boards.
  curl([[-5.95, .75, .4], [-6.35, 1.5, .34], [-6.55, 2.1, .28], [-6.45, 2.65, .22], [-6.1, 3.02, .17]], .16, RED);
  for (let k = 0; k < 4; k++) { const a = .5 + k * .3; curl([[-6.4, 2.45, .1], [-6.3 - Math.cos(a) * .35 + .3, 2.75 + Math.sin(a) * .3, .13], [-6.1 - Math.cos(a) * .75 + .75, 2.95 + Math.sin(a) * .5, .11], [-5.75 - Math.cos(a) * .8 + .95, 3 + Math.sin(a) * .5, .04]], .07, k % 2 ? WHITE : tinted); }
  for (const side of [-1, 1]) {
    const round = (rx: number, rt: number, cx: number, out: number): P[] => Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return sideAt(cx + Math.cos(a) * rx, .81 + Math.sin(a) * rt, side, out); });
    put(m, round(.4, .085, 4.85, .035), RED, [.3, 0, side]); put(m, round(.33, .065, 4.85, .05), WHITE, [.3, 0, side]); put(m, round(.12, .06, 4.9, .065), EYE, [.3, 0, side]);
  }
}

/** Where the oars of the helm turn. */
export const STEER: P = [-4.75, 1.32, 1.12];
/** One oar as drawn: level, square to the ship, its middle at the port. */
function drawOar(m: Sink, [x, y, z]: P, side: number, inside: number, long: number, blade: number): void {
  const at = (d: number, dy = 0): P => [x, y + dy, z + side * d];
  bar(m, [[at(-inside), .05, .05], [at(-inside + .35), .07, .07], [at(long - blade), .06, .06]], OAR);
  bar(m, [[at(long - blade), .07, .05], [at(long - blade * .7), blade * .26, .035], [at(long), blade * .24, .02]], OAR, 1.04);
}

let ship: CityMesh | undefined, bones = 0;
/** The model of a galley; its bones: 1 the hull, 2 to 7 the oars on the left from the bow, 8 to 13 on the right, 14 and 15 the two at the helm. */
export function galley(): CityMesh {
  if (ship) return ship;
  const marks: number[] = [];
  const mesh = lookPart("colosseum/galley", [0, 1], (m) => {
    const part = (bone: number, draw: () => void): void => { const from = m.faces.length; draw(); for (let i = from; i < m.faces.length; i++) for (let k = 2; k < m.faces[i]!.points.length; k++) marks.push(bone, bone, bone); };
    part(1, () => { drawHull(m); });
    for (const [s, side] of [-1, 1].entries()) for (let k = 0; k < HULL.oars; k++) part(2 + s * HULL.oars + k, () => { drawOar(m, [benchAt(k), PORT.y, side * PORT.z], side, PORT.inside, HULL.oar - PORT.inside, .72); });
    for (const [s, side] of [-1, 1].entries()) part(14 + s, () => { drawOar(m, [STEER[0], STEER[1], side * STEER[2]], side, .75, 2.3, .95); });
  }, true);
  const buffer = new Float32Array(mesh.vertexCount * 2);
  marks.forEach((b, i) => { buffer[i * 2] = b; buffer[i * 2 + 1] = 0; });
  bones = marks.length;
  const joints = Array.from({ length: boneCount }, (): [number, number, number] => [0, 0, 0]);
  mesh.skin = { rest: { kind: "standing", joints, seat: 0, sitsOn: [], handEnds: [[0, 0, 0], [0, 0, 0]], toes: [[0, 0, 0], [0, 0, 0]] }, measures: { armZ: 0, legZ: 0, tune: 1, legR: 0 }, buffer };
  return ship = mesh;
}
/** How many corners the bones were set for; equal to the model's own, or the oars would hang wrong. */
export const markedCorners = (): number => bones;

/** How an oar stands: its blade `ahead` of the port (radians) and dipped under the level. */
export interface OarAt { readonly ahead: number; readonly dip: number }
/** The turn of an oar about its port. */
export const oarTurn = (side: number, { ahead, dip }: OarAt): Mat3 => mul(euler([0, 0, side * ahead]), euler([0, side * dip, 0]));
/** A point along an oar, `d` metres out from its port (inside below zero), in the ship's measure. */
export function alongOar(k: number, side: number, oar: OarAt, d: number): P {
  const r = oarTurn(side, oar), z = side * d;
  return [benchAt(k) + r[2] * z, PORT.y + r[5] * z, side * PORT.z + r[8] * z];
}

/** The bones of a ship that rolls by `list`, is `sunk` and has these oars, the left ones first. */
export function galleyPose(list: number, sunk: number, pitch: number, oars: readonly OarAt[], helm: number, out = new Float32Array(poseFloats)): Float32Array {
  const hull = euler([pitch, list, 0]);
  const set = (b: number, r: Mat3, [x, y, z]: P): void => {
    // About the port first, then with the hull.
    const all = mul(hull, r), px = x - (r[0] * x + r[1] * y + r[2] * z), py = y - (r[3] * x + r[4] * y + r[5] * z), pz = z - (r[6] * x + r[7] * y + r[8] * z), t = [0, 1, 2].map((n) => hull[n * 3]! * px + hull[n * 3 + 1]! * py + hull[n * 3 + 2]! * pz);
    for (let n = 0; n < 3; n++) { const o = b * 12 + n * 4; out[o] = all[n * 3]!; out[o + 1] = all[n * 3 + 1]!; out[o + 2] = all[n * 3 + 2]!; out[o + 3] = t[n]! - (n === 1 ? sunk : 0); }
  };
  set(1, [1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0]);
  for (const [s, side] of [-1, 1].entries()) {
    for (let k = 0; k < HULL.oars; k++) set(2 + s * HULL.oars + k, oarTurn(side, oars[s * HULL.oars + k]!), [benchAt(k), PORT.y, side * PORT.z]);
    set(14 + s, oarTurn(side, { ahead: -1.02 + helm * side * .16, dip: .78 }), [STEER[0], STEER[1], side * STEER[2]]);
  }
  return out;
}
/** Where the helmsman holds the oar of a side. */
export const HELM_GRIP = { x: STEER[0] + .45, y: STEER[1] + .5, z: .82 } as const;
/** A place on a rolled and sunken ship, in the ship's level measure. */
export function aboard([x, y, z]: P, list: number, sunk: number): P { return [x, y * Math.cos(list) - z * Math.sin(list) - sunk, y * Math.sin(list) + z * Math.cos(list)]; }
