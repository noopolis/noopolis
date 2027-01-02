import { BufferAttribute, BufferGeometry, Mesh, type RawShaderMaterial } from "three";
import type { OpenFlat, PlacedFixture } from "../layout/index.ts";
import { linenFrame, MODEL_PER_METRE } from "../layout/index.ts";
import type { Span } from "./scene-frame.ts";

const metreFixtures = new Set(["cooker-60", "sink-60", "basin", "toilet", "shower", "bathtub"]);

// The room plan is stretched to its footprint. The kit keeps the building's
// vertical scale. Never infer a resident's stature from the width of a bed.
export function roomMetre(flat: OpenFlat): number {
  const fixture = flat.fixtures.find(f => metreFixtures.has(f.name));
  if (fixture) return fixture.scale[1]!;
  const keeper = flat.beds[0]!.plan.keeper;
  return flat.residents ? keeper.cover.height / .31 * MODEL_PER_METRE : linenFrame(keeper).unit;
}

/** Offset of either plate from the table centre along local X, and serving scale, in world units. */
export function tableSetting(table: PlacedFixture) {
  return { width: .434 * table.scale[0]!, unit: Math.min(table.scale[0]!, table.scale[2]! * .58) };
}

export const mattressTop = .53;
export const dining = ["galley/room", "galley/table", "galley/chairs", "lounge/sofa", "balcony/frame"] as const;

// Reuse the kit's painted triangles. Extend the legs below the apron and
// leave the thickness of the top and the shape of the tableware unchanged.
export function diningHeight(part: string, y: number): number {
  if (part === "lounge/sofa") return y * .42 / .409;
  if (part === "galley/chairs") return y <= .38 ? y * .45 / .38 : y + .07;
  if (y >= .601) return y + .12;
  if (y < .53) return y * .69 / .53;
  return .69 + (y - .53) * .031 / .071;
}

export class DiningSet {
  private readonly sets = new Map<Float32Array, BufferGeometry>();
  add(vertices: Float32Array, figures: ReadonlyMap<string, readonly Span[]>, flat: OpenFlat): void {
    if (!flat.lockdown || this.sets.has(vertices) || !dining.some(part => figures.has(part))) return;
    const keeper = flat.beds[0]!.plan.keeper;
    const floor = keeper.at[1] - keeper.cover.height, { unit } = linenFrame(keeper);
    const metre = roomMetre(flat);
    const xyz: number[] = [], rgb: number[] = [];
    for (const part of dining) {
      if (part === "galley/room" && !flat.floor) continue;
      if (part === "galley/room" && !flat.floor) continue;
      for (const [a, b] of figures.get(part) ?? []) for (let i = a * 6; i < b * 6; i += 6) {
        const h = (vertices[i + 1]! - floor) / unit;
        // The French door retains its balcony threshold. Raise only the lintel and upper jambs.
        const y = part === "galley/room" ? vertices[i + 1]! : part === "balcony/frame" ? vertices[i + 1]! + (h > 1 ? 2.05 * metre - .794 : 0)
          : floor + metre * diningHeight(part, h);
        xyz.push(vertices[i]!, y, vertices[i + 2]!);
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
