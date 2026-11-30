import type { MeshSink } from "./city-mesh.ts";
import type { SignDraw, SignMeasure } from "./city-sign-type.ts";

// Shape the whole line with the installed system fonts. Grapheme joining,
// combining marks and bidirectional ordering stay with the browser.
const font = "600 40px system-ui, sans-serif";

// A run of ink on one pixel row: its edges, and where the row above and below join it.
interface Run {
  left: number; right: number;
  topLeft: number; topRight: number; bottomLeft: number; bottomRight: number;
}
// A trapezoid of ink between two pixel rows.
interface InkFace { lt: number; rt: number; lb: number; rb: number; top: number; end: number; dl: number; dr: number }
// A horizontal outline edge: left, right, row and whether it faces up.
type Ledge = [number, number, number, boolean];
type UV = [number, number];
interface Solid { faces: InkFace[]; ledges: Ledge[]; baseline: number; center: number; xUnit: number; yUnit: number }
interface Line {
  text: string; rtl: boolean; pixels: number; tall: number; width: number; left: number; ascent: number;
  solid?: Solid | null;
}
interface Surface { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; direction: HTMLSpanElement; cap: number }

const cache = new Map<string, Line>();
let surface: Surface | undefined;

function layout(text: unknown): Line | null {
  if (!globalThis.document?.createElement || typeof text !== "string" || !text.trim()) return null;
  const known = cache.get(text);
  if (known) return known;
  if (!surface) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext?.("2d", { willReadFrequently: true });
    if (!ctx?.getImageData) return null;
    ctx.font = font;
    const cap = ctx.measureText("H").actualBoundingBoxAscent;
    const direction = document.createElement("span");
    direction.dir = "auto";
    surface = { canvas, ctx, direction, cap };
  }
  const { ctx, direction, cap } = surface;
  if (!(cap > 0)) return null;
  direction.textContent = text;
  const rtl = Boolean(globalThis.CSS?.supports("selector(:dir(rtl))") && direction.matches(":dir(rtl)"));
  ctx.font = font;
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText(text);
  const pixels = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  if (!(pixels > 0 && tall > 0)) return null;
  const line: Line = {
    text, rtl, pixels, tall, width: pixels / cap,
    left: m.actualBoundingBoxLeft, ascent: m.actualBoundingBoxAscent
  };
  const oldest = cache.keys().next();
  if (cache.size >= 512 && !oldest.done) cache.delete(oldest.value);
  cache.set(text, line);
  return line;
}

export const measureNativeSign: SignMeasure = text => layout(text)?.width || 0;

// One subpixel boundary per run of ink. Interpolation keeps diagonal strokes
// and the loop of a character continuous even when the roof is viewed close up.
function scanline(rgba: Uint8ClampedArray, row: number, w: number): Run[] {
  const spans: Run[] = [], threshold = 104;
  let previous = 0, left = 0;
  for (let x = 0; x < w; x++) {
    const alpha = rgba[(row * w + x) * 4 + 3] ?? 0;
    if ((previous < threshold) !== (alpha < threshold)) {
      const edge = x - .5 + (threshold - previous) / (alpha - previous);
      if (alpha >= threshold) left = edge;
      else spans.push({ left, right: edge, topLeft: left, topRight: edge, bottomLeft: left, bottomRight: edge });
    }
    previous = alpha;
  }
  return spans;
}

// One boundary of a run known to exist.
const edge = (runs: Run[], index: number, key: keyof Run): number => runs[index]?.[key] ?? 0;

// Join a pair of runs only if each has exactly one neighbour. Splits, dots
// and the ledges around a counter keep their actual horizontal outlines.
function joinBorder(above: Run[], below: Run[]): void {
  let i = 0, j = 0;
  while (i < above.length && j < below.length) {
    const a = above[i], b = below[j];
    if (!a || !b) break;
    if (a.right <= b.left) { i++; continue; }
    if (b.right <= a.left) { j++; continue; }
    if ((i === 0 || edge(above, i - 1, "right") <= b.left) && (i + 1 === above.length || edge(above, i + 1, "left") >= b.right) &&
      (j === 0 || edge(below, j - 1, "right") <= a.left) && (j + 1 === below.length || edge(below, j + 1, "left") >= a.right)) {
      a.bottomLeft = b.topLeft = (a.left + b.left) / 2;
      a.bottomRight = b.topRight = (a.right + b.right) / 2;
    }
    if (a.right <= b.right) i++;
    if (b.right <= a.right) j++;
  }
}

