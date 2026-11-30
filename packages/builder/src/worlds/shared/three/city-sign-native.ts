// @ts-nocheck
// Shape the whole line with the installed system fonts. Grapheme joining,
// combining marks and bidirectional ordering stay with the browser.
const font = "600 40px system-ui, sans-serif";
const cache = new Map();
let canvas, ctx, direction, cap;

function layout(text) {
  if (!globalThis.document?.createElement || typeof text !== "string" || !text.trim()) return null;
  if (cache.has(text)) return cache.get(text);
  if (!ctx) {
    canvas = document.createElement("canvas");
    ctx = canvas.getContext?.("2d", { willReadFrequently: true });
    if (!ctx?.getImageData) return null;
    ctx.font = font;
    cap = ctx.measureText("H").actualBoundingBoxAscent;
    direction = document.createElement("span");
    direction.dir = "auto";
  }
  if (!(cap > 0)) return null;
  direction.textContent = text;
  const rtl = globalThis.CSS?.supports("selector(:dir(rtl))") && direction.matches(":dir(rtl)");
  ctx.font = font;
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText(text);
  const pixels = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  if (!(pixels > 0 && tall > 0)) return null;
  const line = {
    text, rtl, pixels, tall, width: pixels / cap,
    left: m.actualBoundingBoxLeft, ascent: m.actualBoundingBoxAscent
  };
  if (cache.size >= 512) cache.delete(cache.keys().next().value);
  cache.set(text, line);
  return line;
}

export function measureNativeSign(text) {
  return layout(text)?.width || 0;
}

// One subpixel boundary per run of ink. Interpolation keeps diagonal strokes
// and the loop of a character continuous even when the roof is viewed close up.
function scanline(rgba, row, w) {
  const spans = [], threshold = 104;
  let previous = 0, left;
  for (let x = 0; x < w; x++) {
    const alpha = rgba[(row * w + x) * 4 + 3];
    if ((previous < threshold) !== (alpha < threshold)) {
      const edge = x - .5 + (threshold - previous) / (alpha - previous);
      if (alpha >= threshold) left = edge;
      else spans.push({ left, right: edge, topLeft: left, topRight: edge, bottomLeft: left, bottomRight: edge });
    }
    previous = alpha;
  }
  return spans;
}

// Join a pair of runs only if each has exactly one neighbour. Splits, dots
// and the ledges around a counter keep their actual horizontal outlines.
function joinBorder(above, below) {
  let i = 0, j = 0;
  while (i < above.length && j < below.length) {
    const a = above[i], b = below[j];
    if (a.right <= b.left) { i++; continue; }
    if (b.right <= a.left) { j++; continue; }
    if ((i === 0 || above[i - 1].right <= b.left) && (i + 1 === above.length || above[i + 1].left >= b.right) &&
      (j === 0 || below[j - 1].right <= a.left) && (j + 1 === below.length || below[j + 1].left >= a.right)) {
      a.bottomLeft = b.topLeft = (a.left + b.left) / 2;
      a.bottomRight = b.topRight = (a.right + b.right) / 2;
    }
    if (a.right <= b.right) i++;
    if (b.right <= a.right) j++;
  }
}

function uncovered(runs, neighbour, y, up, ledges) {
  const left = up ? "topLeft" : "bottomLeft", right = up ? "topRight" : "bottomRight";
  const otherLeft = up ? "bottomLeft" : "topLeft", otherRight = up ? "bottomRight" : "topRight";
  let first = 0;
  for (const run of runs) {
    let x = run[left];
    const end = run[right];
    while (first < neighbour.length && neighbour[first][otherRight] <= x) first++;
    for (let j = first; j < neighbour.length && neighbour[j][otherLeft] < end; j++) {
      const start = neighbour[j][otherLeft], stop = neighbour[j][otherRight];
      if (start > x + .005) ledges.push([x, Math.min(end, start), y, up]);
      x = Math.max(x, stop);
    }
    if (end > x + .005) ledges.push([x, end, y, up]);
  }
}

function cast(line) {
  if (Object.hasOwn(line, "solid")) return line.solid;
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
  const rgba = ctx.getImageData(0, 0, w, h).data, rows = [];
  let min = Infinity, max = -Infinity;
  for (let y = 0; y < h; y++) {
    const row = scanline(rgba, y, w);
    for (const span of row) {
      min = Math.min(min, span.left); max = Math.max(max, span.right);
    }
    if (y) joinBorder(rows[y - 1], row);
    rows.push(row);
  }
  if (!(max > min)) return line.solid = null;
  const faces = [], ledges = [];
  let previous = new Map();
  for (let y = 0; y < h; y++) {
    const row = rows[y], active = new Map();
    uncovered(row, rows[y - 1] || [], y, true, ledges);
    uncovered(row, rows[y + 1] || [], y + 1, false, ledges);
    for (const { topLeft: lt, topRight: rt, bottomLeft: lb, bottomRight: rb } of row) {
      const old = previous.get(lt + "/" + rt), dl = lb - lt, dr = rb - rt;
      if (old && Math.abs(old.dl - dl) < .025 && Math.abs(old.dr - dr) < .025) {
        old.lb = lb; old.rb = rb; old.end = y + 1;
        active.set(lb + "/" + rb, old);
      } else {
        const face = { lt, rt, lb, rb, top: y, end: y + 1, dl, dr };
        faces.push(face); active.set(lb + "/" + rb, face);
      }
    }
    previous = active;
  }
  return line.solid = { faces, ledges, baseline, center: (min + max) / 2, xUnit: line.width / (max - min), yUnit: 1 / (ratio * cap) };
}

export function drawNativeSign(mesh, text, { x = 0, y = 0, z = 0, height = 1, width = Infinity, depth,
  face = "#f2db9c", side = "#815649", reverse = false } = {}) {
  const line = layout(text);
  if (!line || !Number.isFinite(height) || !(height > 0 && width > 0)) return 0;
  const scale = Math.min(height, width / line.width), sign = reverse ? -1 : 1;
  const extrusion = depth ?? scale * .14;
  if (!Number.isFinite(extrusion) || extrusion < 0) return 0;
  const ink = cast(line);
  if (!ink) return 0;
  const point = (u, v, front) => [x + (u - ink.center) * ink.xUnit * scale * sign, y + (ink.baseline - v) * ink.yUnit * scale, z + (front ? extrusion * sign : 0)];
  function edge(a, b, shade) {
    if (extrusion) mesh.face([point(...a, false), point(...b, false), point(...b, true), point(...a, true)], side, shade);
  }
  for (const { lt, rt, lb, rb, top, end } of ink.faces) {
    const a = [lt, top], b = [lb, end], c = [rb, end], d = [rt, top];
    const corners = [a, b, c, d];
    mesh.face(corners.map(p => point(...p, true)), face);
    if (extrusion) mesh.face(corners.reverse().map(p => point(...p, false)), side, .72);
    edge(a, b, .83); edge(c, d, .92);
  }
  for (const [l, r, v, up] of ink.ledges)
    if (up) edge([r, v], [l, v], 1.04); else edge([l, v], [r, v], .68);
  return line.width * scale;
}
