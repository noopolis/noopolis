import type { BodyTraffic } from "./body-parts.ts";
import { chairFrame, slideAt } from "./flat-dining.ts";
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

// Paint batches can interleave the two seats. A chair spans less than a metre
// across its diagonal, with more than a metre between the two front edges.
export function chairGroups(rest: Float32Array, unit: number) {
  const groups = [0, 1].map(() => ({ indices: [] as number[], x: 0, z: 0, last: 0 }));
  for (let i = 0; i < rest.length; i += 3) {
    const x = rest[i]!, z = rest[i + 2]!;
    const seat = groups[Number(Math.hypot(x - rest[0]!, z - rest[2]!) > unit)]!;
    seat.indices.push(i);
    seat.x += x;
    seat.z += z;
  }
  for (const seat of groups) {
    seat.x /= seat.indices.length || 1;
    seat.z /= seat.indices.length || 1;
  }
  return groups;
}

// Keep the hips about 24 cm behind the front edge, with the feet on the floor.
export const chairInset = .02;

export class DiningSet {
  private readonly seats = new Map<BufferGeometry, { first: number; rest: Float32Array; unit: number; groups: ReturnType<typeof chairGroups> }>();
  private readonly sets = new Map<Float32Array, { geometry: BufferGeometry; mesh?: Mesh; frame: number }>();
  private frame = 0;
  private traffic: readonly BodyTraffic[] | undefined;

  begin(): void {
    this.frame++;
    this.traffic = undefined;
  }

  add(vertices: Float32Array, figures: ReadonlyMap<string, readonly Span[]>, flat: OpenFlat): void {
    if (!flat.lockdown) return;
    const known = this.sets.get(vertices);
    if (known) { known.frame = this.frame; return; }
    if (!dining.some(part => figures.has(part))) return;
    const keeper = flat.beds[0]!.plan.keeper;
    const floor = keeper.at[1] - keeper.cover.height, { unit } = linenFrame(keeper);
    const metre = roomMetre(flat);
    const xyz: number[] = [], rgb: number[] = [];
    let first = 0, end = 0;
    for (const part of dining) {
      if (part === "galley/chairs") first = xyz.length;
      if (part === "galley/room" && !flat.floor) continue;
      for (const [a, b] of figures.get(part) ?? []) for (let i = a * 6; i < b * 6; i += 6) {
        const h = (vertices[i + 1]! - floor) / unit;
        // The French door retains its balcony threshold. Raise only the lintel and upper jambs.
        const y = part === "galley/room" ? vertices[i + 1]! : part === "balcony/frame" ? vertices[i + 1]! + (h > 1 ? 2.05 * metre - .794 : 0)
          : floor + metre * diningHeight(part, h);
        xyz.push(vertices[i]!, y, vertices[i + 2]!);
        rgb.push(vertices[i + 3]!, vertices[i + 4]!, vertices[i + 5]!);
      }
      if (part === "galley/chairs") end = xyz.length;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(xyz), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(rgb), 3));
    if (end > first) {
      const rest = new Float32Array(xyz.slice(first, end));
      this.seats.set(geometry, { first, rest, unit: metre, groups: chairGroups(rest, metre) });
    }
    this.sets.set(vertices, { geometry, frame: this.frame });
  }

  // Traffic arrives before the current cut. Slide even a newly added chair before its first draw.
  move(traffic: readonly BodyTraffic[]): void { this.traffic = traffic; }

  private slide(traffic: readonly BodyTraffic[]): void {
    for (const [geometry, { first, rest, unit, groups }] of this.seats) {
      const attr = geometry.getAttribute("position");
      for (const seat of groups) {
        const other = groups[seat === groups[0] ? 1 : 0]!;
        if (!other.indices.length || !seat.indices.length) continue;
        const here = traffic.find(t => (t.body?.rest?.kind === "table" || t.body?.rest?.kind === "desk") &&
          Math.hypot(t.at[0]! - seat.x, t.at[2]! - seat.z) < .8 * unit);
        const delta = chairInset + (here ? here.body?.sit?.dining ? slideAt(chairFrame(here.body.sit)) : 0 : -.32);
        if (seat.last === delta) continue;
        seat.last = delta;
        const dx = other.x - seat.x, dz = other.z - seat.z, offset = delta * unit / Math.hypot(dx, dz);
        for (const i of seat.indices) {
          attr.array[first + i] = rest[i]! + offset * dx;
          attr.array[first + i + 2] = rest[i + 2]! + offset * dz;
        }
        attr.needsUpdate = true;
      }
    }
  }

  emit(list: import("three").Object3D[], material: RawShaderMaterial): void {
    for (const [vertices, set] of this.sets) {
      if (set.frame !== this.frame) {
        this.seats.delete(set.geometry);
        set.geometry.dispose();
        this.sets.delete(vertices);
        continue;
      }
      if (!set.mesh) {
        set.mesh = new Mesh(set.geometry, material);
        set.mesh.frustumCulled = false;
      }
      list.push(set.mesh);
    }
    if (this.traffic) this.slide(this.traffic);
    this.traffic = undefined;
  }

  dispose(): void {
    this.traffic = undefined;
    this.seats.clear();
    for (const set of this.sets.values()) set.geometry.dispose();
    this.sets.clear();
  }
}
