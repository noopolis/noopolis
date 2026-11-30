// Screen-space strokes in canvas pixels: lines with a real width and dash, filled and outlined
// ellipses. WebGL lines are one pixel wide, so every stroke becomes triangles in one batched mesh,
// drawn in the order it was added, over a pixel camera with y pointing down.
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, OrthographicCamera, Scene } from "three";
import type { Rgba } from "./surface.ts";

export interface Pixel { x: number; y: number }
const SEGMENTS = 40;

export class ScreenStrokes {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(0, 1, 0, 1, -1, 1);
  private readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private positions = new Float32Array(0);
  private colors = new Float32Array(0);
  private count = 0;

  constructor() {
    const material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide });
    this.mesh = new Mesh(new BufferGeometry(), material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  begin(width: number, height: number): void {
    Object.assign(this.camera, { left: 0, right: width, top: 0, bottom: height });
    this.camera.updateProjectionMatrix();
    this.count = 0;
  }

  // A line `width` pixels wide; thinner than a pixel draws one pixel at proportional alpha. dash is [on, off].
  line(a: Pixel, b: Pixel, width: number, color: Rgba, dash?: readonly [number, number]): void {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) return;
    const ink: Rgba = width < 1 ? [color[0], color[1], color[2], color[3] * width] : color;
    const half = Math.max(1, width) / 2, nx = (-(b.y - a.y) / length) * half, ny = ((b.x - a.x) / length) * half;
    const at = (t: number): Pixel => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const [on, off] = dash ?? [length, 0];
    for (let start = 0; start < length; start += on + off) {
      const p = at(start / length), q = at(Math.min(length, start + on) / length);
      this.quad([p.x + nx, p.y + ny], [q.x + nx, q.y + ny], [q.x - nx, q.y - ny], [p.x - nx, p.y - ny], ink);
    }
  }

  ellipse(c: Pixel, rx: number, ry: number, color: Rgba): void {
    const rim = this.rim(c, rx, ry);
    for (let i = 0; i < SEGMENTS; i++) this.triangle([c.x, c.y], rim(i), rim(i + 1), color);
  }

  // The outline of an ellipse, `width` pixels wide and centred on its rim.
  ring(c: Pixel, rx: number, ry: number, width: number, color: Rgba): void {
    const outer = this.rim(c, rx + width / 2, ry + width / 2), inner = this.rim(c, rx - width / 2, ry - width / 2);
    for (let i = 0; i < SEGMENTS; i++) this.quad(outer(i), outer(i + 1), inner(i + 1), inner(i), color);
  }

  // Uploads what was added since begin().
  end(): void {
    const geometry = this.mesh.geometry;
    geometry.setDrawRange(0, this.count);
    const position = geometry.getAttribute("position"), color = geometry.getAttribute("color");
    if (position instanceof BufferAttribute && color instanceof BufferAttribute && position.array === this.positions) {
      position.needsUpdate = color.needsUpdate = true;
      return;
    }
    // The buffers grew: a fresh geometry holds them and the old one gives its GPU buffers back.
    geometry.dispose();
    const next = new BufferGeometry();
    next.setAttribute("position", new BufferAttribute(this.positions, 3));
    next.setAttribute("color", new BufferAttribute(this.colors, 4));
    next.setDrawRange(0, this.count);
    this.mesh.geometry = next;
  }

  private rim(c: Pixel, rx: number, ry: number): (i: number) => [number, number] {
    return (i) => {
      const a = (i / SEGMENTS) * 2 * Math.PI;
      return [c.x + rx * Math.cos(a), c.y + ry * Math.sin(a)];
    };
  }

  private quad(a: [number, number], b: [number, number], c: [number, number], d: [number, number], color: Rgba): void {
    this.triangle(a, b, c, color);
    this.triangle(a, c, d, color);
  }

  private triangle(a: [number, number], b: [number, number], c: [number, number], color: Rgba): void {
    this.reserve(this.count + 3);
    for (const [x, y] of [a, b, c]) {
      this.positions.set([x, y, 0], this.count * 3);
      this.colors.set(color, this.count * 4);
      this.count++;
    }
  }

  private reserve(vertices: number): void {
    if (vertices * 3 <= this.positions.length) return;
    let size = Math.max(1024, this.positions.length / 3);
    while (size < vertices) size *= 2;
    const positions = new Float32Array(size * 3), colors = new Float32Array(size * 4);
    positions.set(this.positions);
    colors.set(this.colors);
    this.positions = positions;
    this.colors = colors;
  }
}
