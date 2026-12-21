// Hair, hats and beards up close, laid over the skull itself (look-person-head.ts skullRing): each is a sheet that
// follows the head's own rings out by a thickness, from a hairline that runs high over the forehead, round the ears
// and low at the nape, so no style floats as lumps and every one fits every head shape. Hair under a hat stops at
// the hat's band and lies flatter than the hat. Hair, brows and beards are the hair slot, hats the accent (look-kit.ts).
import { accent, ball, hair, skin, trim, type Material, type MeshSink } from "./look-kit.ts";
import { tube } from "./look-tube.ts";
import { surfaceLight } from "./robot-body-geometry.ts";
import { front, headOf, level, profile, skullRing, type Head } from "./look-person-head.ts";
import type { Age, Beard, HairStyle, Hat, HeadShape } from "./look-person-traits.ts";

/** The head a part lies over: its age, shape and whether its jaw is a woman's. */
export interface Skull { age: Age; shape: HeadShape; soft: boolean; waves?: boolean | undefined }

type Keys = readonly (readonly [angle: number, t: number])[];
const ease = (u: number): number => u * u * (3 - 2 * u);
// A value along the head's round, from the front (0) to the back (pi), eased between keys.
function around(keys: Keys, angle: number): number {
  const a = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
  for (let i = 1; i < keys.length; i++) {
    const [a0, t0] = keys[i - 1]!, [a1, t1] = keys[i]!;
    if (a <= a1) return t0 + (t1 - t0) * ease(Math.min(1, Math.max(0, (a - a0) / (a1 - a0))));
  }
  return keys.at(-1)![1];
}
type Point = [number, number, number];
const signed = (v: number, e: number): number => Math.sign(v) * Math.abs(v) ** e;

/** How a sheet lies over the head: its lower edge by angle, its top, its thickness and where it starts to hang. */
interface Sheet {
  styled?: boolean;
  lower: Keys;
  upper?: number | Keys;
  thick: (angle: number, t: number) => number;
  // Below this height the sheet hangs straight down instead of following the jaw, flaring out and back as it falls.
  fall?: number;
  flare?: number;
  // Only this arc of angles (an open sheet, a beard); the whole round when unset.
  arc?: number;
}

// The point of a sheet at an angle and height.
function sheetPoint(h: Head, skull: Skull, s: Sheet, angle: number, t: number): Point {
  const fall = s.fall ?? -1, hang = Math.max(0, fall - t), [cx, cy, a, b, e] = skullRing(h, skull.shape, skull.soft, Math.max(t, fall));
  const u = signed(Math.cos(angle), e), v = signed(Math.sin(angle), e);
  // A continuous dome keeps the locks from following the corners of the coarse skull rings.
  const dome = s.styled && t > .7 ? Math.sqrt(1 - .95 * ((t - .7) / .3) ** 2) : undefined;
  const x = cx + u * (dome ? h.rx * dome : a), z = v * (dome ? h.rz * dome : b), y = hang > 0 ? cy - hang * 2 * h.ry : cy;
  // Out from the head's middle, upward over the crown, level where the sheet hangs.
  const nx = (x - h.x) / (h.rx * h.rx), ny = hang > 0 || t < .5 ? 0 : (y - h.y) / (h.ry * h.ry), nz = z / (h.rz * h.rz), n = Math.hypot(nx, ny, nz) || 1;
  const swept = angle + .42 * (1 - t) + .18 * Math.sin(t * 4 + angle);
  const ripple = .0019 * Math.cos(swept * 10) + .0015 * Math.sin(swept * 19);
  const flow = .0015 + .004 * crown(t) + (ripple + .002 * Math.sin(swept)) * Math.min(1, (1 - t) * 7);
  const edge = s.styled ? ease(Math.max(0, Math.min(1, (t - around(s.lower, angle) + .025) / .115))) : 1;
  const d = (s.thick(angle, t) + (s.styled ? flow : 0)) * (s.fall ? 1 : .35 + .65 * edge) + hang * (s.flare ?? 0);
  const lift = s.styled ? .005 * crown(t) * (.5 + v) : 0;
  return [x + nx / n * d - hang * Math.max(0, -Math.cos(angle)) * .04, y + ny / n * d + lift, z + nz / n * d];
}

/** A sheet over the head in a paint: columns round the head, rows from its lower edge to its top, closed over the
 * crown when it reaches it. */
