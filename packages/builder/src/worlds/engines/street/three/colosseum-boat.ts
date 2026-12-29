// A galley of the arena for near eyes, as carpenters build one: strakes with their seams on ribs, wales, a cap on the side, decks
// and benches of boards, a port with its sleeve, thole and loop for each oar, the cutwater with its sheathed ram, the curled
// stem and the fan at the stern. Form and paint are those of the plain ship (colosseum-ships-hull.ts), so one can take the
// place of the other. After the ship of Pisa and its reconstruction, the rebuilt trireme Olympias and the reliefs of ships on
// Trajan's column. Metres, bow towards +X, the waterline at 0.
import { StoneMesh, type P3, type StoneArrays, type StoneFinish, type StoneKind } from "../../../shared/three/index.ts";
import { HULL } from "../layout/colosseum-ships-plan.ts";
import { benchAt, DECKS, PLANKS, PORT, SEAT, sideAt, SITS, STEER } from "./colosseum-ships-hull.ts";

/** How fine a boat is made: every timber, or what shows from ten metres on. */
export type BoatFine = 0 | 1;
type Profile = readonly (readonly [x: number, y: number, open?: number])[];
type Light = NonNullable<StoneFinish["light"]>;
const seedOf = (n: number): number => { const s = Math.sin(n * 78.23 + 2.1) * 43758.5453; return s - Math.floor(s); };
const minus = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const place = ([x = 0, y = 0, z = 0]: readonly number[]): P3 => [x, y, z];
const made = (kind: StoneKind, seed = .5, light: Light = 1): StoneFinish => ({ kind, seed, light });

/** A smooth line through points, `n` pieces between two; the numbers after the place go with it. */
function smooth(points: readonly (readonly number[])[], n: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(points.length - 1, i + 2)]!];
    for (let k = 0; k < n; k++) { const t = k / n; out.push(b.map((v, j) => .5 * (2 * v + (c[j]! - a[j]!) * t + (2 * a[j]! - 5 * v + 4 * c[j]! - d[j]!) * t * t + (3 * v - a[j]! - 3 * c[j]! + d[j]!) * t ** 3))); }
  }
  return [...out, [...points.at(-1)!]];
}
const ROUND = (n: number): Profile => Array.from({ length: n }, (_, i) => [Math.cos(i * 2 * Math.PI / n) / 2, Math.sin(i * 2 * Math.PI / n) / 2] as const);
/** A squared timber with its edges taken off. */
const BEAM: Profile = [[-.5, -.38], [-.38, -.5], [.38, -.5], [.5, -.38], [.5, .38], [.38, .5], [-.38, .5], [-.5, .38]];

/** Draws a section along a line of places, `wide` across it and `high` upright to both, and closes its ends. */
function sweep(m: StoneMesh, line: readonly (readonly number[])[], section: Profile, finish: StoneFinish, across: P3 = [0, 0, 1]): void {
  const frames = line.map(([x = 0, y = 0, z = 0, wide = .1, high = wide], i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, way = unit(minus(place(b), place(a))), up = unit(cross(across, way)), side = cross(way, up);
    return (u: number, v: number): P3 => [x + side[0] * u * wide + up[0] * v * high, y + side[1] * u * wide + up[1] * v * high, z + side[2] * u * wide + up[2] * v * high];
  });
  m.moulding(section, frames, finish, true);
  for (const [i, j] of [[0, 1], [line.length - 1, line.length - 2]] as const) {
    const n = unit(minus(place(line[i]!), place(line[j]!))), ring = section.map(([u, v]) => frames[i]!(u, v));
    m.face(ring, finish, ring.map(() => n));
  }
}
/** A ring round `at` that looks along `n`. */
function loop(m: StoneMesh, at: P3, n: P3, r: number, thick: number, finish: StoneFinish, parts: number): void {
  const u = unit(cross(Math.abs(n[1]) > .9 ? [1, 0, 0] : [0, 1, 0], n)), v = cross(n, u), line = Array.from({ length: parts + 1 }, (_, i) => { const a = i / parts * Math.PI * 2; return [...[0, 1, 2].map((k) => at[k]! + (u[k]! * Math.cos(a) + v[k]! * Math.sin(a)) * r), thick, thick]; });
  sweep(m, line, ROUND(5), finish, n);
}

