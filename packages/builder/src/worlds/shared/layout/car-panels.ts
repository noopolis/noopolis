// How the sheets of a car fold when its outline is pushed in (car-shell.ts). Steel hardly stretches: a sheet stays as long
// as it was and breaks along straight lines, so the bonnet stands up in a ridge, a wing gets sharp creases before its wheel
// and a door is pressed in between its edges. Sheets part where they end; plastic bumpers crack and one end hangs. Every
// sheet has the straight lines it breaks along, and between them it moves almost flat. Metres in the car's own frame.
import { acrossFace, carFace, carOutline, type CarBody, type CarWreck, type Face } from "./car-shell.ts";

/** The sheets that move on their own; `inner` is all that stands behind them. */
export type CarPanel = "bonnet" | "wing" | "door" | "quarter" | "hatch" | "front-bumper" | "front-loose" | "rear-bumper" | "rear-loose" | "inner";
/** A plane a x + b y + c z = d a sheet is cut along. */
export type CarCut = readonly [a: number, b: number, c: number, d: number];

// Where the sheets end on the measured small hatchback; another body has them at the same shares of its size.
const SIZE = { half: .8125, nose: 1.94, tail: -1.95 };
const HINGE = .95, LIP = 1.80, EDGE = [.86, .640, 1.715, .570] as const, DOOR = [.735, -.62] as const, HATCH = [.60, -1.68] as const;
const BUMPER = { top: .566, arm: 1.28, rearTop: .62, rearArm: -1.45 }, ROOF = 1.40;
// Behind a pushed face every metre takes up so much of the push; a sheet folds shut to that share of its length.
const TAKES = .68, SOFT = .5, KNOTS = 8;
// The creases of a wing lean back by so much of their height.
const LEAN = .22;
// Between the great folds a sheet has small slanted ones: how far apart (m), and how deep as a share of that. Before the
// lip of a bonnet, where it met something, they lie much closer.
const SMALL = .46, CLOSE = .17, SHALLOW = .017;

type Line = readonly (readonly [number, number])[];
const on = (line: Line, t: number): number => {
  if (t <= line[0]![0]) return line[0]![1];
  for (let i = 1; i < line.length; i++) { const [a, u] = line[i - 1]!, [b, v] = line[i]!; if (t <= b) return u + (v - u) * (t - a) / (b - a); }
  return line.at(-1)![1];
};
// The creases of a wing and of the sheet behind a rear wheel, from the face (0) to where it is whole (1): out and in.
const PLEATS: Line = [[0, -.10], [.20, .9], [.46, -.12], [.72, 1], [1, 0]];
// How much of a push at bumper height reaches each height: at the side, and at the tail.
const SIDE_UP: Line = [[.16, .62], [.40, 1], [.64, .93], [.86, .55], [1, .34], [ROOF, 0]], TAIL_UP: Line = [[.62, 1], [.80, .66], [1, .24], [1.2, 0]], CORNER_UP: Line = [[.62, 1], [.90, .55], [1.05, .28], [ROOF, 0]];
// A crack through a bumper runs in a zigzag: height, and how far beside its line (m).
const CRACK: Line = [[.10, .02], [.26, -.03], [.34, .035], [.43, -.03], [.50, .03], [.70, -.01]];

interface End { readonly face: Face; readonly push: Line; readonly most: number; readonly hit: number; readonly loose: 1 | -1 | 0; readonly crack: number }

/** The folds of one wreck: which sheet a place belongs to, where each sheet is cut, and where any point of it goes. */
export class CarFolds {
  readonly front: End; readonly rear: End;
  private readonly sides: readonly [Face, Face];
  private readonly beams: readonly [Line, Line];
  private readonly kx: number; private readonly kz: number; private readonly ky: number;
  private readonly chance: readonly number[];
  private readonly body: CarBody;