function sheet(m: MeshSink, h: Head, skull: Skull, s: Sheet, paint: Material, cols = 28, rows = 9, shade = 1): void {
  const open = s.arc !== undefined, span = s.arc ?? Math.PI, count = open ? cols : cols - 1;
  const upperAt = (angle: number): number => typeof s.upper === "number" ? s.upper : s.upper ? around(s.upper, angle) : 1;
  const grid: Point[][] = [], [cx, cy] = skullRing(h, skull.shape, skull.soft, 1), apex: Point = [cx, cy + s.thick(0, 1) + (s.styled ? .009 : .0015), 0];
  // One set of heights for every column, with the head's own rings among them so the sheet bends where the head does;
  // a column starts at its own hairline, so the rows below it fold away to nothing.
  const angles = Array.from({ length: count + 1 }, (_, j) => open ? -span + 2 * span * j / cols : 2 * Math.PI * j / cols);
  const highs = angles.map((angle) => upperAt(angle)), top = Math.max(...highs);
  const lows = angles.map((angle, j) => Math.min(around(s.lower, angle)
    + (s.styled ? .034 * Math.sin(angle * 2) + .014 * Math.cos(angle * 9) : 0), highs[j]!)), floor = Math.min(...lows);
  const heights = [...new Set([...Array.from({ length: rows + 1 }, (_, k) => floor + (top - floor) * k / rows),
    ...profile.map(([t]) => t).filter((t) => t > floor && t < top)])].sort((a, b) => a - b);
  angles.forEach((angle, j) => {
    const hi = highs[j]!, lo = lows[j]!;
    const column = heights.map((t) => {
      if (!s.styled) return sheetPoint(h, skull, s, angle, Math.min(hi, Math.max(t, lo)));
      const progress = (t - floor) / (top - floor);
      return sheetPoint(h, skull, s, angle + progress * .23, lo + (hi - lo) * progress);
    });
    if (s.styled) for (let k = 1; k + 1 < column.length; k++) {
      const p = column[k]!, a = column[k - 1]!, b = column[k + 1]!;
      column[k] = p.map((v, i) => .6 * v + .2 * (a[i]! + b[i]!)) as Point;
    }
    if (top >= 1 && s.upper === undefined) column.push(apex);
    grid.push(column);
  });
  for (let j = 0; j < grid.length - (open ? 1 : 0); j++) {
    const c0 = grid[j]!, c1 = grid[(j + 1) % grid.length]!;
    for (let k = 1; k < c0.length; k++) {
      const quad = [c0[k - 1]!, c1[k - 1]!, c1[k]!, c0[k]!];
      if (Math.abs(quad[0]![1] - quad[3]![1]) + Math.abs(quad[1]![1] - quad[2]![1]) < 1e-5) continue;
      const strand = s.styled ? .97 + .08 * Math.cos(angles[j]! * 13 + k * .15) + .06 * Math.sin(angles[j]! * 8 + k * .31) : 1;
      m.face(quad, paint, surfaceLight(quad[0]!, quad[1]!, quad[2]!) * shade * strand);
    }
  }
}

function locks(m: MeshSink, head: Head, skull: Skull, sheet: Sheet, style: HairStyle): void {
  const part = style === "sidepart" ? -.48 : -.24, long = sheet.fall !== undefined;
  const count = long ? 58 : 54;
  for (let i = 0; i < count * 2; i++) {
    const root = part + 2 * Math.PI * ((i % count) + .5) / count, fine = i >= count;
    const side = i % count < count / 2 ? 1 : -1;
    const wave = Math.sin(i * 83.1), sway = Math.cos(i * 23.73);
    const low = around(sheet.lower, root) + .034 * Math.sin(root * 2) + .014 * Math.cos(root * 9);
    const tip = low - (fine ? .025 : .015) * (1.3 + wave) * (long ? 1.65 : 1);
    const high = fine ? low + .12 : .974;
    const rows = fine ? 8 : 16, cols = fine ? 1 : 3;
    let prev: Point[] = [];
    for (let j = 0; j <= rows; j++) {
      const u = j / rows, t = Math.min(.999, tip + (high - tip) * u), lift = Math.sin(Math.PI * u);
      const a = root + (fine ? .1 : .22) * u + side * (.18 + .035 * sway) * (1 - u) + wave * .026 * lift;
      const half = (fine ? .004 : .058 + .009 * sway) * Math.sin(Math.PI * (.95 * u + .005)) ** .61;
      const next = Array.from({ length: cols + 1 }, (_, k): Point => {
        const w = k / cols * 2 - 1, angle = a + w * half;
        const [x, y, z] = sheetPoint(head, skull, sheet, angle, t);
        const d = (fine ? .0036 : .001 + .0022 * (1 - w * w)) * lift + .0007 * wave - .003 * u ** 5;
        return [x + Math.cos(angle) * d, y + crown(t) * d, z + Math.sin(angle) * d];
      });
      if (j) for (let k = 0; k < cols; k++) {
        const a = prev[k]!, b = prev[k + 1]!, c = next[k + 1]!, d = next[k]!;
        m.face([a, b, c, d], hair, surfaceLight(a, b, d) * (.94 + .1 * sway + .05 * Math.sin(i + k * 5)));
      }
      prev = next;
    }
  }
  if (!long) {
    const path = Array.from({ length: 10 }, (_, i) => {
      const t = around(sheet.lower, part) + (1 - around(sheet.lower, part)) * i / 10;
      const [x, y, z] = sheetPoint(head, skull, sheet, part + .023 * i, t);
      return [x + .0007, y + .001, z, .00095 - i * .00007] as const;
    });
    tube(m, path, skin, 5, .82, .63);
  }
}