/** The strakes from the keel up, as shares of the side: all as wide as each other in the middle of the ship. */
const STRAKES = ((): readonly number[] => {
  const steps = 200, run = [0];
  for (let i = 1; i <= steps; i++) run.push(run[i - 1]! + Math.hypot(...minus(sideAt(0, i / steps, 1), sideAt(0, (i - 1) / steps, 1))));
  const count = Math.round(run.at(-1)! / .165);
  return Array.from({ length: count + 1 }, (_, k) => run.findIndex((d) => d >= run.at(-1)! * k / count - 1e-9) / steps);
})();
/** What the side is painted with at a share of its height, as on the plain ship. */
const paintAt = (t: number): StoneKind => t < .58 ? "pitch" : t < .68 ? "white" : t < .88 ? "fleet" : "white";
const stations = (n: number): number[] => Array.from({ length: n }, (_, i) => { const s = 2 * i / (n - 1) - 1; return Math.sign(s) * (1 - (1 - Math.abs(s)) ** 1.35) * 6.18; });
/** How deep the inside lies in the shade of the sides. */
const inside: Light = ([, y]) => .42 + .5 * Math.min(1, Math.max(0, y - PLANKS) / 1);

function drawSides(m: StoneMesh, fine: BoatFine): void {
  const along = stations(fine ? 15 : 31), bands = fine ? [0, .3, .58, .68, .88, 1] : STRAKES;
  const slope = (x: number, t: number, side: number): P3 => { const e = .02, x0 = Math.max(-6.17, Math.min(6.17, x)), t0 = Math.max(.03, Math.min(.98, t)), n = unit(cross(minus(sideAt(x0 + e, t0, side), sideAt(x0 - e, t0, side)), minus(sideAt(x0, t0 + e, side), sideAt(x0, t0 - e, side)))); return n[2] * side < 0 ? [-n[0], -n[1], -n[2]] : n; };
  const strip = (a: number, b: number, from: number, to: number, side: number, out: number, finish: StoneFinish, inward = false): void => {
    const corners = [[a, from], [b, from], [b, to], [a, to]] as const;
    m.face(corners.map(([x, t]) => sideAt(x, t, side, out)), finish, corners.map(([x, t]) => { const n = slope(x, t, side); return inward ? [-n[0], -n[1], -n[2]] : n; }), undefined, [0, 0, 1, 1]);
  };
  for (const side of [-1, 1]) for (let i = 0; i + 1 < along.length; i++) {
    const [a, b] = [along[i]!, along[i + 1]!];
    // Under the wale and near the water the side lies in its own shade.
    for (let k = 0; k + 1 < bands.length; k++) { const [t0, t1] = [bands[k]!, bands[k + 1]!]; strip(a, b, t0, t1, side, 0, made(paintAt((t0 + t1) / 2), seedOf(k * 3 + side), ([, y]) => .62 + .38 * Math.min(1, Math.max(0, y + .1) / .5))); }
    if (Math.abs(a) < 5.95 && Math.abs(b) < 5.95) for (let k = 0, inner = fine ? [.45, 1] : STRAKES.filter((t) => t > .42); k + 1 < inner.length; k++) strip(a, b, inner[k]!, inner[k + 1]!, side, -.07, made("oakX", seedOf(k * 7 + side * 3), inside), true);
  }
  for (const side of [-1, 1]) {
    const line = (t: number, out: number, wide: number, high: number): number[][] => [-6.1, ...along.filter((x) => Math.abs(x) < 6), 6.1].map((x) => [...sideAt(x, t, side, out), wide, high]);
    sweep(m, line(.635, .035, .085, .1), BEAM, made("oakX", .3 + side * .1), [0, 0, side]);
    if (!fine) sweep(m, line(.905, .015, .045, .06), BEAM, made("oakX", .6 + side * .1), [0, 0, side]);
    sweep(m, line(1, -.012, .15, .055), BEAM, made("red", .4 + side * .2), [0, 0, side]);
  }
}

