// Finds the window glass on a restored front, pixel by pixel, so the evening light shines only through real panes.
// A pane is a smooth, dark, neutral patch; panes side by side make a window if something lighter frames them.
// In doubt a window stays dark: a dark window is always right, a glowing wall or door never.
import { RECESS_FLAG } from "../src/worlds/engines/street/three/city-photo-recess.ts";

/** Alpha of the glass of a pane that lies flush in the wall; everything else there stays solid wall (255). */
export const GLASS_MASK_ALPHA = 196;
/** Alpha of what is not glass inside an opening cut into the wall: bars, painted panels (the glass there keeps 128). */
export const OPENING_PAINT_ALPHA = 96;

export interface GlassInput {
  readonly rgba: Uint8Array;
  readonly w: number;
  readonly h: number;
  readonly pxPerM: number;
}

const lumOf = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
// The most two neighbour pixels of one pane differ in a channel.
const SMOOTH = 7;
// Panes this near each other belong to one window, and its frame lies this far outside them, in metres.
const BAR = 0.14, FRAME_REACH = 0.07;

/** The colour of the wall: the middle one of the two rims of the front, where a house has no windows. */
export function rimWallColor({ rgba, w, h, pxPerM }: GlassInput): [number, number, number] {
  const seen: [number[], number[], number[]] = [[], [], []], from = Math.round(0.1 * pxPerM), to = Math.round(0.32 * pxPerM);
  for (let y = Math.round(h * 0.3); y < h * 0.8; y += 2) for (let d = from; d < to; d++) for (const x of [d, w - 1 - d]) {
    const o = (y * w + x) * 4;
    if (x >= 0 && x < w && rgba[o + 3]! >= 128) seen.forEach((list, c) => list.push(rgba[o + c]!));
  }
  return seen.map((list) => list.sort((a, b) => a - b)[list.length >> 1] ?? 100) as [number, number, number];
}

type Box = [x0: number, x1: number, y0: number, y1: number];
export interface GlassWindows { glass: Uint8Array; boxes: Box[] }

/** The windows that can light up: 1 on their glass (not on walls, frames, bars, shutters, painted panels or doors), and
 *  the pixel box of each. */
