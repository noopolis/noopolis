// The same cloth from the sleeping pose to the laundry. The two sides share every vertex on their centre seam.
import { smooth } from "../../core/index.ts";
import { linenFrame, type LinenState } from "../layout/index.ts";
import { bell, binding, lerp, white, type RGB, type Vertex } from "./linen-geometry.ts";
import type { Weight } from "./linen-pad.ts";

const cols = 68, rows = 46;
export const coverPatches = [[rows, cols, true]] as const;
// Match the dyed cloth and binding of the low-detail cover across the material fade.
const flax: RGB = [111 / 255, 158 / 255, 156 / 255], selvedge: RGB = [.35, .50, .49], stripe: RGB = [163 / 255, 187 / 255, 181 / 255];
const tau = Math.PI * 2;
const creases = new Float32Array((cols + 1) * (rows + 1) * 3);
for (let i = 0, k = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
  const u = i * 2 / cols - 1, t = j / rows;
  // Long shallow ridges trace the warp. Shorter diagonal folds fan out from the knees and the pulled corners.
  const wave = u * 28 + Math.sin(t * 7 + u * 5) * 1.4, bias = 27 * t + u * 10 + 3 * Math.sin(u * 5 - t * 5);
  creases[k++] = .006 * Math.sin(wave) + .003 * Math.sin(wave * 2 + t) + .003 * Math.sin(bias * 1.87 + u * 14);
  creases[k++] = .035 * Math.sin(bias) + .017 * Math.cos(bias * 1.79 + 7 * u) + .017 * Math.sin(17 * u + 8 * t);
  creases[k++] = .011 * Math.sin(bias + wave) + .006 * Math.sin(72 * t + u * 25);
}

export function hamper(state: LinenState, half: number): [number, number] {
  const bed = state.plan.keeper;
  return bed.cover.edge ? [bed.cover.edge * (half + .254), .274] : [Math.sign(bed.cover.offset || 1) * (half - .14), 2.09];
}

