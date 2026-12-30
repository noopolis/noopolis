// A door that is shut, in the wall at the top of the Colosseum: the outer wall stands 60 cm behind, so nothing opens there.
// A shallow niche in a marble frame, and in it two leaves of upright oak boards on three crossbars, with nails and a ring.
// Metres in the door's own frame: x along the wall, y over the floor, z out of the wall.
import { StoneMesh, type P3, type StoneArrays, type StoneFinish } from "../../../shared/three/index.ts";
import { all, doorFrame, GATE, quad, type Fine } from "./colosseum-door-stones.ts";

/** Where the frame begins, how far back the leaves hang, and what their boards and bars measure. */
const FRONT = .06, LEAF = -.13, BOARDS = 3, GAP = .006, BAR = { half: .055, out: .03 }, BARS = [.24, .95, 1.6] as const;

/** A piece that stands out of the door with a rubbed edge round it: from its foot at z0 to its face at z1. */
function raised(m: StoneMesh, [x0, y0, x1, y1]: readonly [number, number, number, number], z0: number, z1: number, rub: number, finish: StoneFinish): void {
  const outer: P3[] = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], inner: P3[] = [[x0 + rub, y0 + rub, z1], [x1 - rub, y0 + rub, z1], [x1 - rub, y1 - rub, z1], [x0 + rub, y1 - rub, z1]];
  m.face(inner, finish);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.face([outer[i]!, outer[j]!, inner[j]!, inner[i]!], finish, undefined, [.45, .45, .85, .85]); }
}

export function shutGateStone(fine: Fine): StoneArrays {
  const m = new StoneMesh(), { half, head } = GATE, shade = ([, y]: P3): number => .6 + .35 * Math.min(1, Math.max(0, y) / 1.8), deep = ([x, y]: P3): number => shade([x, y, 0]) * (1 - .4 * Math.exp((Math.abs(x) - half) / .07)) * (1 - .4 * Math.exp((y - head) / .1));
  const marble: StoneFinish = { kind: "marble", seed: .3, light: .6 };
  doorFrame(m, fine, half, head, FRONT, .165, .085, .075, shade);
  for (const s of [-1, 1]) m.face(quad([s * half, 0, FRONT], [s * half, 0, LEAF], [s * half, head, LEAF], [s * half, head, FRONT]), marble, all([-s, 0, 0]));
  m.face(quad([-half, head, LEAF], [half, head, LEAF], [half, head, FRONT], [-half, head, FRONT]), { ...marble, light: .5 }, all([0, -1, 0]));
  m.face(quad([-half, .02, FRONT], [half, .02, FRONT], [half, .02, LEAF], [-half, .02, LEAF]), { ...marble, seed: .6 }, all([0, 1, 0]));
  m.face(quad([-half, .02, LEAF], [half, .02, LEAF], [half, head, LEAF], [-half, head, LEAF]), { kind: "oak", seed: .2, light: (p) => deep(p) * (fine === 2 ? .9 : .25) }, all([0, 0, 1]));
  if (fine === 2) return m.arrays();
  const wide = half / BOARDS, face = LEAF + .018;
  for (const side of [-1, 1]) {
    for (let i = 0; i < BOARDS; i++) {
      const a = side * (i * wide + GAP / 2), b = side * ((i + 1) * wide - GAP / 2);
      raised(m, [Math.min(a, b), .03, Math.max(a, b), head - .008], LEAF, face, fine ? 0 : .007, { kind: "oak", seed: .13 + .29 * i + (side > 0 ? .11 : 0), light: deep });
    }
    const [x0, x1] = side > 0 ? [.03, half - .025] : [.025 - half, -.03] as [number, number];
    BARS.forEach((y, k) => {
      raised(m, [x0, y - BAR.half, x1, y + BAR.half], face, face + BAR.out, fine ? 0 : .008, { kind: "oakAcross", seed: .2 * k + (side > 0 ? .5 : .07), light: deep });
      // Two nails of iron hold each board.
      if (fine === 0) for (let i = 0; i < BOARDS; i++) for (const up of [-.026, .026]) knob(m, side * (i + .5) * wide, y + up, face + BAR.out, .012);
    });
    if (fine === 0) ring(m, side * .115, 1.13, face);
  }
  return m.arrays();
}

const iron = (light: number): StoneFinish => ({ kind: "iron", seed: .5, light });
/** The head of a nail: a low cap of six sides. */
function knob(m: StoneMesh, x: number, y: number, z: number, r: number): void {
  const rim = Array.from({ length: 6 }, (_, k): P3 => [x + Math.cos(k * Math.PI / 3) * r, y + Math.sin(k * Math.PI / 3) * r, z]), top: P3 = [x, y, z + r * .7];
  rim.forEach((p, k) => { const q = rim[(k + 1) % 6]!, n = (v: P3): P3 => [(v[0] - x) / r * .7, (v[1] - y) / r * .7, .7]; m.face([p, q, top], iron(.9), [n(p), n(q), [0, 0, 1]]); });
}
/** A ring to pull the leaf by: it hangs from a boss, a finger thick. */
function ring(m: StoneMesh, x: number, y: number, z: number): void {
  const R = .06, r = .008, sides = 14, at = (t: number, a: number): P3 => { const d = R + Math.cos(a) * r; return [x + Math.sin(t) * d, y - R + Math.cos(t) * d, z + r + .004 + Math.sin(a) * r]; }, out = (t: number, a: number): P3 => [Math.sin(t) * Math.cos(a), Math.cos(t) * Math.cos(a), Math.sin(a)];
  for (let i = 0; i < sides; i++) for (let k = 0; k < 5; k++) {
    const [t0, t1] = [i, i + 1].map((v) => v * 2 * Math.PI / sides) as [number, number], [a0, a1] = [k, k + 1].map((v) => v * 2 * Math.PI / 5) as [number, number];
    m.face([at(t0, a0), at(t1, a0), at(t1, a1), at(t0, a1)], iron(.9), [out(t0, a0), out(t1, a0), out(t1, a1), out(t0, a1)]);
  }
  knob(m, x, y, z, .026);
}