const PI = Math.PI;
// Hairlines: over the forehead, at the temple, over the ear, behind it and at the nape.
const hairline: Keys = [[0, .8], [.6, .76], [1.45, .6], [2.05, .36], [PI, .22]];
const tight: Keys = [[0, .78], [.6, .74], [1.45, .52], [2.05, .32], [PI, .2]];
const crown = (t: number): number => ease(Math.min(1, Math.max(0, (t - .55) / .4)));

const baldingUpper: Keys = [[0, .52], [1.46, .52], [1.72, .61], [2.15, .67], [PI, .69]];
const baldingLower: Keys = [[0, .52], [1.46, .52], [1.62, .44], [1.9, .34], [2.25, .28], [PI, .22]];
const baldingThick = (a: number, t: number): number => {
  const lo = around(baldingLower, a), hi = around(baldingUpper, a), span = Math.max(.02, hi - lo);
  const edge = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - lo) / span)));
  const temple = ease(Math.min(1, Math.max(0, (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) - 1.46) / .35)));
  return .0014 + .0026 * edge * temple;
};

// Each style's sheet: thickness in metres, falling styles hang from the middle of the head.
const sheets: Readonly<Record<Exclude<HairStyle, "bald">, Sheet>> = {
  buzz: { lower: hairline, thick: () => .0028 },
  short: { lower: hairline, thick: (a, t) => .004 + .007 * crown(t) + .004 * crown(t) * Math.max(0, Math.cos(a)) },
  sidepart: { lower: hairline, thick: (a, t) => .004 + crown(t) * (.006 + .005 * Math.max(0, Math.sin(a)) + .003 * Math.max(0, Math.cos(a))) },
  balding: { lower: baldingLower, upper: baldingUpper, thick: baldingThick },
  curly: { lower: [[0, .72], [.7, .66], [1.3, .3], [PI, .14]], fall: .42, flare: .02,
    thick: (a, t) => .017 + .013 * crown(t) + .0045 * Math.sin(a * 8) * Math.sin(t * 19) },
  afro: { lower: [[0, .76], [.6, .72], [1.4, .45], [2, .3], [PI, .24]], thick: (a, t) => .026 + .022 * crown(t) + .004 * Math.sin(a * 11) * Math.sin(t * 26) },
  bob: { lower: [[0, .72], [.75, .64], [1.2, .12], [PI, .1]], fall: .5, flare: .012, thick: (a, t) => .006 + .004 * crown(t) + .004 * Math.max(0, -Math.cos(a)) },
  long: { lower: [[0, .74], [.75, .66], [1.2, -.05], [1.7, -.4], [PI, -.75]], fall: .5, flare: .02,
    thick: (a, t) => .006 + .004 * crown(t) + .003 * Math.max(0, -Math.cos(a)) },
  ponytail: { lower: tight, thick: () => .0042 },
  bun: { lower: tight, thick: () => .0042 },
  braids: { lower: tight, thick: () => .004 },
  headscarf: { lower: [[0, .8], [.9, .5], [1.5, .06], [PI, -.08]], fall: .45, flare: .01, thick: () => .011 },
};

// Each hat's band (where it meets the head, front and back) and its thickness; hair beneath stays thinner.
const hatBands: Readonly<Record<Exclude<Hat, "none">, readonly [front: number, back: number, thick: number]>> = {
  cap: [.68, .58, .012], beanie: [.6, .48, .016], brim: [.72, .66, .013], flatcap: [.68, .6, .012],
};
const bandKeys = ([f, b]: readonly [number, number, number]): Keys => [[0, f], [PI, b]];