export function drape(point: Vertex, width: number, state: LinenState, people: Weight[], seconds: number, fitted = false): void {
  const { straight, gather } = state, half = width * .5;
  const left = people.find(p => p.side < 0) ?? people[0]!;
  const right = people.find(p => p.side > 0) ?? left, edge = state.plan.keeper.cover.edge;
  const [bx, bz] = hamper(state, half);
  const scrunch = smooth(.05, .61, gather), release = smooth(.7, .97, gather);
  const draw = Math.sin(Math.PI * straight), tuck = state.stage === "fresh" ? 1 - straight : 0;
  const loaded = people.some(p => p.fold < 1);
  const breath = Math.sin(seconds * .92), metre = left.metre ?? 1;
  const shared = fitted && left !== right && loaded;
  for (let i = 0, k = 0; i <= cols; i++) {
    const u = 2 * i / cols - 1, across = Math.abs(u), blend = smooth(-.35, .35, u);
    const fold = lerp(left.fold, right.fold, blend);
    const rumple = fold * (1 - straight);
    const turn = lerp(left.roll, right.roll, blend);
    const shoulder = loaded ? .064 + .267 * metre : .276;
    const reach = 1 - smooth(0, .6, Math.abs(u - edge));
    const loosened = lerp(shoulder, .97 + .215 * Math.sin(3 * u + .36) + .093 * Math.sin(8 * u + .7), rumple)
      + .017 * turn * (1 - fold) + .023 * Math.sin(7 * u) * (1 - straight) - .08 * reach * draw;
    const clear = lerp(left.clear ?? 0, right.clear ?? 0, blend);
    const hem = lerp(loosened, 1.49, clear);
    const x = u * (half + .053) + .037 * turn * (1 - fold) * (1 - across) * (shared ? smooth(0, .24, across) : 1);
    const side = smooth(half - (fitted ? .006 : .041), half + .068, Math.abs(x)), drop = side ** 2 * .132;
    // The hem bridges the palms resting on the chest. The bent knee and the outside heel
    // have separate supports: the cloth falls between them when someone rolls over.
    const support = (p: Weight, shift: number, flat: number, fall: number) =>
      bell(Math.max(0, Math.abs(x - p.x - p.roll * shift) / p.scale - flat) / fall) * (1 - p.fold);
    const turning = Math.abs(turn);
    // Between two occupied berths the cloth drops to the mattress. Leave space for
    // the inside arm while turning, then let the cloth settle again below the waist.
    const centre = Math.abs(x - (left.x + right.x) * .5);
    const slack = shared ? (1 - left.fold) * (1 - right.fold) : 0;
    const rib = Math.max(support(left, .012, .132, .144), support(right, .012, .132, .144));
    const hands = Math.max(support(left, .032, .195 - .107 * turning, .123), support(right, .032, .195 - .107 * turning, .123));
    const knees = Math.max(support(left, .12, .157, .139), support(right, .12, .157, .139));
    const feet = Math.max(support(left, .067, .15, .12), support(right, .067, .15, .12));
    const elbows = Math.max(support(left, 0, .265, .17), support(right, 0, .265, .17));
    const high = rib * (.374 + .119 * turning);
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, fine = creases[k++]!, deep = creases[k++]!, ridge = creases[k++]!;
      const z = lerp(hem, 1.852, t) + .24 * deep * (1 - straight) - (j === 6 ? .011 : 0);
      // Keep the entire footprint covered. Measure the supports from the pillow
      // in physical metres so a long bed does not stretch the sleeper or the loft.
      const along = .064 + (z - .064) / metre;
      const envelope = Math.max(high * (1 - smooth(.80, 1.21, along)),
        hands * (.365 + .118 * turning) * bell((along - .59) / .34),
        elbows * (.334 + .132 * turning) * bell((along - .52) / .38),
        knees * (.376 + .107 * turning) * bell((along - 1.14) / .63),
        feet * (.326 + .086 * turning) * bell((along - 1.58 + .06 * turning) / .57));
      const gap = .083 + .095 * smooth(.77, 1.16, along);
      const dip = slack * (1 - smooth(0, gap, centre));
      // The unsupported outer edge hangs beyond the last point of contact.
      const outer = Math.max(left.x, right.x) - Math.min(left.x, right.x);
      const overhang = shared ? smooth(.16, .43, centre - outer * .5) * (1 - fold) : 0;
      const breathing = .005 * metre * rib * (1 - smooth(.48, .73, along));
      const crest = Math.min(1, rumple * 1.6) * (1 - smooth(.55, 1, t));
      const foldY = fine * (.27 + .86 * (1 - straight) + 1.4 * side) + (deep + ridge) * crest;
      const back = .119 * smooth(fitted ? 1.777 : 1.746, 1.865, z);
      const cuff = j === 0 ? -.013 : j < 6 ? .018 : j === 6 ? .008 : j === 7 ? -.005 : .002;
      let y = .025 + envelope * (1 - .966 * dip) * (1 - .945 * overhang) + Math.max(.001, .023 * crest + foldY) + .024 * crest + cuff - Math.max(drop, back);
      y += clear * .062 * (1 - t);
      y += (draw * .11 * (1 - t) + .126 * Math.sin(fold * Math.PI)) * (.34 + .66 * reach);
      y *= metre;
      const pulled = .035 * rumple * (1 - t) * Math.sin(13 * u + t * 6) * (fitted ? 1 - across ** 6 : 1);
      const stripeRow = j === 5 || j === 10 || j === rows - 3;
      const color = j === 0 || j === 6 || i === 0 || i === cols ? binding : stripeRow ? stripe : j < 7 ? white : j === 8 ? selvedge : flax;
      const shade = .956 + fine * 2.2 + Math.min(0, foldY * 2) - side * .058 - (j === 7 ? .145 : 0);
      if (scrunch === 0) { point(x + pulled, y + breath * breathing, z, color, shade, breathing); continue; }
      // Gather at the keeper's hands, then lower the bundle into the open basket. Fresh linen comes from the hands.
      const rise = .155 + .102 * Math.sin(Math.PI * gather);
      const arc = Math.sin(t * Math.PI), wrap = Math.cos(u * 1.49);
      const bundle = .067 * arc * wrap + .011 * Math.cos(u * 7 + t * tau) + .006 * Math.sin(t * 15 + u * 4);
      const into = tuck ? 0 : release;
      const tx = lerp(edge ? edge * (half - .104) : bx, bx, into);
      const tz = lerp(edge ? .72 : 1.72, bz, into);
      point(lerp(x, tx + .108 * u * (.68 + .32 * arc) + .006 * Math.sin(t * 9 + u), scrunch),
        lerp(y, lerp(rise, -.014, into) + bundle, scrunch),
        lerp(z, tz + .207 * (t - .5) * (.8 + .2 * wrap), scrunch), color, lerp(shade, .947 + .35 * bundle, scrunch));
    }
  }
}

const cane: RGB = [.68, .51, .345], reed: RGB = [.76, .602, .435];
export const basketPatches = [[72, 22], [28, 16]] as const;
export function laundry(point: Vertex, width: number, state: LinenState): void {
  const [x, z] = hamper(state, width / 2);
  const bed = state.plan.keeper, floor = -bed.cover.height / linenFrame(bed).unit;
  for (let j = 0; j <= 22; j++) for (let i = 0; i <= 72; i++) {
    const a = i * tau / 72;
    const r = .127 + .017 * j / 22 + (j > 19 || j < 2 ? .009 : .004 * Math.cos(a * 18 + j * Math.PI));
    point(x + r * Math.cos(a), floor + (.009 - floor) * j / 22, z + r * Math.sin(a), (i + j) % 4 < 2 ? cane : reed, .77 + j * .01);
  }
  for (let j = 0; j <= 16; j++) for (let i = 0; i <= 28; i++) {
    const a = i * tau / 28, r = j / 16;
    point(x + .119 * r * Math.cos(a), lerp(floor + .065, .015 - .026 * r + .02 * Math.sin(4 * a + 8 * r) * r, state.basket), z + .119 * r * Math.sin(a),
      state.basket ? white : cane, .84 - .09 * r);
  }
}
