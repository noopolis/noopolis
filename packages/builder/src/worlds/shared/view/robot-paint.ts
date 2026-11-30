// @ts-nocheck
const cache = new Map();
export function outlinePath(outline) {
  let path = cache.get(outline);
  if (!path) {
    path = new Path2D(outline);
    cache.set(outline, path);
  }
  return path;
}
export function shape(c, outline, fill, line, width = 1) {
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
export function oval(c, x, y, w, h, fill, line, width = 1) {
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
export function box(c, x, y, w, h, r, fill, line, width = 1) {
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
export function gradient(c, x, y, xx, yy, stops) {
  const g = c.createLinearGradient(x, y, xx, yy);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}
export function screw(c, x, y) {
  oval(c, x, y, 2.2, 2.2, "#596263", "#e6e1c9", 0.7);
  c.beginPath();
  c.moveTo(x - 0.9, y + 0.8);
  c.lineTo(x + 0.9, y - 0.8);
  c.lineWidth = 0.75;
  c.strokeStyle = "#2f3939";
  c.stroke();
}
