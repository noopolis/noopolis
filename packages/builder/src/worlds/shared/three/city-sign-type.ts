// @ts-nocheck
import { capUnits, glyphs, kernAlphabet, kernPairs, shapes } from "../layout/city-sign-font.ts";

const outlines = new Map(), kerning = new Map();
const bytes = value => Uint8Array.from(atob(value), character => character.charCodeAt(0));
const pairs = bytes(kernPairs);
for (let i = 0; i < pairs.length; i += 3)
  kerning.set(kernAlphabet[pairs[i]] + kernAlphabet[pairs[i+1]], pairs[i+2] - 128);

function outline(id) {
  if (outlines.has(id)) return outlines.get(id);
  const data = bytes(shapes[id]), rings = data.subarray(1, 1 + data[0]);
  const count = rings.reduce((sum, size) => sum + size, 0);
  const xy = data.subarray(1 + rings.length, 1 + rings.length + count*2);
  const caps = [];
  for (let start = 1 + rings.length + count*2; start < data.length;) {
    const end = start + 1 + data[start];
    caps.push(data.subarray(start + 1, end));
    start = end;
  }
  let width = 0;
  for (let i = 0; i < xy.length; i += 2) width = Math.max(width, xy[i]);
  const edgeLight = [new Uint8Array(count), new Uint8Array(count)];
  let start = 0;
  for (const length of rings) {
    const end = start + length;
    for (let i = start; i < end; i++) {
      const next = i + 1 === end ? start : i + 1;
      const dx = xy[2*next] - xy[2*i], dy = xy[2*next+1] - xy[2*i+1];
      const normal = .16 / Math.hypot(dx,dy);
      edgeLight[0][i] = Math.round(255 * (.79 + normal * (-.45*dy - .88*dx)));
      edgeLight[1][i] = Math.round(255 * (.79 + normal * (.45*dy - .88*dx)));
    }
    start = end;
  }
  const form = { rings, xy, caps, edgeLight, width };
  outlines.set(id, form);
  return form;
}

const kernAs = {
  "Æ":"AE", "æ":"ae", "Œ":"OE", "œ":"oe", "Ø":"O", "ø":"o", "Ł":"L", "ł":"l",
  "ß":"ss", "ẞ":"SS", "Ð":"D", "ð":"d", "Đ":"D", "đ":"d", "ı":"i", "‘":"'", "’":"'", "“":'"', "”":'"',
};

function layout(text, collect = false) {
  if (typeof text !== "string") return null;
  let pen = 0, previous = "", left = Infinity, right = -Infinity;
  const parts = collect ? [] : null;
  for (const letter of text.normalize("NFC")) {
    const metrics = glyphs[letter];
    if (!metrics) return null;
    const key = kernAs[letter] || letter.normalize("NFD")[0];
    pen += kerning.get(previous + key[0]) || 0;
    previous = key.at(-1);
    for (let i = 1; i < metrics.length; i += 3) {
      const form = outline(metrics[i]), x = pen + metrics[i+1];
      parts?.push({ form, x, y: metrics[i+2] });
      left = Math.min(left, x);
      right = Math.max(right, x + form.width);
    }
    pen += metrics[0];
  }
  return right > left ? { parts, middle: (left + right) / 2, width: right - left } : null;
}

// The actual ink span at a cap height of one. A complete unsupported line
// uses its caller's native shaping fallback, including scripts with joining.
export function measureSign(text) {
  return (layout(text)?.width || 0) / capUnits;
}

// (x,y,z) centers the baseline on the mounting plane; reverse faces -Z.
// Fit width and height with one scale so a wide name keeps its letterforms.
export function drawSignLine(mesh, text, { x=0, y=0, z=0, height=1, width=Infinity, depth,
  face="#f2db9c", side="#815649", reverse=false } = {}) {
  const line = layout(text, true);
  if (!line || !Number.isFinite(height) || height <= 0 || !(width > 0)) return 0;
  const scale = Math.min(height / capUnits, width / line.width);
  const extrusion = depth ?? scale * capUnits * .14;
  if (!Number.isFinite(extrusion) || extrusion < 0) return 0;
  const direction = reverse ? -1 : 1, frontZ = z + direction * extrusion;
  for (const { form, x: dx, y: dy } of line.parts) {
    const front = [], rear = [];
    for (let i = 0; i < form.xy.length; i += 2) {
      const px = x + direction * (dx + form.xy[i] - line.middle) * scale;
      const py = y + (dy + form.xy[i+1]) * scale;
      front.push([px, py, frontZ]);
      if (extrusion) rear.push([px, py, z]);
    }
    for (const polygon of form.caps) {
      mesh.face(Array.from(polygon, index => front[index]), face);
      if (extrusion) mesh.face(Array.from(polygon, index => rear[index]).reverse(), side, .82);
    }
    if (!extrusion) continue;
    let start = 0;
    for (const length of form.rings) {
      const end = start + length;
      for (let i = start; i < end; i++) {
        const next = i + 1 === end ? start : i + 1;
        mesh.face([rear[i], rear[next], front[next], front[i]], side, form.edgeLight[reverse ? 1 : 0][i] / 255);
      }
      start = end;
    }
  }
  return line.width * scale;
}
