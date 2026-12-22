// A small software depth buffer in camera space. Only a cell entirely inside one
// opaque wall gets a depth, and that depth is the wall's farthest corner. Test
// every cell touched by a box against its nearest point, including partial cells.
// The camera and the walls both come from this draw, never the previous frame.
import type { AxisView } from "../layout/index.ts";

const WIDTH = 128, HEIGHT = 72;
const cells = WIDTH * HEIGHT;
// Insets in cells leave room for subpixel rasterization and float32 projection.
const PAD = .16;
export interface Bounds3 { x: number; y: number; z: number; dx: number; dy: number; dz: number }

export class Occlusion {
  private readonly depths = new Float32Array(cells);
  private readonly px = new Float64Array(4);
  private readonly py = new Float64Array(4);
  private view!: AxisView;
  private ex = 0;
  private ey = 0;
  private ez = 0;
  private sx = 0;
  private sy = 0;
  private ox = 0;
  private oy = 0;
  private near = 0;
  private far = 0;

  begin(view: AxisView, reach: number): void {
    this.view = view;
    this.depths.fill(Infinity);
    const p = view.perspective;
    this.ex = p?.eye[0] ?? 0;
    this.ey = p?.eye[1] ?? 0;
    this.ez = p?.eye[2] ?? 0;
    this.sx = WIDTH * (p?.focal ?? view.scale) / view.w;
    this.sy = HEIGHT * (p?.focal ?? view.scale) / view.h;
    this.ox = p ? WIDTH / 2 : WIDTH * view.ox / view.w;
    this.oy = p ? HEIGHT / 2 : HEIGHT * view.oy / view.h;
    this.near = p?.near ?? -reach;
    this.far = p?.far ?? reach;
  }

  hidden(b: Bounds3): boolean { return this.box(b.x, b.y, b.z, b.dx, b.dy, b.dz); }

  // Interval arithmetic projects a superset of the box, even where it crosses
  // the near plane. Most boxes miss the view or hit an empty cell immediately.
  // With `open`, collect the screen cells where the box may show instead of stopping at the first.
  box(x: number, y: number, z: number, dx: number, dy: number, dz: number, open?: Set<number>): boolean {
    const { right: r, down: d, front: f, perspective } = this.view;
    x -= this.ex; y -= this.ey; z -= this.ez;
    const depth = -(x * f[0] + y * f[1] + z * f[2]);
    const dd = dx * Math.abs(f[0]) + dy * Math.abs(f[1]) + dz * Math.abs(f[2]);
    const near = depth - dd - .02, far = depth + dd + .02;
    if (far < this.near || near > this.far) return true;
    const a = perspective ? Math.max(this.near, near) : 1, b = perspective ? far : 1;
    const u = (x * r[0] + y * r[1] + z * r[2]) * this.sx;
    const du = (dx * Math.abs(r[0]) + dy * Math.abs(r[1]) + dz * Math.abs(r[2]) + .01) * this.sx;
    const left = this.ox + (u - du) / (u < du ? a : b) - PAD;
    const right = this.ox + (u + du) / (u > -du ? a : b) + PAD;
    if (left >= WIDTH || right < 0) return true;
    const v = (x * d[0] + y * d[1] + z * d[2]) * this.sy;
    const dv = (dx * Math.abs(d[0]) + dy * Math.abs(d[1]) + dz * Math.abs(d[2]) + .01) * this.sy;
    const top = this.oy + (v - dv) / (v < dv ? a : b) - PAD;
    const bottom = this.oy + (v + dv) / (v > -dv ? a : b) + PAD;
    if (top >= HEIGHT || bottom < 0) return true;
    if (near <= this.near || !(left <= right && top <= bottom)) return false;
    const first = Math.max(0, Math.floor(left)), last = Math.min(WIDTH - 1, Math.floor(right));
    for (let j = Math.max(0, Math.floor(top)); j <= Math.min(HEIGHT - 1, bottom); j++)
      for (let i = j * WIDTH + first, end = j * WIDTH + last; i <= end; i++)
        if (this.depths[i]! >= near) { if (!open) return false; open.add(i); }
    return !open?.size;
  }

  // Only a wall that improved at least one depth is worth trying again
  // immediately. This flag never supplies a depth to a subsequent frame.
  contributed = false;

