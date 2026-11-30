// Canvas drawing helpers for the robot portraits. Every shape is an SVG path or a rounded box.
export type Ink = string | CanvasGradient | CanvasPattern | null | undefined;
// Where the pointer pulls the eyes, from -1 to 1 on each axis.
export interface Look { x: number; y: number }
const cache = new Map<string, Path2D>();
export function outlinePath(outline: string): Path2D {
  let path = cache.get(outline);
  if (!path) {
    path = new Path2D(outline);
    cache.set(outline, path);
  }
  return path;
}
export function shape(c: CanvasRenderingContext2D, outline: string, fill?: Ink, line?: Ink, width = 1): void {
  const path = outlinePath(outline);
  if (fill) {
    c.fillStyle = fill;
    c.fill(path);
  }
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = width;
    c.stroke(path);
  }
}
export function oval(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill?: Ink, line?: Ink,
  width = 1): void {
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = width;
    c.stroke();
  }
}
export function box(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill?: Ink,
  line?: Ink, width = 1): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = width;
    c.stroke();
  }
}
export function gradient(c: CanvasRenderingContext2D, x: number, y: number, xx: number, yy: number,
  stops: readonly (readonly [number, string])[]): CanvasGradient {
  const g = c.createLinearGradient(x, y, xx, yy);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}
export function screw(c: CanvasRenderingContext2D, x: number, y: number): void {
  oval(c, x, y, 2.2, 2.2, "#596263", "#e6e1c9", 0.7);
  c.beginPath();
  c.moveTo(x - 0.9, y + 0.8);
  c.lineTo(x + 0.9, y - 0.8);
  c.lineWidth = 0.75;
  c.strokeStyle = "#2f3939";
  c.stroke();
}
