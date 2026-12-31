// A small modeller for stones that are cut to rule: flat faces, slabs with rubbed edges, and mouldings drawn along a line.
// Metres in the stone's own frame: x to its right, y up, z towards who looks at it. Each corner keeps its normal, the light
// that reaches it, what it is made of, and a number that sets its veins apart from the next stone's.

export type P3 = readonly [x: number, y: number, z: number];
/** What a stone is made of, in the order of the shader (carved-stone-shader.ts), and what a boat is (carved-boat-shader.ts): oak by
 * the way its grain runs, pitch, paint in the colour of the fleet or its own, bronze, rope and leather; and iron. */
export const KINDS = ["marble", "travertine", "granite", "cipollino", "plaster", "oakX", "oakY", "oakZ", "pitch", "white", "fleet", "red", "black", "bronze", "rope", "leather", "iron"] as const;
export type StoneKind = (typeof KINDS)[number];
export interface StoneArrays { readonly position: Float32Array; readonly normal: Int8Array; readonly look: Uint8Array; readonly uv: Uint16Array | undefined; readonly index: Uint16Array | Uint32Array }
export interface StoneFinish { readonly kind: StoneKind; readonly seed?: number; readonly light?: number | ((p: P3) => number) }

const minus = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Two blocks meet in a line of dust, which the shader draws (carved-stone-shader.ts) as wide as it is, however few pixels that
 * may be: metres of the rim round a block whose corners tell how near the edge is, how wide the dust lies, and its shade. */
export const JOINT = { rim: .03, wide: .006, dust: [.74, .70, .64] } as const;

export class StoneMesh {
  private readonly at: number[] = []; private readonly normals: number[] = []; private readonly looks: number[] = []; private readonly corners: number[] = [];

  private corner(p: P3, n: P3, finish: StoneFinish, open = 1, across = 0): number {
    const light = open * (typeof finish.light === "function" ? finish.light(p) : finish.light ?? 1), i = this.at.length / 3;
    this.at.push(...p);
    this.normals.push(...n.map((v) => Math.round(v * 127)), 0);
    this.looks.push(KINDS.indexOf(finish.kind), Math.round(Math.min(1, Math.max(0, light)) * 255), Math.round((finish.seed ?? 0) * 255), Math.round(across * 255));
    return i;
  }

  /** A flat face with its corners against the clock, seen from its front; or with a normal of its own at each corner, which then
   * tells the front. `open`: the share of the light that reaches each corner; `across`: 1 at the joint
   * of a block and 0 the width of its rim away; on a boat, where the corner lies across its plank, 0 to 1. */
  face(points: readonly P3[], finish: StoneFinish, normals?: readonly P3[], open?: readonly number[], across?: readonly number[]): void {
    const flat = unit(cross(minus(points[1]!, points[0]!), minus(points[2]!, points[0]!))), ids = points.map((p, i) => this.corner(p, normals?.[i] ?? flat, finish, open?.[i], across?.[i]));
    const turned = !!normals && flat[0] * normals[0]![0] + flat[1] * normals[0]![1] + flat[2] * normals[0]![2] < 0;
    for (let i = 1; i + 1 < ids.length; i++) this.corners.push(ids[0]!, ids[turned ? i + 1 : i]!, ids[turned ? i : i + 1]!);
  }

