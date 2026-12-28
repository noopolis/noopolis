// The skirt of a tunic on someone who sits. The kit's skirt is cut to hang: bent at the hip it stands off the legs like a
// board. This one is laid round the seat and both thighs, falls over the knees and ends behind them. Every point also
// keeps its place on the hanging skirt, so what is worn over the tunic is laid on it the same way standing and seated.
import { bone, type Triple } from "../layout/index.ts";
import type { GlbMesh } from "./body-glb.ts";
import type { CityMesh } from "./city-mesh.ts";
import type { Material, MeshSink } from "./look-kit.ts";
import { surfaceLight } from "./robot-body-geometry.ts";

/** A part as it is drawn, with the kit's mesh behind it: triangle `i` of one is face `i` of the other. */
export interface DrawnPart { source: Pick<GlbMesh, "positions" | "indices">; mesh: CityMesh }

/** The height of the hem of a kit skirt. */
export function hemOf(positions: ArrayLike<number>): number {
  let low = Infinity;
  for (let i = 1; i < positions.length; i += 3) low = Math.min(low, positions[i]!);
  return low;
}

/** The two bones that carry each point that does not go with its limb. */
export type Weights = Map<readonly number[], readonly [number, number]>;

export interface LapSkirt {
  /** The skirt as it hangs, in the kit's frame: the same triangles the drawing makes, in the same order. */
  source: { positions: Float32Array; indices: Float32Array };
  draw(sink: MeshSink, weights: Weights): void;
}

/** Draws a point of the legs or of the trunk in, so the body stays under the cloth on the lap. */
export function underLap(raw: Triple, legs: boolean): void {
  if (!legs) {
    if (raw[1] < .5) for (const axis of [0, 2] as const) raw[axis] *= .84;
  } else if (raw[1] > .25) {
    const under = Math.min(1, (raw[1] - .25) / .04) * .36;
    raw[0] *= 1 - under; raw[2] += (Math.sign(raw[2]) * .051 - raw[2]) * under;
  }
}

const ease = (t: number): number => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const WAIST = .535, HEM = .2;

/** `fit` puts a point of the kit's frame on the seated body as one of its bones carries it. */
export function lapSkirt(fine: boolean, paint: Material, hip: number, seat: number, fit: (raw: Triple, joint: number) => Triple): LapSkirt {
  const around = fine ? 28 : 14;
  const rows = fine ? [WAIST, .505, .475, .445, .415, .385, .35, .31, .275, .255, .24, .22, HEM] : [WAIST, .48, .43, .38, .3, .25, .225, HEM];
  const left = bone.thigh[0]!, right = bone.thigh[1]!;
  const positions: number[] = [], indices: number[] = [], at: Triple[] = [], bones: [number, number][] = [];
  const place = (h: number, turn: number, inside: number): void => {
    const front = Math.sin(turn), side = Math.cos(turn), fore = (1 + front) / 2;
    const flare = (WAIST - Math.max(h, .34)) / .2;
    positions.push(front * mix(.086, .13, flare), h, side * mix(.104, .13, flare));
    // A little square below, where flesh spreads on the seat.
    const spread = 1 + .16 * Math.max(0, -front * Math.abs(side)) * 2;
    // Round the trunk; before the belly the cloth turns onto the lap early.
    const level = WAIST - (WAIST - h) * (1 - .65 * fore);
    const full = ease((WAIST - level) / .06);
    const trunk = fit([front * spread * mix(.071, front > 0 ? .09 : .087, full), level, side * spread * mix(.094, .109, full)], bone.pelvis);
    // Round both thighs, a little slack between them.
    const end = mix(.285, .245, fore), along = Math.max(h, end), knee = ease((.34 - along) / .1);
    const r = (mix(.066, .059, knee) - inside) * spread, apart = mix(.043, .034, knee);
    const across = apart * Math.max(-1, Math.min(1, side * 1.7)) + r * side;
    const sag = front > 0 ? .016 * Math.exp(-((across / .024) ** 2)) : 0;
    const thigh = fit([front * r - sag, along, across], across < 0 ? left : right);
    const over = thigh[1] - hip;
    if (h < end && over > 0) {
      const fall = ((end - h) / (end - HEM)) * 1.35;
      thigh[0] += over * Math.sin(fall) * 1.12;
      thigh[1] = hip + over * Math.cos(fall);
    }
    const lies = ease((mix(.445, .475, fore) - h) / .085);
    const [x, y, z] = trunk.map((v, k) => mix(v, thigh[k]!, lies)) as Triple;
    at.push([x, Math.max(seat, y), z]);
    bones.push(lies > .98 ? [left, right + Math.min(.995, ease((across + .045) / .09))]
      : [bone.pelvis, (across < 0 ? left : right) + Math.min(.995, lies)]);
  };
  // The last row turns the hem in, so its edge has a thickness.
  for (const [row, h] of [...rows, HEM].entries()) for (let i = 0; i < around; i++) place(h, (i / around) * Math.PI * 2, row === rows.length ? .012 : 0);
  for (let row = 0; row < rows.length; row++) for (let i = 0; i < around; i++) {
    const a = row * around + i, b = row * around + (i + 1) % around;
    indices.push(a, b, a + around, b, b + around, a + around);
  }
  // Cloth gathers between the knees behind the hem, so nobody looks up a tunic from the row below.
  const ends = rows.length * around, deep = 3 * around, middle = at.length;
  const mean = (of: (i: number) => number): number => Array.from({ length: around }, (_, i) => of(i)).reduce((sum, v) => sum + v, 0) / around;
  positions.push(0, HEM + .02, 0);
  at.push([0, 1, 2].map((k) => mean((i) => mix(at[ends + i]![k]!, at[ends - deep + i]![k]!, .5))) as Triple);
  bones.push([left, right + .5]);
  for (let i = 0; i < around; i++) indices.push(ends + i, ends + (i + 1) % around, middle);
  return {
    source: { positions: new Float32Array(positions), indices: new Float32Array(indices) },
    draw(sink, weights) {
      at.forEach((point, i) => weights.set(point, bones[i]!));
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [at[indices[i]!]!, at[indices[i + 1]!]!, at[indices[i + 2]!]!];
        sink.face([a, b, c], paint, surfaceLight(a, b, c));
      }
    },
  };
}
