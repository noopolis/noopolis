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
// Sashes above each other belong to one window over a rail this thick, whatever shows behind them.
const RAIL = 0.24, SASH_EDGE = 0.07;
// A row or column of a window with less glass than this is a bar, and the most of the rest that may not be glass.
const BAR_LIGHT = 0.45, SPOTS = 0.05;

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
    return rgba[o + 3]! >= 100 && l > 14 && l < 114 && r - b < 20 && r - g < 11 && b - r < Math.max(5, l * 0.1) && g - r < Math.max(5, l * 0.12);
  };
  const apart = (o: number, to: readonly number[]): number => Math.max(...to.map((v, c) => Math.abs(rgba[o + c]! - v)));
  interface Pane { box: Box; size: number; sum: number[]; ids: number[] }
  // Black or black-green paint low on the front is a door or a hatch, where glass is warm grey.
  const doorPaint = ({ box, size, sum }: Pane): boolean => (h - 1 - box[3]) / pxPerM < 4.5 && lumOf(sum[0]! / size, sum[1]! / size, sum[2]! / size) < 46 && sum[2]! / size > sum[0]! / size - 1.5;
  const stacked = (p: Pane, q: Pane): boolean => Math.abs(p.box[0] - q.box[0]) <= SASH_EDGE * pxPerM && Math.abs(p.box[1] - q.box[1]) <= SASH_EDGE * pxPerM
    && Math.max(p.box[2] - q.box[3], q.box[2] - p.box[3]) <= RAIL * pxPerM && !doorPaint(p) && !doorPaint(q);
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
      if (!stacked(p, q) && Math.max(...p.sum.map((v, c) => Math.abs(v / p.size - q.sum[c]! / q.size))) > 14) continue;
      if (!stacked(p, q) && (q.box[0] - p.box[1] > near || p.box[0] - q.box[1] > near || q.box[2] - p.box[3] > near || p.box[2] - q.box[3] > near)) continue;
      p.box = [Math.min(p.box[0], q.box[0]), Math.max(p.box[1], q.box[1]), Math.min(p.box[2], q.box[2]), Math.max(p.box[3], q.box[3])];
      p.size += q.size; p.sum = p.sum.map((v, c) => v + q.sum[c]!); p.ids.push(...q.ids);
      panes.splice(j, 1);
      joined = true;
    }
  }
  const reach = Math.max(2, Math.round(FRAME_REACH * pxPerM)), boxes: Box[] = [];
  for (const { box, size, sum, ids } of panes) {
    const [x0, x1, y0, y1] = box, wM = (x1 - x0 + 1) / pxPerM, hM = (y1 - y0 + 1) / pxPerM, sillM = (h - 1 - y1) / pxPerM;
    // Wide and low is a frieze or a sign board.
    if (wM < 0.35 || hM < 0.4 || (hM < 0.7 && wM > hM * 1.8) || wM > 2.2 || hM > wM * 3.3 || hM > 3.4 || size < (x1 - x0 + 1) * (y1 - y0 + 1) * 0.5) continue;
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
    // A window has a frame on both sides; where the wall itself begins there, it is an open shutter.
    if ([x0 - reach, x1 + reach].some((x) => Math.max(...wallRgb.map((v, c) => Math.abs(middle(column(x), c) - v))) < 14)) continue;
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
  return { glass: out, boxes: boxes.filter((box) => !ornate(out, input, box)) };
}

/** Whether something stands before the glass of a window: ironwork, leading, plants, or what the glass mirrors. Its pane
 *  would show as a stencil, so it is taken off the glass. Else small dark breaks in it close, so that it shines evenly. */