export function glassWindows(input: GlassInput): GlassWindows {
  const { rgba, w, h, pxPerM } = input, wallRgb = rimWallColor(input);
  const marks = new Int32Array(w * h), queue = new Int32Array(w * h), out = new Uint8Array(w * h);
  const could = (i: number): boolean => {
    const o = i * 4, r = rgba[o]!, g = rgba[o + 1]!, b = rgba[o + 2]!, l = lumOf(r, g, b);
    // Neutral and dark: no red paint or brick, no blue or green paint.
    return rgba[o + 3]! >= 100 && l > 14 && l < 118 && r - b < 26 && r - g < 13 && b - r < Math.max(5, l * 0.1) && g - r < Math.max(5, l * 0.12);
  };
  const apart = (o: number, to: readonly number[]): number => Math.max(...to.map((v, c) => Math.abs(rgba[o + c]! - v)));
  interface Pane { box: Box; size: number; sum: number[]; ids: number[] }
  const panes: Pane[] = [];
  let id = 0;
  for (let start = 0; start < w * h; start++) {
    if (marks[start] || !could(start)) continue;
    let head = 0, tail = 0;
    const box: Box = [w, 0, h, 0], sum = [0, 0, 0];
    marks[start] = ++id; queue[tail++] = start;
    while (head < tail) {
      const at = queue[head++]!, x = at % w, y = (at - x) / w, o = at * 4;
      box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y);
      for (let c = 0; c < 3; c++) sum[c]! += rgba[o + c]!;
      for (const next of [x > 0 ? at - 1 : -1, x + 1 < w ? at + 1 : -1, y > 0 ? at - w : -1, y + 1 < h ? at + w : -1]) {
        if (next < 0 || marks[next] || !could(next)) continue;
        const n = next * 4;
        if (Math.max(Math.abs(rgba[n]! - rgba[o]!), Math.abs(rgba[n + 1]! - rgba[o + 1]!), Math.abs(rgba[n + 2]! - rgba[o + 2]!)) > SMOOTH) continue;
        marks[next] = id; queue[tail++] = next;
      }
    }
    const pw = box[1] - box[0] + 1, ph = box[3] - box[2] + 1;
    if (Math.min(pw, ph) < 0.1 * pxPerM || pw > 2.4 * pxPerM || ph > 3 * pxPerM || tail < pw * ph * 0.55) continue;
    if (Math.max(...sum.map((v, c) => Math.abs(v / tail - wallRgb[c]!))) < 11) continue;
    panes.push({ box, size: tail, sum, ids: [id] });
  }
  // Join the panes of one window.
  const near = BAR * pxPerM;
  for (let joined = true; joined;) {
    joined = false;
    for (let i = 0; i < panes.length; i++) for (let j = panes.length - 1; j > i; j--) {
      const p = panes[i]!, q = panes[j]!;
      // A shutter beside a window has its own paint.
      if (Math.max(...p.sum.map((v, c) => Math.abs(v / p.size - q.sum[c]! / q.size))) > 14) continue;
      if (q.box[0] - p.box[1] > near || p.box[0] - q.box[1] > near || q.box[2] - p.box[3] > near || p.box[2] - q.box[3] > near) continue;
      p.box = [Math.min(p.box[0], q.box[0]), Math.max(p.box[1], q.box[1]), Math.min(p.box[2], q.box[2]), Math.max(p.box[3], q.box[3])];
      p.size += q.size; p.sum = p.sum.map((v, c) => v + q.sum[c]!); p.ids.push(...q.ids);
      panes.splice(j, 1);
      joined = true;
    }
  }
  const reach = Math.max(2, Math.round(FRAME_REACH * pxPerM)), boxes: Box[] = [];
  for (const { box, size, sum, ids } of panes) {
    const [x0, x1, y0, y1] = box, wM = (x1 - x0 + 1) / pxPerM, hM = (y1 - y0 + 1) / pxPerM, sillM = (h - 1 - y1) / pxPerM;
    if (wM < 0.35 || hM < 0.4 || wM > 2.2 || hM > wM * 3.3 || hM > 3.4 || size < (x1 - x0 + 1) * (y1 - y0 + 1) * 0.5) continue;
    const mean = sum.map((v) => v / size), light = lumOf(mean[0]!, mean[1]!, mean[2]!);
    // A door, a cellar hatch, or a door over a high stoop: black or black-green paint, where glass is warm grey.
    if ((sillM < 1.25 && (wM < 1.5 || hM < 1)) || (sillM < 4.5 && light < 46 && mean[2]! > mean[0]! - 1.5)) continue;
    const lighter = (points: [number, number][]): boolean => {
      const seen = points.filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < h);
      return seen.filter(([x, y]) => { const o = (y * w + x) * 4; return lumOf(rgba[o]!, rgba[o + 1]!, rgba[o + 2]!) > light + 18; }).length > seen.length * 0.55;
    };
    const row = (y: number): [number, number][] => Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, y]);
    const column = (x: number): [number, number][] => Array.from({ length: y1 - y0 + 1 }, (_, i) => [x, y0 + i]);
    if (!lighter(column(x0 - reach)) || !lighter(column(x1 + reach)) || !(lighter(row(y0 - reach)) || lighter(row(y1 + reach)))) continue;
    // A piece of wall between two windows has white on both sides too, but nothing near it is more like the wall than it is.
    const middle = (points: [number, number][], c: number): number => points.map(([x, y]) => rgba[(y * w + x) * 4 + c]!).sort((a, b) => a - b)[points.length >> 1] ?? 255;
    const offWall = Math.max(...mean.map((v, c) => Math.abs(v - wallRgb[c]!)));
    let nearest = 255;
    for (let d = 0.2; d <= 0.61; d += 0.1) for (const x of [Math.round(x0 - d * pxPerM), Math.round(x1 + d * pxPerM)]) if (x >= 0 && x < w)
      nearest = Math.min(nearest, Math.max(...wallRgb.map((v, c) => Math.abs(middle(column(x), c) - v))));
    if (nearest >= offWall) continue;
    boxes.push(box);
    // Its panes, and what else in it has their colour rather than the wall's.
    const own = new Set(ids);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x, off = apart(i * 4, mean);
      if (own.has(marks[i]!) || (off <= 12 && off < apart(i * 4, wallRgb))) out[i] = 1;
    }
  }
  // Specks of reflection inside a pane belong to it; a bar is wider than what closes here.
  for (let pass = 0; pass < 2; pass++) {
    const was = out.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (was[i] || !could(i)) continue;
      const beside = was[i - 1]! + was[i + 1]! + was[i - w]! + was[i + w]! + was[i - w - 1]! + was[i - w + 1]! + was[i + w - 1]! + was[i + w + 1]!;
      if (beside >= 5) out[i] = 1;
    }
  }
  return { glass: out, boxes };
}