/** Half the width inside the side at a height. */
const within = (x: number, y: number, inset: number): number => { let t = .3; while (t < .99 && sideAt(x, t, 1)[1] < y) t += .01; return Math.max(.03, sideAt(x, t - .01, 1)[2] - inset); };

function drawInside(m: StoneMesh, fine: BoatFine): void {
  const up: P3[] = [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]];
  // The floor between the benches: boards along the ship. The decks at both ends: boards across it.
  const boards = fine ? 3 : 9;
  for (let k = 0; k < boards; k++) for (let i = 0; i < 6; i++) {
    const [a, b] = [i, i + 1].map((q) => -3.5 + 6.6 * q / 6) as [number, number], [s, t] = [k, k + 1].map((q) => 2 * q / boards - 1) as [number, number], z = (x: number, f: number): number => within(x, PLANKS, .04) * f;
    m.face([[a, PLANKS, z(a, t)], [b, PLANKS, z(b, t)], [b, PLANKS, z(b, s)], [a, PLANKS, z(a, s)]], made("oakX", seedOf(k + 40), ([x, , at]) => .5 + .22 * (1 - Math.abs(at) / within(x, PLANKS, .04))), up, undefined, [1, 1, 0, 0]);
  }
  for (const [from, to] of [[3.1, 5.9], [-5.8, -3.5]] as const) {
    const n = fine ? 5 : Math.round((to - from) / .175);
    for (let i = 0; i < n; i++) { const [a, b] = [i, i + 1].map((q) => from + (to - from) * q / n) as [number, number], [p, q] = [within(a, DECKS, .08), within(b, DECKS, .08)]; m.face([[a, DECKS, p], [b, DECKS, q], [b, DECKS, -q], [a, DECKS, -p]], made("oakZ", seedOf(i + from * 9), .88), up, undefined, [0, 1, 1, 0]); }
    const x = from > 0 ? from : to, w = [within(x, PLANKS, .05), within(x, DECKS, .05)], way = from > 0 ? -1 : 1, n1: P3 = [way, 0, 0];
    m.face([[x, PLANKS, -w[0]!], [x, PLANKS, w[0]!], [x, DECKS, w[1]!], [x, DECKS, -w[1]!]], made("oakZ", .7, inside), [n1, n1, n1, n1]);
    sweep(m, [[x + way * .02, DECKS - .02, -w[1]!, .07, .09], [x + way * .02, DECKS - .02, w[1]!, .07, .09]], BEAM, made("oakZ", .2, .8), [1, 0, 0]);
  }
  for (let k = 0; k < HULL.oars; k++) {
    const x = benchAt(k) + SITS.x, wide = within(x - .13, SEAT - .06, .05);
    sweep(m, [[x, SEAT - .028, -wide, .27, .055], [x, SEAT - .028, wide, .27, .055]], BEAM, made("oakZ", seedOf(k + 90), ([, y]) => y > SEAT - .03 ? .92 : .4), [1, 0, 0]);
    if (fine) continue;
    // A post under the bench, and the bar for the feet: rowers look astern.
    sweep(m, [[x, PLANKS, 0, .07, .07], [x, SEAT - .055, 0, .06, .06]], BEAM, made("oakY", seedOf(k + 120), .5));
    for (const z of [-1, 1]) sweep(m, [[x - .74, PLANKS + .1, z * .28, .05, .05], [x - .74, PLANKS + .1, z * .92, .05, .05]], ROUND(6), made("oakZ", seedOf(k + 60), .55), [1, 0, 0]);
  }
  if (fine) return;
  // Ribs, two between each pair of ports.
  for (let k = -1; k < HULL.oars * 2 + 1; k++) for (const side of [-1, 1]) {
    const x = benchAt(0) + .24 + .475 - k * .475, line = [.5, .6, .72, .85, .97].map((t) => [...sideAt(x, t, side, -.1), .055, .07]);
    sweep(m, line, BEAM, made("oakY", seedOf(k * 5 + side), inside), [1, 0, 0]);
  }
}