  // Four corners of a vertical trapezoid packed as [x,z,bottom,top] per end.
  wall(data: Float32Array, at: number): void {
    this.contributed = false;
    const { right: r, down: d, front: f, perspective } = this.view;
    // Parallel street views project each vertical edge to a single X.
    // Scan the few columns between them, independent of tower height.
    if (!perspective && r[1] === 0 && d[1] < 0) return this.parallel(data, at);
    const px = this.px, py = this.py;
    let low = Infinity, high = -Infinity, depth = -Infinity, nearest = Infinity;
    for (let k = 0; k < 4; k++) {
      const i = at + (k === 1 || k === 2 ? 4 : 0);
      const x = data[i]! - this.ex, z = data[i + 1]! - this.ez, y = data[i + (k < 2 ? 2 : 3)]! - this.ey;
      const t = -(x * f[0] + y * f[1] + z * f[2]);
      if (t <= this.near + .02 || t >= this.far - .02) return;
      nearest = Math.min(nearest, t);
      depth = Math.max(depth, t);
      const scale = perspective ? 1 / t : 1;
      const v = this.oy + (x * d[0] + y * d[1] + z * d[2]) * scale * this.sy;
      px[k] = this.ox + (x * r[0] + y * r[1] + z * r[2]) * scale * this.sx;
      py[k] = v;
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
    // Leave room for float projection of far-from-origin geometry close to
    // the eye, and for quantization of perspective depth at long distances.
    const pad = PAD + .004 * Math.max(this.sx, this.sy) / (perspective ? nearest : 1);
    const minX = Math.min(px[0]!, px[1]!, px[2]!, px[3]!);
    const maxX = Math.max(px[0]!, px[1]!, px[2]!, px[3]!);
    if (Math.max(0, Math.ceil(minX + pad)) >= Math.min(WIDTH, Math.floor(maxX - pad))) return;
    const start = Math.max(0, Math.ceil(low + pad)), end = Math.min(HEIGHT, Math.floor(high - pad));
    if (start >= end) return;
    const sign = Math.sign((px[1]! - px[0]!) * (py[2]! - py[0]!) - (py[1]! - py[0]!) * (px[2]! - px[0]!));
    if (!sign) return;
    // Cancellation between the translated Z and W rows grows with the
    // eye's distance from the origin. Allow for both rows in float32.
    const origin = Math.abs(this.ex) + Math.abs(this.ey) + Math.abs(this.ez);
    depth += perspective ? .000001 * (depth + origin) * depth / perspective.near : .02;
    // Intersect four inward half-planes per row. Each edge tests the
    // least favourable corner of a cell including the guard band.
    for (let row = start; row < end; row++) {
      let left = 0, right = WIDTH;
      for (let k = 0; k < 4; k++) {
        const next = (k + 1) & 3;
        const dx = (px[next]! - px[k]!) * sign, dy = (py[next]! - py[k]!) * sign;
        const h = dx * (row + (dx < 0 ? 1 + pad : -pad) - py[k]!);
        if (dy > 0) right = Math.min(right, px[k]! + h / dy - pad);
        else if (dy < 0) left = Math.max(left, px[k]! + h / dy + pad);
        else if (h < 0) { right = 0; break; }
      }
      for (let i = row * WIDTH + Math.ceil(left), last = row * WIDTH + Math.floor(right); i < last; i++)
        if (depth < this.depths[i]!) { this.depths[i] = depth; this.contributed = true; }
    }
  }

  private parallel(data: Float32Array, at: number): void {
    const { right: r, down: d, front: f } = this.view;
    const ax = data[at]!, az = data[at+1]!, bx = data[at+4]!, bz = data[at+5]!;
    const x0 = this.ox + (ax*r[0] + az*r[2]) * this.sx, x1 = this.ox + (bx*r[0] + bz*r[2]) * this.sx;
    const pad = PAD + .004 * Math.max(this.sx, this.sy);
    const first = Math.max(0, Math.ceil(Math.min(x0, x1) + pad));
    const end = Math.min(WIDTH, Math.floor(Math.max(x0, x1) - pad));
    if (first >= end) return;
    const a = data[at+2]!, b = data[at+3]!, c = data[at+6]!, e = data[at+7]!;
    const z0 = -ax*f[0] - az*f[2], z1 = -bx*f[0] - bz*f[2];
    const depth = Math.max(z0-a*f[1], z0-b*f[1], z1-c*f[1], z1-e*f[1]) + .02;
    if (depth >= this.far || Math.min(z0-a*f[1], z0-b*f[1], z1-c*f[1], z1-e*f[1]) <= this.near + .02) return;
    const y0 = this.oy + (ax*d[0] + az*d[2]) * this.sy, y1 = this.oy + (bx*d[0] + bz*d[2]) * this.sy;
    const dy = d[1] * this.sy, top = y0 + b*dy, bottom = y0 + a*dy;
    const rise = (y1 + e*dy - top) / (x1-x0), fall = (y1 + c*dy - bottom) / (x1-x0);
    // Pick the lower roof and higher foot across each entire padded column.
    for (let x = first; x < end; x++) {
      const start = Math.max(0, Math.ceil(top + rise*(x-x0 + (rise > 0 ? 1+pad : -pad)) + pad));
      const stop = Math.min(HEIGHT, Math.floor(bottom + fall*(x-x0 + (fall < 0 ? 1+pad : -pad)) - pad));
      for (let i = x + start*WIDTH; i < stop*WIDTH; i += WIDTH)
        if (depth < this.depths[i]!) { this.depths[i] = depth; this.contributed = true; }
    }
  }
}
