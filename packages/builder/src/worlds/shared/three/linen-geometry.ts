// Reusable indexed patches. All coordinates here are in the bed frame in bed-linen.ts.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix4, Mesh, type RawShaderMaterial } from "three";
import { linenFrame, type PlacedBed } from "../layout/index.ts";

export type RGB = readonly [number, number, number];
export type Vertex = (x: number, y: number, z: number, rgb: RGB, shade?: number, breathing?: number) => void;

export class Fabric {
  readonly geometry = new BufferGeometry();
  readonly mesh: Mesh<BufferGeometry, RawShaderMaterial>;
  private readonly positions: BufferAttribute;
  private readonly colors: BufferAttribute;
  private cursor = 0;
  private lift?: Float32Array;
  private heights?: Float32Array;
  private readonly write: Vertex = (x, y, z, rgb, shade = 1, breathing = 0) => {
    if (breathing || this.lift) {
      this.lift ??= new Float32Array(this.positions.count);
      this.heights ??= new Float32Array(this.positions.count);
      this.lift[this.cursor] = breathing;
      this.heights[this.cursor] = y;
    }
    this.positions.setXYZ(this.cursor, x, y, z);
    this.colors.setXYZ(this.cursor++, rgb[0] * shade, rgb[1] * shade, rgb[2] * shade);
  };

  constructor(patches: readonly (readonly [number, number, boolean?])[], bed: PlacedBed, material: RawShaderMaterial) {
    const indices = [];
    let start = 0;
    for (const [wide, high, reverse] of patches) {
      for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
        const a = start + j * (wide + 1) + i, b = a + wide + 1;
        if (reverse) indices.push(a, a + 1, b, a + 1, b + 1, b);
        else indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
      start += (wide + 1) * (high + 1);
    }
    const attribute = () => new BufferAttribute(new Float32Array(start * 3), 3).setUsage(DynamicDrawUsage);
    this.geometry.setAttribute("position", this.positions = attribute());
    this.geometry.setAttribute("color", this.colors = attribute());
    this.geometry.setAttribute("normal", attribute());
    this.geometry.setIndex(indices);
    const { origin, heading, unit } = linenFrame(bed);
    const c = Math.cos(heading) * unit, s = Math.sin(heading) * unit;
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = this.mesh.frustumCulled = false;
    this.mesh.matrixWorld.copy(new Matrix4().set(-s, 0, -c, origin[0], 0, unit, 0, origin[1], c, 0, -s, origin[2], 0, 0, 0, 1));
  }

  update(draw: (point: Vertex) => void): void {
    this.cursor = 0;
    draw(this.write);
    this.positions.needsUpdate = this.colors.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }

  // The rib cage lifts a few millimetres. Keep the stitched folds and normals between turns.
  breathe(seconds: number): void {
    if (!this.lift || !this.heights) return;
    const amplitude = Math.sin(seconds * .92);
    for (let i = 0; i < this.lift.length; i++) {
      const dy = this.lift[i]!;
      if (dy) this.positions.setY(i, this.heights[i]! + dy * amplitude);
    }
    this.positions.needsUpdate = true;
  }

  dispose(): void { this.geometry.dispose(); }
}

export const white: RGB = [.965, .955, .93], binding: RGB = [.75, .73, .67];
export const bell = (n: number): number => Math.exp(-n * n);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