function ornate(glass: Uint8Array, { rgba, w, pxPerM }: GlassInput, [x0, x1, y0, y1]: Box): boolean {
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, across = new Float64Array(bh), down = new Float64Array(bw);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (glass[(y0 + y) * w + x0 + x]) { across[y]! += 1 / bw; down[x]! += 1 / bh; }
  // Bars run straight across a window: more than a few dark spots between them are something else.
  let clear = 0, spots = 0;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (across[y]! > BAR_LIGHT && down[x]! > BAR_LIGHT) {
    clear++;
    if (!glass[(y0 + y) * w + x0 + x]) spots++;
  }
  const seen = new Set<number>(), small: number[][] = [];
  let specks = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (glass[y * w + x] || seen.has(y * w + x)) continue;
    const part = [y * w + x], b = [x, x, y, y];
    seen.add(part[0]!);
    for (let k = 0; k < part.length; k++) {
      const px = part[k]! % w, py = (part[k]! - px) / w;
      b[0] = Math.min(b[0]!, px); b[1] = Math.max(b[1]!, px); b[2] = Math.min(b[2]!, py); b[3] = Math.max(b[3]!, py);
      for (const [qx, qy] of [[px - 1, py], [px + 1, py], [px, py - 1], [px, py + 1]] as const) {
        const q = qy * w + qx;
        if (qx >= x0 && qx <= x1 && qy >= y0 && qy <= y1 && !glass[q] && !seen.has(q)) { seen.add(q); part.push(q); }
      }
    }
    const pw = b[1]! - b[0]! + 1, ph = b[3]! - b[2]! + 1;
    if (b[0] === x0 || b[1] === x1 || b[2] === y0 || b[3] === y1) continue;
    // Pieces of a bar are long and thin.
    if (part.length > (0.03 * pxPerM) ** 2 && Math.max(pw, ph) < 4 * Math.min(pw, ph)) specks++;
    if (Math.max(pw, ph) <= 0.16 * pxPerM && part.every((i) => lumOf(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!) < 114)) small.push(part);
  }
  const bad = specks > 3 || !clear || spots >= clear * SPOTS;
  if (bad) for (let y = y0; y <= y1; y++) glass.fill(0, y * w + x0, y * w + x1 + 1);
  else for (const part of small) for (const i of part) glass[i] = 1;
  return bad;
}

type Win = [x0: number, x1: number, y0: number, y1: number, flags: number];

/** Writes the glass into the alpha of a front, and gives its openings: the ones cut into the wall, as found before, and
 *  a flush pane for every other window. `known` is the glass the restoration already marked. */