  constructor(wreck: CarWreck, body: CarBody) {
    const ring = carOutline(body), { half, nose, tail } = body, s = wreck.seed;
    this.body = body; this.kx = SIZE.half / half; this.kz = SIZE.nose / nose; this.ky = SIZE.tail / tail;
    this.chance = [0, 1, 2, 3, 4].map((i) => { const v = Math.sin((s % 9973) * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); });
    const end = (sign: 1 | -1): End => {
      const face = carFace(ring, wreck, 0, sign, -half, half);
      let hit = 0, most = 0;
      const at = (x: number): number => acrossFace(face.push, (x + half) / (2 * half));
      for (let i = 1; i < 48; i++) { const x = (i / 24 - 1) * half, c = at(x); if (c > most + .004) { most = c; hit = x; } }
      const flat = at(-half * .6) > most * .8 && at(half * .6) > most * .8; // A wall has no deepest place: the bonnet chooses one.
      if (flat) hit = (this.chance[0]! - .5) * half * .7;
      const knots = [...Array.from({ length: KNOTS + 1 }, (_, i) => (i / KNOTS * 2 - 1) * half * .9).filter((x) => Math.abs(x - hit) > half * .12), hit].sort((a, b) => a - b);
      const left = at(half * .6), right = at(-half * .6), side = Math.abs(left - right) > .03 ? left > right : this.chance[1]! > .5;
      return { face, push: knots.map((x) => [x, at(x)] as const), most, hit, loose: Math.max(left, right) > .14 ? side ? 1 : -1 : 0, crack: half * (.44 + this.chance[2]! * .12) };
    };
    this.front = end(1); this.rear = end(-1);
    const beam = (sign: 1 | -1): Face => carFace(ring, wreck, 1, sign, tail, nose);
    this.sides = [beam(1), beam(-1)];
    const line = (face: Face): Line => Array.from({ length: 21 }, (_, i) => [tail + (nose - tail) * i / 20, acrossFace(face.push, i / 20)]);
    this.beams = [line(this.sides[0]), line(this.sides[1])];
  }

  /** The sheet a place on the outside belongs to. */
  panel(x: number, y: number, z: number): CarPanel {
    const u = Math.abs(x) * this.kx, side = Math.sign(x), w = z * (z > 0 ? this.kz : this.ky);
    if (y > .98 && w < 1.1 && w > -1.6) return "inner";
    if (w > BUMPER.arm && y < BUMPER.top) return side === this.front.loose && u > this.crackAt(this.front, y) ? "front-loose" : "front-bumper";
    if (w > EDGE[0] && u < EDGE[1] + (EDGE[3] - EDGE[1]) * (w - EDGE[0]) / (EDGE[2] - EDGE[0])) return "bonnet";
    if (w > DOOR[0]) return "wing";
    if (w > DOOR[1]) return "door";
    if (w < BUMPER.rearArm && y < BUMPER.rearTop) return side === this.rear.loose && u > this.crackAt(this.rear, y) ? "rear-loose" : "rear-bumper";
    return w < HATCH[1] && u < HATCH[0] ? "hatch" : "quarter";
  }
  private crackAt(end: End, y: number): number { return end.crack * this.kx + on(CRACK, y); }