/** A hair style over a head close up, cut at the band of the hat worn over it. */
export function drawHair(m: MeshSink, skull: Skull, style: HairStyle, hat: Hat, fine = false): void {
  if (style === "bald") return;
  const h = headOf(skull.age, true), band = hat === "none" || style === "headscarf" ? undefined : hatBands[hat];
  const own: Sheet = skull.waves && style === "long" ? {
    lower: [[0, .74], [.67, .64], [1.15, -.34], [1.7, -.83], [PI, -1.02]],
    fall: .48, flare: .038,
    thick: (a, t) => .012 + .005 * crown(t) + Math.min(1, Math.max(0, .7 - t) * 3)
      * (.009 * Math.sin(11 * t + 3 * a) + .006 * Math.cos(9 * a + 2 * Math.sin(t * 7))),
  } : sheets[style];
  // Under a hat, hair reaches only a little past the band and lies flatter than the hat.
  const capUpper = (upper: Sheet["upper"], limit: number): number | Keys =>
    typeof upper === "number" ? Math.min(upper, limit)
    : upper ? upper.map(([a, t]) => [a, Math.min(t, limit)] as const) : limit;
  const s: Sheet = band ? { ...own, upper: capUpper(own.upper, band[0] + .02), thick: (a, t) => Math.min(own.thick(a, t), band[2] - .004) } : own;
  const styled = fine && !band && !["buzz", "headscarf", "balding"].includes(style);
  sheet(m, h, skull, { ...s, styled }, style === "headscarf" ? accent : hair, styled ? 64 : style === "balding" && fine ? 40 : 28,
    styled ? 15 : style === "long" ? 14 : style === "bob" ? 11 : 9);
  if (styled) locks(m, h, skull, { ...s, styled }, style);
  if (style === "ponytail") {
    const y = level(h, .6), x = h.x - h.rx * 1.02;
    ball(m, x - .004, y, 0, .012, .013, .014, accent, 8);
    if (styled) for (const side of [-1, 0, 1]) {
      const z = side * .014;
      tube(m, [[x, y + .009, z * .5, .012], [x - .021, y + .004, z, .017], [x - .038, y - .023, z, .019],
        [x - .046, y - .056, z, .018], [x - .048, y - .095, z, .016], [x - .046, y - .129, z, .014],
        [x - .04, y - .16 + z, z * .8, .009], [x - .029, y - .19 + z, z * .7, .001]], hair, 13, .88, .97 + side * .07);
    }
    else tube(m, [[x - .006, y + .004, 0, .02], [x - .03, y - .03, 0, .026], [x - .046, y - .09, 0, .023], [x - .044, y - .15, 0, .015], [x - .036, y - .19, 0, .005]], hair, 10, .9);
  }
  if (style === "bun" && !band) {
    const x = h.x - h.rx * .7, y = level(h, .94);
    ball(m, x, y, 0, .034, .03, .036, hair, 14);
    ball(m, x + .012, y - .014, 0, .02, .008, .028, hair, 10);
  }
  if (style === "braids") for (const side of [-1, 1]) {
    const z = side * h.rz * .9, y = level(h, .4), x = h.x - h.rx * .55;
    tube(m, Array.from({ length: 7 }, (_, i) => [x - .012 - i * .007, y - i * .026, z * (1 + i * .04), .017 - i * .0012 + (i % 2) * .002] as const), hair, 8, .95);
    ball(m, x - .056, y - .165, z * 1.26, .007, .009, .007, accent, 8);
  }
}

