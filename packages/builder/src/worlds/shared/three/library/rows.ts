// The people of one body in one draw call, one row of numbers each.
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Material } from "three";
import type { Choice } from "./choice.ts";
import type { Shown } from "./figure.ts";
import type { Figure } from "./frame.ts";

const PARTS = [["personAt", 4], ["personTurn", 4], ["personNow", 4], ["personThen", 4], ["personPart", 3]] as const;

/** The numbers of the people drawn with one body size, one row each. */
export class Rows {
  readonly geometry = new InstancedBufferGeometry();
  readonly mesh: Mesh;
  count = 0;
  private inks = new Uint32Array(0);
  private numbers: Float32Array[] = [];
  private readonly corners: number;

  /** `index`: which corners the triangles take, where corners are shared (crowd.ts `sharedCorners`). */
  constructor(corners: number, material: Material | Material[], index?: number[]) {
    this.corners = corners;
    if (index) this.geometry.setIndex(index);
    this.geometry.setDrawRange(0, corners);
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    this.room(corners > 2000 ? 16 : 256);
  }
  private room(rows: number): void {
    const g = this.geometry, own = <T extends Float32Array | Uint32Array>(name: string, array: T, size: number): T => {
      const had = g.attributes[name]?.array, a = new InstancedBufferAttribute(array, size);
      if (had) array.set(had);
      a.setUsage(DynamicDrawUsage);
      made.push([name, a]);
      return array;
    }, made: [string, InstancedBufferAttribute][] = [];
    this.numbers = PARTS.map(([name, size]) => own(name, new Float32Array(rows * size), size));
    this.inks = own("personInks", new Uint32Array(rows * 4), 4);
    g.dispose();
    for (const [name, a] of made) g.setAttribute(name, a);
  }
  begin(): void { this.count = 0; }
  add(f: Figure, c: Pick<Choice, "inks">, size: number, now: Shown, before: Shown, left: number, first: number, corners: number, bone = 0, scale = 1): void {
    if (this.count * 4 >= this.inks.length) this.room(2 * this.count);
    const i = this.count++, k = i * 4, [at, turn, frames, then, part] = this.numbers as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array], { inks } = this;
    at[k] = f.x; at[k + 1] = f.y; at[k + 2] = f.z; at[k + 3] = f.unit;
    turn[k] = f.ahead; turn[k + 1] = f.across; turn[k + 2] = 4 * f.room + (f.lean ?? 0); turn[k + 3] = size;
    frames[k] = now.a; frames[k + 1] = now.b; frames[k + 2] = now.mix; frames[k + 3] = left;
    then[k] = before.a; then[k + 1] = before.b; then[k + 2] = before.mix; then[k + 3] = bone;
    part[i * 3] = first; part[i * 3 + 1] = corners; part[i * 3 + 2] = scale;
    for (let n = 0; n < 4; n++) inks[k + n] = c.inks[n]!;
  }
  /** Sends the rows of this frame; whether there are any. */
  send(): boolean {
    this.geometry.instanceCount = this.count;
    if (!this.count) return false;
    for (const a of Object.values(this.geometry.attributes)) if (a instanceof InstancedBufferAttribute) {
      a.clearUpdateRanges(); a.addUpdateRange(0, this.count * a.itemSize); a.needsUpdate = true;
    }
    return true;
  }
  /** What the corners and rows take on the card. */
  bytes(): number { return Object.values(this.geometry.attributes).reduce((all, a) => all + a.array.byteLength, this.geometry.index?.array.byteLength ?? 0); }
  dispose(): void { this.geometry.dispose(); }
}