type Win = [x0: number, x1: number, y0: number, y1: number, flags: number];

/** Writes the glass into the alpha of a front, and gives its openings: the ones cut into the wall, as found before, and
 *  a flush pane for every other window. */
export function stampGlass(input: GlassInput, openings: readonly Win[]): Win[] {
  const { rgba, w, h, pxPerM } = input, { glass, boxes } = glassWindows(input), around = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  const wallRgb = rimWallColor(input);
  // An opening whose surface has the colour of the wall is wall: it closes again.
  const cut = openings.filter(([x0M, x1M, y0M, y1M, flags]) => {
    if (!(flags & RECESS_FLAG) || flags & 1) return flags & 1;
    const pixels: number[] = [];
    for (let y = Math.max(0, Math.floor(h - y1M * pxPerM)); y <= Math.min(h - 1, h - y0M * pxPerM); y++)
      for (let x = Math.max(0, Math.floor(x0M * pxPerM)); x <= Math.min(w - 1, x1M * pxPerM); x++) if (rgba[(y * w + x) * 4 + 3] === 128) pixels.push(y * w + x);
    const wall = pixels.filter((i) => wallRgb.every((v, c) => Math.abs(rgba[i * 4 + c]! - v) < 14)).length;
    if (wall < pixels.length * 0.6 || pixels.some((i) => glass[i])) return true;
    for (const i of pixels) rgba[i * 4 + 3] = 255;
    return false;
  });
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] === 128 && !glass[i]) {
      const x = (i % w) / pxPerM, y = (h - Math.floor(i / w)) / pxPerM;
      if (!cut.some(([x0, x1, y0, y1, flags]) => flags & 1 && x >= x0 - 0.05 && x <= x1 + 0.05 && y >= y0 - 0.3 && y <= y1 + 0.05)) rgba[i * 4 + 3] = OPENING_PAINT_ALPHA;
      // One pixel in from the frame, so that no filtering lights the frame itself.
    } else if (rgba[i * 4 + 3] === 255 && glass[i] && around.every((d) => glass[i + d])) rgba[i * 4 + 3] = GLASS_MASK_ALPHA;
  }
  const flush = boxes.map(([x0, x1, y0, y1]): Win => [x0 / pxPerM, (x1 + 1) / pxPerM, (h - y1 - 1) / pxPerM, (h - y0) / pxPerM, 0])
    .filter(([x0, x1, y0, y1]) => !cut.some(([a0, a1, b0, b1]) => Math.min(x1, a1) - Math.max(x0, a0) > 0.1 && Math.min(y1, b1) - Math.max(y0, b0) > 0.1));
  return [...cut, ...flush.map((win) => win.map((v) => Math.round(v * 100) / 100) as Win)];
}