  /** The planes along which the sheets part; every triangle outside is cut there first. */
  seams(): { readonly cut: CarCut; readonly near: (x: number, y: number, z: number) => boolean }[] {
    const { kx, kz, ky } = this, slope = (EDGE[3] - EDGE[1]) / (EDGE[2] - EDGE[0]), out: { cut: CarCut; near: (x: number, y: number, z: number) => boolean }[] = [];
    for (const s of [1, -1]) {
      if (this.front.most > .02) out.push({ cut: [s * kx, 0, -slope * kz, EDGE[1] - slope * EDGE[0]], near: (x, y, z) => x * s > 0 && z * kz > EDGE[0] - .05 && y > BUMPER.top - .02 });
      if (this.rear.most > .02) out.push({ cut: [s * kx, 0, 0, HATCH[0]], near: (x, y, z) => x * s > 0 && z * ky < HATCH[1] + .05 && y > BUMPER.rearTop - .02 });
    }
    for (const at of DOOR) out.push({ cut: [0, 0, 1, at / (at > 0 ? kz : ky)], near: (x, y) => Math.abs(x) * kx > .6 && y < 1 });
    for (const [end, ahead] of [[this.front, true], [this.rear, false]] as const) if (end.loose) {
      const here = (x: number, y: number, z: number): boolean => x * end.loose > 0 && Math.abs(Math.abs(x) - end.crack) < .3 && (ahead ? y < BUMPER.top && z * kz > BUMPER.arm : y < BUMPER.rearTop && z * ky < BUMPER.rearArm);
      for (const [y] of CRACK) out.push({ cut: [0, 1, 0, y], near: here });
      for (let i = 1; i < CRACK.length; i++) { const [a, u] = CRACK[i - 1]!, [b, v] = CRACK[i]!, k = (v - u) / (b - a); out.push({ cut: [end.loose * kx, -k, 0, end.crack * kx + u - k * a], near: (x, y, z) => here(x, y, z) && y > a && y < b }); }
    }
    return out;
  }

  /** The lines a sheet breaks along. */
  creases(panel: CarPanel): CarCut[] {
    const { front, rear, kz } = this, out: CarCut[] = [];
    if (panel === "bonnet" && front.most > .02) {
      const { slant } = this.ridge();
      for (const [s, k] of [[0, 0], [.5, 1], [.80, -.6], [.90, -.6], [1, 0]] as const) out.push([-slant * k * (LIP - HINGE) / kz, 0, 1, (HINGE + (LIP - HINGE) * s) / kz]);
      for (const [x] of front.push) out.push([1, 0, 0, x]);
    }
    if (panel.startsWith("front") && front.most > .02) for (const [x] of front.push) out.push([1, 0, 0, x]);
    if ((panel === "hatch" || panel.startsWith("rear")) && rear.most > .02) { for (const [x] of rear.push) out.push([1, 0, 0, x]); if (panel === "hatch") for (const [y] of TAIL_UP) out.push([0, 1, 0, y]); }
    if (panel === "wing" && front.most > .02) for (const s of [1, -1]) { const { from, long } = this.pleat(front, s); for (const [t] of PLEATS) out.push([0, LEAN, 1, from - t * long + LEAN * .75]); }
    if (panel === "quarter" && rear.most > .02) { for (const s of [1, -1]) { const { from, long } = this.pleat(rear, s); for (const [t] of PLEATS) out.push([0, -LEAN, 1, t * long - from - LEAN * .75]); } for (const [y] of CORNER_UP) out.push([0, 1, 0, y]); }
    if (panel === "door" || panel === "wing" || panel === "quarter") this.beams.forEach((line, i) => { if (this.sides[i]!.most > .02) { for (const [z] of line) out.push([0, 0, 1, z]); for (const [y] of SIDE_UP) out.push([0, 1, 0, y]); } });
    // The lining of a door bends with it, and the tray under an engine with the nose.
    if (panel === "inner") { this.beams.forEach((line, i) => { if (this.sides[i]!.most > .04) for (const [z] of line) out.push([0, 0, 1, z]); }); if (front.most > .04) for (const [x] of front.push) out.push([1, 0, 0, x]); }
    const own = this.crumple(panel);
    if (own) for (const [a, b, c, d, size] of own) for (let k = Math.ceil((d - 2.2) * 2 / size); k * size / 2 - d < 2.2; k++) out.push([a, b, c, k * size / 2 - d]);
    return out;
  }
  /** The families of small folds of a sheet, as planes and how far apart they are. */
  private crumple(panel: CarPanel): readonly (readonly [...CarCut, size: number])[] | null {
    const [p, q] = [this.chance[1]! * SMALL, this.chance[2]! * SMALL];
    if (panel === "bonnet" && this.front.most > .12) return [[.86, 0, .51, p, SMALL], [-.94, 0, .34, q, SMALL], [.62, 0, .78, q, CLOSE], [-.80, 0, .60, p, CLOSE]];
    if (panel === "hatch" && this.rear.most > .08) return [[.80, .60, 0, p, SMALL], [-.71, .71, 0, q, SMALL]];
    if (panel === "door" && Math.max(...this.sides.map(({ most }) => most)) > .08) return [[0, .82, .57, p, SMALL], [0, -.64, .77, q, SMALL]];
    return null;
  }
  private small(panel: CarPanel, x: number, y: number, z: number): number {
    let sum = 0;
    for (const [a, b, c, d, size] of this.crumple(panel) ?? []) {
      const t = (a * x + b * y + c * z + d) / size, near = size === CLOSE ? 2.6 * Math.max(0, Math.min(1, ((z * this.kz - HINGE) / (LIP - HINGE) - .62) / .22)) : 1;
      sum += (Math.abs((t - Math.floor(t)) * 4 - 2) - 1) * size * near;
    }
    return sum * SHALLOW;
  }