/** Where each oar goes through the side: the hole in its ring of wood, and within, the thole with the loop that holds the oar. */
function drawPorts(m: StoneMesh, fine: BoatFine): void {
  for (let k = 0; k < HULL.oars; k++) for (const side of [-1, 1]) {
    const x = benchAt(k), n: P3 = [0, .1, side], z = side * (within(x, PORT.y, 0) + .012), dot = (r: number, out: number, kind: StoneKind, light: number): void => { const parts = fine ? 8 : 16, ring = Array.from({ length: parts }, (_, i): P3 => { const a = i / parts * Math.PI * 2; return [x + Math.cos(a) * r, PORT.y + Math.sin(a) * r, z + side * out]; }); m.face(ring, made(kind, .3, light), ring.map(() => unit(n))); };
    dot(.115, 0, "black", .3);
    if (fine) continue;
    loop(m, [x, PORT.y, z + side * .01], n, .125, .045, made("leather", .4, .8), 14);
    const pin: P3 = [x + .075, PORT.y, side * (PORT.z - .24)];
    sweep(m, [[pin[0], PORT.y - .22, pin[2], .05, .05], [pin[0], PORT.y + .05, pin[2], .042, .042], [pin[0], PORT.y + .19, pin[2], .034, .034]], ROUND(8), made("oakY", seedOf(k + 200), .8));
    sweep(m, [[x - .16, PORT.y - .16, pin[2] + side * .05, .12, .1], [x + .24, PORT.y - .16, pin[2] + side * .05, .12, .1]], BEAM, made("oakX", seedOf(k + 210), .7), [0, 0, side]);
    loop(m, [x + .03, PORT.y + .035, pin[2]], [.25, .35, side], .078, .02, made("rope", .5, .8), 10);
  }
}

function drawBow(m: StoneMesh, fine: BoatFine): void {
  const n = fine ? 3 : 6;
  // The stem rises from the cutwater and curls back; its front is taken off to an edge.
  const WEDGE: Profile = [[-.5, .5], [-.5, -.1], [-.16, -.5], [.16, -.5], [.5, -.1], [.5, .5]];
  const stem = smooth([[5.86, -.12, 0, .2, .36], [6.03, .16, 0, .17, .42], [6.12, .8, 0, .15, .34], [6.22, 1.5, 0, .14, .28], [6.46, 1.98, 0, .13, .24], [6.62, 2.3, 0, .13, .2], [6.52, 2.56, 0, .13, .17], [6.27, 2.56, 0, .13, .14], [6.17, 2.41, 0, .13, .1], [6.26, 2.3, 0, .13, .06], [6.36, 2.35, 0, .13, .035]], n);
  sweep(m, stem, WEDGE, made("red", .35));
  for (const side of [-1, 1]) if (!fine) loop(m, [6.33, 2.38, side * .062], [0, 0, side], .055, .03, made("white", .5), 10);
  // The sheath of bronze: it holds the foot of the stem and the wales, narrows, and ends in three fins across an upright edge.
  const plate = [5.12, 5.4, 5.7, 5.95, 6.1, 6.36], share = (x: number, y: number): number => { let t = 0; while (t < .98 && sideAt(x, t, 1)[1] < y) t += .01; return t; };
  for (const side of [-1, 1]) for (let i = 0; i + 1 < plate.length; i++) {
    const [c, d] = [plate[i]!, plate[i + 1]!], top = (x: number): number => .3 + .16 * Math.max(0, (x - 5.12) / 1) ** 2, rows = [0, .34, .67, 1], q = (x: number, r: number): P3 => { const from = Math.min(x, 6.1), [, y, z] = sideAt(from, share(from, top(from)) * r, side, .02 + .05 * (from - 5.12)); return x > from ? [x, -.22 + .5 * r, side * .098] : [x, y, z]; };
    for (let k = 0; k + 1 < rows.length; k++) m.face([q(c, rows[k]!), q(d, rows[k]!), q(d, rows[k + 1]!), q(c, rows[k + 1]!)], made("bronze", .4), [c, d, d, c].map(() => unit([.3, -.25 + .3 * rows[k]!, side])));
  }
  const SHEATH: Profile = [[-.5, .42], [-.36, .5], [.36, .5], [.5, .42], [.42, -.3], [.2, -.5], [-.2, -.5], [-.42, -.3]];
  sweep(m, smooth([[5.9, .02, 0, .46, .82], [6.15, .02, 0, .32, .72], [6.45, .02, 0, .2, .5], [6.74, .03, 0, .13, .4], [7.0, .035, 0, .085, .4]], n), SHEATH, made("bronze", .4));
  const FIN: Profile = [[-.5, .12], [-.42, .5], [.42, .5], [.5, .12], [.5, -.12], [.42, -.5], [-.42, -.5], [-.5, -.12]];
  for (const y of [-.12, .035, .19]) sweep(m, smooth([[6.0, y * .8 - .02, 0, .4, .075], [6.5, y, 0, .3, .06], [6.95, y + .012, 0, .37, .045], [7.12, y + .016, 0, .4, .03]], n), FIN, made("bronze", .6));
  sweep(m, [[7.03, -.17, 0, .06, .07], [7.05, .04, 0, .05, .08], [7.03, .25, 0, .06, .07]], BEAM, made("bronze", .5));
  for (const side of [-1, 1]) if (!fine) for (const [x, y] of [[5.2, .2], [5.2, .02], [5.2, -.16], [5.62, .24], [5.98, .32]] as const) loop(m, [x, y, side * (within(x, y, 0) + .035 + .05 * (x - 5.12))], [.25, -.1, side], .012, .018, made("bronze", .2), 6);
  // The eye, with its lid drawn out to a point behind.
  for (const side of [-1, 1]) {
    const lid = (wide: number, high: number, cx: number, cy: number, out: number, kind: StoneKind, drawn = 1): void => {
      const parts = fine ? 10 : 28, ring = Array.from({ length: parts }, (_, i): P3 => { const a = i / parts * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return sideAt(cx + c * wide * (c < 0 ? 1 + .18 * drawn : 1), cy + s * high * (1 - .42 * drawn * c * c * (c < 0 ? 1.3 : .8)), side, out); });
      m.face(ring, made(kind, .5), ring.map(() => unit([.24, 0, side])));
    };
    lid(.42, .094, 4.85, .81, .012, "red"); lid(.37, .078, 4.85, .81, .017, "black"); lid(.335, .064, 4.85, .81, .022, "white"); lid(.118, .061, 4.9, .812, .027, "fleet", 0); lid(.062, .032, 4.91, .812, .032, "black", 0);
  }
}