export function stampGlass(input: GlassInput, openings: readonly Win[], known?: GlassWindows): Win[] {
  const { rgba, w, h, pxPerM } = input, { glass, boxes } = known ?? glassWindows(input), around = [-1, 1, -2, 2, -w, w, -w - 1, -w + 1, w - 1, w + 1, -2 * w, 2 * w, -3 * w, 3 * w];
  // The soft outline of the roof is wall, whatever its alpha says.
  for (let o = 3; o < rgba.length; o += 4) if (rgba[o]! > 128) rgba[o] = 255;
  const wallRgb = rimWallColor(input);
  const near = (i: number, limit: number): boolean => wallRgb.every((v, c) => Math.abs(rgba[i * 4 + c]! - v) < limit);
  // An opening whose surface has the colour of the wall is wall. One with wall just inside an edge was cut beside its
  // window, and its reveal would frame plain brick. Both close again: the photo stays whole there.
  const cut = openings.filter(([x0M, x1M, y0M, y1M, flags]) => {
    if (!(flags & RECESS_FLAG) || flags & 1) return flags & 1;
    const x0 = Math.max(0, Math.floor(x0M * pxPerM)), x1 = Math.min(w - 1, Math.ceil(x1M * pxPerM)), y0 = Math.max(0, Math.floor(h - y1M * pxPerM)), y1 = Math.min(h - 1, Math.ceil(h - y0M * pxPerM));
    const deep = Math.max(2, Math.round(0.06 * pxPerM)), pixels: number[] = [], rims: number[][] = [[], [], [], []];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      if (rgba[i * 4 + 3] !== 128) continue;
      pixels.push(i);
      [x - x0, x1 - x, y - y0, y1 - y].forEach((d, side) => { if (d <= deep) rims[side]!.push(i); });
    }
    const share = (list: readonly number[], limit: number): number => list.filter((i) => near(i, limit) && !glass[i]).length / Math.max(1, list.length);
    const lit = pixels.filter((i) => glass[i]).length;
    if (rims.every((rim) => share(rim, 14) < 0.25) && (share(pixels, 14) < 0.6 || lit)) {
      // Light over a part of a window only would be a loose bright patch: all of it stays dark.
      if (lit < pixels.length * 0.4) for (const i of pixels) glass[i] = 0;
      return true;
    }
    for (const i of pixels) rgba[i * 4 + 3] = 255;
    return false;
  });
  for (let i = 0; i < w * h; i++) {
    const x = (i % w) / pxPerM, y = (h - Math.floor(i / w)) / pxPerM;
    // Glass and reveal reach 3 cm past an opening: what is cut beyond that would show the built wall behind.
    if (rgba[i * 4 + 3] === 128 && !cut.some(([x0, x1, y0, y1]) => x >= x0 - 0.02 && x <= x1 + 0.02 && y >= y0 - 0.3 && y <= y1 + 0.02)) rgba[i * 4 + 3] = 255;
    if (rgba[i * 4 + 3] === 128 && !glass[i]) {
      if (!cut.some(([x0, x1, y0, y1, flags]) => flags & 1 && x >= x0 - 0.05 && x <= x1 + 0.05 && y >= y0 - 0.3 && y <= y1 + 0.05)) rgba[i * 4 + 3] = OPENING_PAINT_ALPHA;
      // In from the frame (more so up and down, where the upper floors are packed closer), so that no filtering lights it.
    } else if (rgba[i * 4 + 3] === 255 && glass[i] && around.every((d) => glass[i + d])) rgba[i * 4 + 3] = GLASS_MASK_ALPHA;
  }
  const flush = boxes.map(([x0, x1, y0, y1]): Win => [x0 / pxPerM, (x1 + 1) / pxPerM, (h - y1 - 1) / pxPerM, (h - y0) / pxPerM, 0])
    .filter(([x0, x1, y0, y1]) => !cut.some(([a0, a1, b0, b1]) => Math.min(x1, a1) - Math.max(x0, a0) > 0.1 && Math.min(y1, b1) - Math.max(y0, b0) > 0.1));
  return [...cut, ...flush.map((win) => win.map((v) => Math.round(v * 100) / 100) as Win)];
}

/** Fills what a photo lacks at its two ends, up to the roof line beside it, with its outermost brick mirrored back and
 *  forth: an empty end would show the built wall behind. */
export function fillEnds({ rgba, w, h, pxPerM }: GlassInput): void {
  // Narrow, so that it holds plain wall and not the frame of the first window.
  const piece = Math.max(2, Math.round(0.14 * pxPerM));
  for (const [first, step] of [[0, 1], [w - 1, -1]] as const) {
    const at = (x: number, y: number): number => (y * w + first + step * x) * 4;
    const empty = (y: number): number => { let x = 0; while (x < w && rgba[at(x, y) + 3]! < 90) x++; return x; };
    const low = Array.from({ length: h >> 1 }, (_, i) => empty(h - 1 - i)).sort((a, b) => a - b), usual = low[low.length >> 1]!;
    const beside = Math.min(w - 1, usual + piece);
    let top = 0;
    while (top < h && rgba[at(beside, top) + 3]! < 90) top++;
    for (let y = top; y < h; y++) {
      const run = empty(y);
      if (!run || run > usual + 2 * piece || run + piece + 2 > w) continue;
      // The first two columns of the photo still mix with the key colour beside them.
      for (let x = 0; x < run + 2; x++) {
        const back = (run + 1 - x) % (2 * piece), from = at(run + 2 + Math.min(back, 2 * piece - 1 - back), y);
        for (let c = 0; c < 3; c++) rgba[at(x, y) + c] = rgba[from + c]!;
        rgba[at(x, y) + 3] = 255;
      }
    }
  }
}
