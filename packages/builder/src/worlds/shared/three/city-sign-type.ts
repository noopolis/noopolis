import type { Point } from "../layout/scene-camera.ts";
import type { Material, MeshSink } from "./city-mesh.ts";
import { capUnits, glyphs, kernAlphabet, kernPairs, shapes } from "../layout/city-sign-font.ts";

// How a sign line is drawn. A caller may omit anything; depth defaults to a share of the letter height.
export interface SignLayout {
  x?: number; y?: number; z?: number;
  height?: number;
  width?: number;
  depth?: number | undefined;
  face?: Material;
  side?: Material;
  reverse?: boolean;
}
// Measure a line, or draw it into a mesh and return its width.
export type SignMeasure = (text: string) => number;
export type SignDraw = (mesh: MeshSink, text: string, layout?: SignLayout) => number;

// One glyph shape: ring sizes, packed x/y bytes, triangle caps and the lighting of each edge.
interface Outline {
  rings: Uint8Array;
  xy: Uint8Array;
  caps: Uint8Array[];
  edgeLight: [Uint8Array, Uint8Array];
  width: number;
}
interface Placed { form: Outline; x: number; y: number }
interface Line { parts: Placed[] | null; middle: number; width: number }

const outlines = new Map<number, Outline>(), kerning = new Map<string, number>();
const bytes = (value: string): Uint8Array => Uint8Array.from(atob(value), character => character.charCodeAt(0));
// Every index read below is within the packed data.
const byte = (data: Uint8Array, index: number): number => data[index] ?? 0;
const vertex = (list: Point[], index: number): Point => list[index] ?? [0, 0, 0];
const pairs = bytes(kernPairs);
for (let i = 0; i < pairs.length; i += 3)
  kerning.set(kernAlphabet.charAt(byte(pairs, i)) + kernAlphabet.charAt(byte(pairs, i + 1)), byte(pairs, i + 2) - 128);

function outline(id: number): Outline {
  const known = outlines.get(id);
  if (known) return known;
  const data = bytes(shapes[id] ?? ""), rings = data.subarray(1, 1 + byte(data, 0));
  const count = rings.reduce((sum, size) => sum + size, 0);
  const xy = data.subarray(1 + rings.length, 1 + rings.length + count*2);
  const caps: Uint8Array[] = [];
  for (let start = 1 + rings.length + count*2; start < data.length;) {
    const end = start + 1 + byte(data, start);
    caps.push(data.subarray(start + 1, end));
    start = end;
  }
  let width = 0;
  for (let i = 0; i < xy.length; i += 2) width = Math.max(width, byte(xy, i));
  const edgeLight: [Uint8Array, Uint8Array] = [new Uint8Array(count), new Uint8Array(count)];
  let start = 0;
  for (const length of rings) {
    const end = start + length;
    for (let i = start; i < end; i++) {
      const next = i + 1 === end ? start : i + 1;
      const dx = byte(xy, 2*next) - byte(xy, 2*i), dy = byte(xy, 2*next+1) - byte(xy, 2*i+1);
      const normal = .16 / Math.hypot(dx,dy);
      edgeLight[0][i] = Math.round(255 * (.79 + normal * (-.45*dy - .88*dx)));
      edgeLight[1][i] = Math.round(255 * (.79 + normal * (.45*dy - .88*dx)));
    }
    start = end;
  }
  const form: Outline = { rings, xy, caps, edgeLight, width };
  outlines.set(id, form);
  return form;
}

const kernAs: Readonly<Record<string, string>> = {
  "Æ":"AE", "æ":"ae", "Œ":"OE", "œ":"oe", "Ø":"O", "ø":"o", "Ł":"L", "ł":"l",
  "ß":"ss", "ẞ":"SS", "Ð":"D", "ð":"d", "Đ":"D", "đ":"d", "ı":"i", "‘":"'", "’":"'", "“":'"', "”":'"',
};

function layout(text: unknown, collect = false): Line | null {
  if (typeof text !== "string") return null;
  let pen = 0, previous = "", left = Infinity, right = -Infinity;
  const parts: Placed[] | null = collect ? [] : null;
  for (const letter of text.normalize("NFC")) {
    const metrics = glyphs[letter];
    if (!metrics) return null;
    const key = kernAs[letter] || letter.normalize("NFD").charAt(0);
    pen += kerning.get(previous + key.charAt(0)) || 0;
    previous = key.slice(-1);
    for (let i = 1; i < metrics.length; i += 3) {
      const form = outline(metrics[i] ?? 0), x = pen + (metrics[i+1] ?? 0);
      parts?.push({ form, x, y: metrics[i+2] ?? 0 });
      left = Math.min(left, x);
      right = Math.max(right, x + form.width);
    }
    pen += metrics[0] ?? 0;
  }
  return right > left ? { parts, middle: (left + right) / 2, width: right - left } : null;
}

// The actual ink span at a cap height of one. A complete unsupported line
// uses its caller's native shaping fallback, including scripts with joining.
export const measureSign: SignMeasure = text => {
  return (layout(text)?.width || 0) / capUnits;
};

// (x,y,z) centers the baseline on the mounting plane; reverse faces -Z.
// Fit width and height with one scale so a wide name keeps its letterforms.
export const drawSignLine: SignDraw = (mesh, text, { x=0, y=0, z=0, height=1, width=Infinity, depth,
  face="#f2db9c", side="#815649", reverse=false } = {}) => {
  const line = layout(text, true);
  if (!line || !line.parts || !Number.isFinite(height) || height <= 0 || !(width > 0)) return 0;
  const scale = Math.min(height / capUnits, width / line.width);
  const extrusion = depth ?? scale * capUnits * .14;
  if (!Number.isFinite(extrusion) || extrusion < 0) return 0;
  const direction = reverse ? -1 : 1, frontZ = z + direction * extrusion;
  for (const { form, x: dx, y: dy } of line.parts) {
    const front: Point[] = [], rear: Point[] = [];
    for (let i = 0; i < form.xy.length; i += 2) {
      const px = x + direction * (dx + byte(form.xy, i) - line.middle) * scale;
      const py = y + (dy + byte(form.xy, i+1)) * scale;
      front.push([px, py, frontZ]);
      if (extrusion) rear.push([px, py, z]);
    }
    for (const polygon of form.caps) {
      mesh.face(Array.from(polygon, index => vertex(front, index)), face);
      if (extrusion) mesh.face(Array.from(polygon, index => vertex(rear, index)).reverse(), side, .82);
    }
    if (!extrusion) continue;
    let start = 0;
    for (const length of form.rings) {
      const end = start + length;
      for (let i = start; i < end; i++) {
        const next = i + 1 === end ? start : i + 1;
        mesh.face([vertex(rear, i), vertex(rear, next), vertex(front, next), vertex(front, i)], side,
          byte(form.edgeLight[reverse ? 1 : 0], i) / 255);
      }
      start = end;
    }
  }
  return line.width * scale;
};