function drawStern(m: StoneMesh, fine: BoatFine): void {
  const n = fine ? 3 : 6, POST: Profile = [[-.5, .4], [-.38, .5], [.38, .5], [.5, .4], [.4, -.5], [-.4, -.5]];
  sweep(m, smooth([[-5.78, .42, 0, .2, .42], [-6.08, .95, 0, .18, .4], [-6.38, 1.5, 0, .17, .34], [-6.56, 2.05, 0, .16, .28], [-6.52, 2.5, 0, .15, .24]], n), POST, made("red", .65));
  // The fan: boards that part from the head of the post, bend forward over the helmsman and turn down at their tips.
  for (let k = 0; k < 5; k++) {
    const a = .12 + k * .27, long = 1.1 - .08 * Math.abs(k - 2.4), line: number[][] = [[-6.52, 2.32, 0, .13 - k * .012, .1], [-6.5 + (4 - k) * .03, 2.6, 0, .11 - k * .01, .14]];
    for (const [far, bend, wide] of [[.36, .75, .15], [.42, .22, .145], [.3, -.25, .1], [.16, -.75, .04]] as const) { const from = line.at(-1)!; line.push([from[0]! + Math.cos(a + bend) * far * long, from[1]! + Math.sin(a + bend) * far * long, 0, .055 + wide * .1, wide]); }
    sweep(m, smooth(line, n), BEAM, made(k % 2 ? "white" : "fleet", .2 + k * .15));
  }
  for (const side of [-1, 1]) { const at: P3 = [-6.45, 2.36, side * .09]; if (!fine) { loop(m, at, [0, 0, side], .1, .035, made("bronze", .5), 14); const ring = Array.from({ length: 12 }, (_, i): P3 => { const a = i * Math.PI / 6; return [at[0] + Math.cos(a) * .1, at[1] + Math.sin(a) * .1, at[2]]; }); m.face(ring, made("fleet", .5), ring.map((): P3 => [0, 0, side])); } }
  // The beam that carries both steering oars, with their lashings.
  const [x, y, z] = STEER;
  sweep(m, [[x + .02, y - .12, -z - .12, .13, .12], [x + .02, y - .12, z + .12, .13, .12]], BEAM, made("oakZ", .45, .9), [1, 0, 0]);
  if (!fine) for (const side of [-1, 1]) for (const k of [-1, 0, 1]) loop(m, [x, y - .05, side * (z + k * .035)], [0, .15, side], .1, .024, made("rope", .5 + k * .1, .85), 10);
}