  /** A block with a joint round it: `at` places a point of its face, `w` wide, `h` high, `out` in front of what it lies on. */
  slab(at: (x: number, y: number, out: number) => P3, x0: number, y0: number, x1: number, y1: number, finish: StoneFinish): void {
    const r = JOINT.rim, outer: P3[] = [at(x0, y0, 0), at(x1, y0, 0), at(x1, y1, 0), at(x0, y1, 0)], inner: P3[] = [at(x0 + r, y0 + r, 0), at(x1 - r, y0 + r, 0), at(x1 - r, y1 - r, 0), at(x0 + r, y1 - r, 0)];
    this.face(inner, finish);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.face([outer[i]!, outer[j]!, inner[j]!, inner[i]!], finish, undefined, undefined, [1, 1, 0, 0]); }
  }

  /** Draws a profile along a line of frames, which place its points. The stone lies on the left of the profile's way; a corner
   * sharper than 40 degrees stays sharp. The third number of a point: how much light reaches it. */
  moulding(profile: readonly (readonly [x: number, y: number, open?: number | undefined])[], frames: readonly ((x: number, y: number) => P3)[], finish: StoneFinish, closed = false): void {
    const n = profile.length, last = closed ? n : n - 1, sections = frames.map((put) => profile.map(([x, y]) => put(x, y)));
    const edge = (i: number): readonly [number, number] => { const a = profile[i]!, b = profile[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
    const smooth = (i: number, j: number): readonly [number, number] => {
      if (!closed && (j < 0 || j >= last)) return edge(i);
      const a = edge(i), b = edge((j + n) % n);
      return a[0] * b[0] + a[1] * b[1] > .76 ? [a[0] + b[0], a[1] + b[1]] : a;
    };
    for (let s = 0; s + 1 < frames.length; s++) for (let i = 0; i < last; i++) {
      const j = (i + 1) % n, start = smooth(i, i - 1), end = smooth(i, i + 1);
      const turned = (k: number, i0: number, [x, y]: readonly [number, number]): P3 => { const [px, py] = profile[i0]!, a = frames[k]!(px, py); return unit(minus(frames[k]!(px + x * .01, py + y * .01), a)); };
      this.face([sections[s]![i]!, sections[s]![j]!, sections[s + 1]![j]!, sections[s + 1]![i]!], finish, [turned(s, i, start), turned(s, j, end), turned(s + 1, j, end), turned(s + 1, i, start)], [i, j, j, i].map((k) => profile[k]![2] ?? 1));
    }
  }

  /** A body turned on the lathe: radius and height from its foot up; a corner of two like points stays sharp. */
  turned(profile: readonly (readonly [r: number, y: number])[], sides: number, finish: StoneFinish): void {
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, y0] = profile[i]!, [r1, y1] = profile[i + 1]!;
      if (r0 === r1 && y0 === y1) continue;
      const slope = (k: number): readonly [number, number] => { const a = profile[k], b = profile[k + 1]; if (!a || !b) return [0, 0]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l ? [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] : [0, 0]; };
      const own = slope(i), soft = (o: readonly [number, number]): readonly [number, number] => own[0] * o[0] + own[1] * o[1] > .7 ? [own[0] + o[0], own[1] + o[1]] : own, foot = soft(slope(i - 1)), head = soft(slope(i + 1));
      for (let k = 0; k < sides; k++) {
        const [a, b] = [k, k + 1].map((q) => q / sides * Math.PI * 2) as [number, number], p = (t: number, r: number, y: number): P3 => [Math.cos(t) * r, y, -Math.sin(t) * r], q = (t: number, [out, up]: readonly [number, number]): P3 => unit([Math.cos(t) * out, up, -Math.sin(t) * out]);
        this.face([p(a, r0, y0), p(b, r0, y0), p(b, r1, y1), p(a, r1, y1)], finish, [q(a, foot), q(b, foot), q(b, head), q(a, head)]);
      }
    }
  }

  box([x0, y0, z0]: P3, [x1, y1, z1]: P3, finish: StoneFinish): void {
    const p = (i: number): P3 => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const side of [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2], [0, 1, 5, 4]]) this.face(side.map(p), finish);
  }

  get triangles(): number { return this.corners.length / 3; }
  arrays(): StoneArrays {
    return { position: new Float32Array(this.at), normal: new Int8Array(this.normals), look: new Uint8Array(this.looks), uv: undefined, index: this.at.length / 3 < 65536 ? new Uint16Array(this.corners) : new Uint32Array(this.corners) };
  }
}