function uncovered(runs: Run[], neighbour: Run[], y: number, up: boolean, ledges: Ledge[]): void {
  const left = up ? "topLeft" : "bottomLeft", right = up ? "topRight" : "bottomRight";
  const otherLeft = up ? "bottomLeft" : "topLeft", otherRight = up ? "bottomRight" : "topRight";
  let first = 0;
  for (const run of runs) {
    let x = run[left];
    const end = run[right];
    while (first < neighbour.length && edge(neighbour, first, otherRight) <= x) first++;
    for (let j = first; j < neighbour.length && edge(neighbour, j, otherLeft) < end; j++) {
      const start = edge(neighbour, j, otherLeft), stop = edge(neighbour, j, otherRight);
      if (start > x + .005) ledges.push([x, Math.min(end, start), y, up]);
      x = Math.max(x, stop);
    }
    if (end > x + .005) ledges.push([x, end, y, up]);
  }
}

function cast(line: Line): Solid | null {
  if (!surface) return null;
  const { canvas, ctx, cap } = surface;
  if (Object.hasOwn(line, "solid")) return line.solid ?? null;
  // A long imported name still uses one shaping call and a bounded alpha mask.
  const ratio = Math.min(1, 512 / line.pixels, 78 / line.tall), pad = 3;
  canvas.width = Math.ceil(line.pixels * ratio) + 2 * pad;
  canvas.height = Math.ceil(line.tall * ratio) + 2 * pad;
  const w = canvas.width, h = canvas.height, baseline = pad + line.ascent * ratio;
  ctx.scale(ratio, ratio);
  ctx.font = font;
  ctx.direction = line.rtl ? "rtl" : "ltr";
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.fillText(line.text, pad / ratio + line.left, baseline / ratio);
  const rgba = ctx.getImageData(0, 0, w, h).data, rows: Run[][] = [];
  let min = Infinity, max = -Infinity;
  for (let y = 0; y < h; y++) {
    const row = scanline(rgba, y, w);
    for (const span of row) {
      min = Math.min(min, span.left); max = Math.max(max, span.right);
    }
    if (y) joinBorder(rows[y - 1] ?? [], row);
    rows.push(row);
  }
  if (!(max > min)) return line.solid = null;
  const faces: InkFace[] = [], ledges: Ledge[] = [];
  let previous = new Map<string, InkFace>();
  for (let y = 0; y < h; y++) {
    const row = rows[y] ?? [], active = new Map<string, InkFace>();
    uncovered(row, rows[y - 1] || [], y, true, ledges);
    uncovered(row, rows[y + 1] || [], y + 1, false, ledges);
    for (const { topLeft: lt, topRight: rt, bottomLeft: lb, bottomRight: rb } of row) {
      const old = previous.get(lt + "/" + rt), dl = lb - lt, dr = rb - rt;
      if (old && Math.abs(old.dl - dl) < .025 && Math.abs(old.dr - dr) < .025) {
        old.lb = lb; old.rb = rb; old.end = y + 1;
        active.set(lb + "/" + rb, old);
      } else {
        const face: InkFace = { lt, rt, lb, rb, top: y, end: y + 1, dl, dr };
        faces.push(face); active.set(lb + "/" + rb, face);
      }
    }
    previous = active;
  }
  return line.solid = { faces, ledges, baseline, center: (min + max) / 2, xUnit: line.width / (max - min), yUnit: 1 / (ratio * cap) };
}

export const drawNativeSign: SignDraw = (mesh: MeshSink, text, { x = 0, y = 0, z = 0, height = 1, width = Infinity, depth,
  face = "#f2db9c", side = "#815649", reverse = false } = {}) => {
  const line = layout(text);
  if (!line || !Number.isFinite(height) || !(height > 0 && width > 0)) return 0;
  const scale = Math.min(height, width / line.width), sign = reverse ? -1 : 1;
  const extrusion = depth ?? scale * .14;
  if (!Number.isFinite(extrusion) || extrusion < 0) return 0;
  const ink = cast(line);
  if (!ink) return 0;
  const point = (u: number, v: number, front: boolean): number[] => [x + (u - ink.center) * ink.xUnit * scale * sign, y + (ink.baseline - v) * ink.yUnit * scale, z + (front ? extrusion * sign : 0)];
  function outlineEdge(a: UV, b: UV, shade: number): void {
    if (extrusion) mesh.face([point(...a, false), point(...b, false), point(...b, true), point(...a, true)], side, shade);
  }
  for (const { lt, rt, lb, rb, top, end } of ink.faces) {
    const a: UV = [lt, top], b: UV = [lb, end], c: UV = [rb, end], d: UV = [rt, top];
    const corners: UV[] = [a, b, c, d];
    mesh.face(corners.map(p => point(...p, true)), face);
    if (extrusion) mesh.face(corners.reverse().map(p => point(...p, false)), side, .72);
    outlineEdge(a, b, .83); outlineEdge(c, d, .92);
  }
  for (const [l, r, v, up] of ink.ledges)
    if (up) outlineEdge([r, v], [l, v], 1.04); else outlineEdge([l, v], [r, v], .68);
  return line.width * scale;
};