/** A hat over the head close up, in the accent colour, its band level with the hair's cut. */
export function drawHat(m: MeshSink, skull: Skull, hat: Exclude<Hat, "none">): void {
  const h = headOf(skull.age, true), band = hatBands[hat], thick = band[2];
  const flat = hat === "flatcap" ? (_a: number, t: number): number => thick - .004 * crown(t) : (): number => thick;
  sheet(m, h, skull, { lower: bandKeys(band), thick: flat }, accent, 28, 7);
  if (hat === "cap" || hat === "flatcap") {
    // The visor: a plate from the band forward, curved round the brow and dipping a little at its edge.
    const reach = hat === "cap" ? .07 : .035, edge = (angle: number, out: number, dy: number): Point => {
      const [x, y, z] = sheetPoint(h, skull, { lower: [], thick: flat }, angle, band[0] - .01);
      const k = Math.cos(angle) ** 2;
      return [x + reach * k * out, y + dy - .012 * k * out, z * (1 + .1 * out)];
    };
    for (let j = 0; j < 12; j++) {
      const a0 = -1.15 + 2.3 * j / 12, a1 = -1.15 + 2.3 * (j + 1) / 12;
      m.face([edge(a0, 0, 0), edge(a1, 0, 0), edge(a1, 1, 0), edge(a0, 1, 0)], accent, 1.04);
      m.face([edge(a0, 1, -.004), edge(a1, 1, -.004), edge(a1, 0, -.004), edge(a0, 0, -.004)], accent, .62);
      m.face([edge(a0, 1, 0), edge(a1, 1, 0), edge(a1, 1, -.004), edge(a0, 1, -.004)], accent, .85);
    }
    if (hat === "cap") ball(m, h.x - .004, level(h, 1) + thick + .002, 0, .006, .004, .006, trim, 8);
  }
  if (hat === "beanie") {
    sheet(m, h, skull, { lower: bandKeys(band), upper: band[0] + .1, thick: () => thick + .005 }, accent, 28, 2, .92);
    ball(m, h.x - .008, level(h, 1) + thick + .012, 0, .018, .016, .018, accent, 10);
  }
  if (hat === "brim") {
    const [cx, cy, a, b] = skullRing(h, skull.shape, skull.soft, band[0]);
    for (const [dy, r, paint] of [[0, 1.55, accent], [.024, 1.12, trim]] as const) {
      const ring = (k: number, y: number): Point[] => Array.from({ length: 24 }, (_, j): Point =>
        [cx + Math.cos(2 * PI * j / 24) * (a + thick) * k, y, Math.sin(2 * PI * j / 24) * (b + thick) * k]);
      const lowRing = ring(dy ? 1.02 : r, cy + dy - .003), highRing = ring(dy ? 1.02 : r * .98, cy + dy + .004);
      for (let j = 0; j < 24; j++) {
        const k = (j + 1) % 24;
        m.face([lowRing[j]!, lowRing[k]!, highRing[k]!, highRing[j]!], paint, .9);
      }
      if (!dy) { m.face(highRing, accent, 1); m.face([...lowRing].reverse(), accent, .7); }
    }
  }
}

// The beard's top edge: under the lower lip, up past the mouth's corners and along the cheek to the sideburns.
const beardLine: Keys = [[0, .13], [.32, .14], [.55, .3], [.9, .44], [1.6, .52]];
const goateeLine: Keys = [[0, .13], [.3, .14], [.45, .3]];
const chin: Keys = [[0, -.06], [1.6, .05]];

/** A beard, moustache or stubble over the jaw close up, in the hair colour; stubble darkens the skin. */
export function drawBeard(m: MeshSink, skull: Skull, beard: Exclude<Beard, "none">): void {
  const h = headOf(skull.age, true);
  const patch = (line: Keys, arc: number, thick: (a: number, t: number) => number, paint: Material, shade = 1): void => {
    // Rows from under the chin to the beard's top edge at each angle.
    const cols = 20, rows = 6, grid: Point[][] = [];
    for (let j = 0; j <= cols; j++) {
      const angle = -arc + 2 * arc * j / cols, lo = around(chin, angle), hi = around(line, angle);
      grid.push(Array.from({ length: rows + 1 }, (_, k) => sheetPoint(h, skull, { lower: [], thick, fall: 0, flare: .015 }, angle, lo + (hi - lo) * k / rows)));
    }
    for (let j = 0; j < cols; j++) for (let k = 1; k <= rows; k++) {
      const quad = [grid[j]![k - 1]!, grid[j + 1]![k - 1]!, grid[j + 1]![k]!, grid[j]![k]!];
      m.face(quad, paint, surfaceLight(quad[0]!, quad[1]!, quad[2]!) * shade);
    }
  };
  if (beard === "stubble") patch(beardLine, 1.6, () => .0012, skin, .74);
  if (beard === "beard") patch(beardLine, 1.6, (a, t) => .004 + .004 * Math.max(0, .3 - t) * Math.cos(a), hair);
  if (beard === "full") patch(beardLine, 1.6, (a, t) => .007 + .02 * Math.max(0, .35 - t) * Math.cos(a), hair);
  if (beard === "goatee") patch(goateeLine, .45, () => .005, hair);
  if (beard === "stubble") return;
  // The moustache over the upper lip, drooping a little at the corners.
  const y = h.y - .04, r = beard === "moustache" ? .0052 : .0042;
  tube(m, Array.from({ length: 7 }, (_, i) => {
    const u = -1 + i / 3, z = u * .024;
    return [front(h, z, .93) + .003, y - .006 * u * u, z, r * (1 - .35 * u * u)] as const;
  }), hair, 8, .7);
}