/** Ropes: a coil on the fore deck, its end made fast at the stem, and a line that hangs along each side aft. */
function drawRopes(m: StoneMesh): void {
  const coil = Array.from({ length: 43 }, (_, i) => { const a = i / 12 * Math.PI * 2, r = .2 - .012 * (i % 12) / 12; return [4.1 + Math.cos(a) * r, DECKS + .015 + Math.floor(i / 12) * .024 + (i % 12) / 12 * .024, .3 + Math.sin(a) * r, .028, .028]; });
  sweep(m, coil, ROUND(5), made("rope", .4, ([, y]) => .55 + .4 * Math.min(1, (y - DECKS) / .1)), [0, 1, 0]);
  sweep(m, smooth([[...coil.at(-1)!], [4.5, DECKS + .03, .12, .028, .028], [5.2, DECKS + .02, -.05, .028, .028], [5.7, 1.2, 0, .028, .028], [6.02, 1.42, .02, .028, .028]], 5), ROUND(5), made("rope", .6), [0, 0, 1]);
  for (const k of [0, 1, 2]) loop(m, [6.17 + k * .008, 1.38 + k * .03, 0], [.15, 1, 0], .165, .028, made("rope", .5 + k * .1), 14);
  for (const side of [-1, 1]) sweep(m, smooth([[-2.9, ...sideAt(-2.9, 1, side, .02).slice(1), .022, .022], [-3.5, sideAt(-3.5, 1, side)[1] - .16, sideAt(-3.5, .9, side, .03)[2], .022, .022], [-4.1, ...sideAt(-4.1, 1, side, .02).slice(1), .022, .022]], 6), ROUND(5), made("rope", .3), [0, 0, side]);
}

export function boatHull(fine: BoatFine): StoneArrays {
  const m = new StoneMesh();
  drawSides(m, fine); drawInside(m, fine); drawPorts(m, fine); drawBow(m, fine); drawStern(m, fine);
  if (!fine) drawRopes(m);
  return m.arrays();
}
/** An oar with its port at 0, its blade towards +Z: a round loom, a leaf-shaped blade, the leather that keeps water out of the port. */
export function boatOar(fine: BoatFine, long: number, within_: number, blade: number, wide: number): StoneArrays {
  const m = new StoneMesh(), n = fine ? 5 : 8, end = long - blade;
  sweep(m, [[0, 0, -within_, .034, .034], [0, 0, -within_ + .42, .036, .036], [0, 0, -within_ + .46, .062, .062], [0, 0, 0, .066, .066], [0, 0, end * .6, .06, .06], [0, 0, end + .05, .05, .046]], ROUND(n), made("oakZ", .5), [1, 0, 0]);
  const LEAF: Profile = [[-.5, 0], [-.2, -.5], [.2, -.5], [.5, 0], [.2, .5], [-.2, .5]];
  sweep(m, smooth([[0, 0, end - .04, .05, .044], [0, 0, end + blade * .22, wide * .72, .036], [0, 0, end + blade * .6, wide, .028], [0, 0, long - .03, wide * .92, .02], [0, 0, long, wide * .7, .014]], fine ? 1 : 3), LEAF, made("oakZ", .8), [1, 0, 0]);
  if (!fine) { sweep(m, [[0, 0, -.03, .2, .2], [0, 0, .07, .16, .16], [0, 0, .17, .085, .085]], ROUND(10), made("leather", .6, .8), [1, 0, 0]); for (const d of [-.27, -.24, -.21]) loop(m, [0, 0, d], [0, 0, 1], .036, .02, made("rope", .5), 8); }
  return m.arrays();
}
