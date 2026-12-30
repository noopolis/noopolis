import { BufferAttribute, BufferGeometry, Mesh, type RawShaderMaterial } from "three";
import type { OpenFlat } from "../layout/index.ts";
import { linenFrame } from "../layout/index.ts";
import type { Span } from "./scene-frame.ts";

export const dining = ["galley/table", "galley/chairs", "galley/setting"] as const;

// Reuse the kit's painted triangles. Extend the legs below the apron and
// leave the thickness of the top and the shape of the tableware unchanged.
export function diningHeight(part: string, y: number): number {
  if (part === "galley/chairs") return y <= .38 ? y * .45 / .38 : y + .07;
  if (part === "galley/setting" || y >= .601) return y + .12;
  if (y < .53) return y * .69 / .53;
  return .69 + (y - .53) * .031 / .071;
}

export class DiningSet {
  private readonly sets = new Map<Float32Array, BufferGeometry>();
  add(vertices: Float32Array, figures: ReadonlyMap<string, readonly Span[]>, flat: OpenFlat): void {
    if (!flat.lockdown || this.sets.has(vertices) || !figures.has(dining[0])) return;
    const keeper = flat.beds[0]!.plan.keeper;
    const floor = keeper.at[1] - keeper.cover.height, { unit } = linenFrame(keeper);
    const xyz: number[] = [], rgb: number[] = [];
    for (const part of dining) {
      for (const [a, b] of figures.get(part) ?? []) for (let i = a * 6; i < b * 6; i += 6) {
        const h = (vertices[i + 1]! - floor) / unit;
        xyz.push(vertices[i]!, floor + unit * diningHeight(part, h), vertices[i + 2]!);
        rgb.push(vertices[i + 3]!, vertices[i + 4]!, vertices[i + 5]!);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(xyz), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(rgb), 3));
    this.sets.set(vertices, geometry);
  }

  private readonly meshes = new Map<BufferGeometry, Mesh>();
  emit(list: import("three").Object3D[], material: RawShaderMaterial): void {
    for (const g of this.sets.values()) {
      let mesh = this.meshes.get(g);
      if (!mesh) {
        mesh = new Mesh(g, material);
        mesh.frustumCulled = false;
        this.meshes.set(g, mesh);
      }
      list.push(mesh);
    }
  }

  dispose(): void {
    this.meshes.clear();
    for (const g of this.sets.values()) g.dispose();
    this.sets.clear();
  }
}
