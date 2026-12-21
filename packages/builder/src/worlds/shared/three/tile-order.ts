import type { BufferGeometry, Material } from "three";
import type { AxisView } from "../layout/index.ts";
import type { Bounds3 } from "./occlusion.ts";

// Alternating a tile's plain and facade shaders rebinds their textures and
// uploads every uniform twice per tile. Delay opaque walls until another
// plain range can reach the same pixel at the same depth. Preserve order
// within each shader and across all cuts, fades and ghost draws.
export class TileOrder {
  private readonly walls: BufferGeometry[] = [];
  private readonly boxes: Bounds3[] = [];
  private margin = 0;
  active = false;
  private material!: Material;

  private readonly emit: (geometry: BufferGeometry, material: Material) => void;

  constructor(emit: (geometry: BufferGeometry, material: Material) => void) {
    this.emit = emit;
  }

  begin(view: AxisView, reach: number, disabled: boolean): void {
    this.active = !disabled && !view.perspective && view.scale > 0;
    // In a parallel projection the three camera axes are orthonormal.
    // Two fragments at the same pixel and depth cannot be farther apart
    // than a pixel diagonal plus a depth step, even with 16-bit depth.
    // Leave extra slack for subpixel rasterization and matrix rounding.
    this.margin = 3 / view.scale + reach / 8192 + .05;
  }

  before(flat: Bounds3 | undefined, special: boolean): void {
    this.active = this.active && !special;
    if (!this.active || !flat) return this.flush();
    for (const b of this.boxes) {
      if (Math.abs(flat.x-b.x) > flat.dx+b.dx+this.margin || Math.abs(flat.z-b.z) > flat.dz+b.dz+this.margin
        || Math.abs(flat.y-b.y) > flat.dy+b.dy+this.margin) continue;
      this.flush();
      break;
    }
  }

  wall(geometry: BufferGeometry, material: Material, bounds: Bounds3 | undefined): void {
    if (!this.active || !bounds) {
      this.flush();
      this.emit(geometry,material);
      return;
    }
    if (this.material !== material) this.flush();
    this.walls.push(geometry);
    this.boxes.push(bounds);
    this.material = material;
  }

  flush(): void {
    if (!this.walls.length) return;
    for (const geometry of this.walls) this.emit(geometry,this.material);
    this.walls.length = this.boxes.length = 0;
  }
}