  private ridge(): { slant: number; high: number; local: number } {
    const { most, push, hit } = this.front, mean = push.reduce((sum, [, c]) => sum + c, 0) / push.length, local = most > 0 ? 1 - mean / most : 0, long = LIP - HINGE;
    // What the bumper and the lamps before it did not take shortens the bonnet: it stands up in the middle, as long as before.
    const short = Math.max(0, Math.min(long * .8, (most - .09) * .85)), tent = Math.sqrt(Math.max(0, (long / 2) ** 2 - ((long - short) / 2) ** 2));
    return { slant: (this.chance[3]! > .5 ? 1 : -1) * (.05 + .10 * this.chance[4]!) + Math.max(-.12, Math.min(.12, hit * local * .4)), high: Math.min(.29, tent * .74), local };
  }
  /** Where the creases of a corner begin and how far they reach. */
  private pleat(end: End, side: number): { from: number; long: number; c: number } {
    const { half } = this.body, x = side * half * .88, c = on(end.push, x);
    return { from: acrossFace(end.face.surface, (x + half) / (2 * half)), long: Math.max(.05, c / TAKES), c };
  }

  /** Where a point of a sheet goes: the way it moves is written to `out`; false where nothing moves. */
  move(panel: CarPanel, x: number, y: number, z: number, out: [number, number, number]): boolean {
    out[0] = out[1] = out[2] = 0;
    const { half } = this.body, share = Math.max(.06, Math.min(.94, (x + half) / (2 * half))), side = x < 0 ? -1 : 1; // The round corners count as face.
    for (const [end, sign] of [[this.front, 1], [this.rear, -1]] as const) {
      if (end.most < .004 || (sign > 0 ? z < 0 : z > 0)) continue;
      const c = on(end.push, x), deep = Math.max(0, acrossFace(end.face.surface, share) - z * sign);
      if (panel === "bonnet") { if (sign > 0) this.lift(x, z, c, out); out[1] += this.small(panel, x, y, z) * Math.max(0, Math.min(1, (z * this.kz - HINGE) / .2)); continue; }
      if (panel === "front-loose" || panel === "rear-loose") { this.hang(end, sign, x, y, z, out); continue; }
      const up = sign > 0 ? 1 : on(panel === "hatch" ? TAIL_UP : CORNER_UP, y);
      if (panel === "wing" || panel === "quarter") {
        const { from, long, c: own } = this.pleat(end, side), t = (from - z * sign - LEAN * (y - .75)) / long;
        const back = Math.max(0, own - TAKES * Math.max(0, from - z * sign)) * up, fold = on(PLEATS, t) * Math.min(1, own / .30) * up;
        out[2] -= sign * back; out[0] += side * .08 * fold; out[1] += .035 * fold * Math.max(0, Math.min(1, (y - .6) / .2));
      } else if (panel === "hatch") out[2] -= sign * (c * up + this.small(panel, x, y, z) * Math.min(1, c / .15) * up);
      else if (panel.endsWith("bumper")) {
        // What is left of a cracked bumper sags where the other end broke off.
        if (end.loose) out[1] -= .10 * Math.min(1, end.most / .45) * Math.max(0, .5 + x * end.loose / (2 * half));
        out[2] -= sign * Math.max(0, c - SOFT * deep); out[0] += side * .05 * Math.min(1, c / .3) * Math.max(0, Math.min(1, deep / .3));
      }
      else out[2] -= sign * Math.max(0, c - TAKES * deep) * up;
    }
    const s = x < 0 ? 1 : 0, beam = this.sides[s]!;
    if (beam.most >= .004) {
      const { nose, tail } = this.body, c = on(this.beams[s]!, z), tall = acrossFace(beam.high, (z - tail) / (nose - tail)) > 1.2;
      const up = tall ? Math.max(on(SIDE_UP, y), 1 - .35 * Math.max(0, y - .9) / .5) : on(SIDE_UP, y), deep = Math.max(0, half - Math.abs(x));
      // The door has no post behind it: it goes in a little deeper than the sheets beside it.
      out[0] -= side * Math.max(0, c * up * (z < DOOR[0] / this.kz && z > DOOR[1] / this.ky ? 1.1 : 1) - (panel === "inner" ? .45 * Math.min(deep, .12) + .95 * Math.max(0, deep - .12) - .045 * Math.min(1, c / .1) : .4 * deep)) + side * (panel === "door" ? this.small(panel, x, y, z) * Math.min(1, c / .12) * up : 0);
    }
    return out[0] !== 0 || out[1] !== 0 || out[2] !== 0;
  }

  private lift(x: number, z: number, c: number, out: [number, number, number]): void {
    const { hit, most } = this.front, { slant, high, local } = this.ridge(), long = LIP - HINGE, s = (z * this.kz - HINGE) / long;
    if (s <= 0) return;
    const top = .5 + slant * x, valley = .80 - .6 * slant * x, lip = .90 - .6 * slant * x, stiff = c * .55 + most * .45;
    // Highest where it was hit deepest, lower toward the wings; before the lip it folds a second time.
    const crest = high * Math.max(.3, 1 - (.22 + .5 * local) * Math.abs(x - hit) / (this.body.half * .7)), small = Math.min(.055, most * .16);
    out[2] -= on([[0, 0], [top, stiff * .46], [valley, c * .5 + stiff * .32], [1, c]], s);
    out[1] += on([[0, 0], [top, crest], [valley, crest * .16], [lip, crest * .08 + small], [1, -small * .3]], s);
  }

  /** The end of a cracked bumper: its arm still hangs on the car, its front end lies on the road, a little out. */
  private hang(end: End, sign: 1 | -1, x: number, y: number, z: number, out: [number, number, number]): void {
    const side = end.loose || 1, at = side * this.body.half * .95, arm = (sign > 0 ? BUMPER.arm / this.kz : BUMPER.rearArm / this.ky) + sign * .05, back = on(end.push, side * end.crack);
    const drop = sign * .26, turn = side * sign * .42, dy = y - .5, dz = z - arm, cd = Math.cos(drop), sd = Math.sin(drop), y1 = dy * cd - dz * sd, z1 = dy * sd + dz * cd, dx = x - at, ct = Math.cos(turn), st = Math.sin(turn);
    out[0] += at + dx * ct + z1 * st - x + side * .03; out[1] += Math.max(.02, .5 + y1) - y; out[2] += arm + z1 * ct - dx * st - z - sign * back;
  }
}
