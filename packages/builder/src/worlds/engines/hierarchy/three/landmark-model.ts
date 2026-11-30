// The landmark models of the hierarchy graph: one small building per group kind, as faces in the
// group's local space (x across, y up, z deep) with their material names. Windows belong to their wall.
import { palettes } from "../../../../ui/index.ts";

export type Vec3 = readonly [number, number, number];
export type Surface = "roof" | "wall" | "side" | "ridge" | "trim" | "base" | "ground" | "paving" | "glass" | "lit" | "brick" | "wood";
export interface Polygon { vertices: Vec3[]; material: Surface }
export interface Face extends Polygon { marks: Polygon[] }

const models = new Map<string, Face[]>();

function build(kind: string): Face[] {
  const faces: Face[] = [];
  const face = (vertices: Vec3[], material: Surface): Face => {
    const f = { vertices, material, marks: [] };
    faces.push(f);
    return f;
  };
  function prism(rim: [number, number][], y: number, height: number, top: Surface = "roof", walls: Surface[] = ["wall", "side"]): Face[] {
    const ring = (level: number): Vec3[] => rim.map(([x, z]) => [x, level, z]);
    const bottom = ring(y), upper = ring(y + height);
    const sides = rim.map((_, i) => {
      const j = (i + 1) % rim.length;
      return face([bottom[i]!, bottom[j]!, upper[j]!, upper[i]!], walls[i % walls.length]!);
    });
    face(upper, top);
    return sides;
  }
  function block(x: number, z: number, w: number, d: number, base: number, h: number, top: Surface = "roof", walls?: Surface[], windows = 0): void {
    const rim: [number, number][] = [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
    const sides = prism(rim, base, h, top, walls);
    if (!windows) return;
    sides.forEach((side, i) => {
      const [ax, az] = rim[i]!, [bx, bz] = rim[(i + 1) % 4]!;
      const cols = Math.max(1, Math.floor(Math.hypot(bx - ax, bz - az) / 4.4));
      for (let row = 0; row < windows; row++)
        for (let col = 0; col < cols; col++) {
          const u = (col + 0.24) / cols, v = (col + 0.72) / cols;
          const y = base + 2 + ((h - 3) * row) / windows, tall = Math.min(2.6, ((h - 3) / windows) * 0.55);
          const p = (t: number, level: number): Vec3 => [ax + (bx - ax) * t, level, az + (bz - az) * t];
          side.marks.push({ material: (row + 2 * col + i) % 5 === 0 ? "lit" : "glass", vertices: [p(u, y), p(v, y), p(v, y + tall), p(u, y + tall)] });
        }
    });
  }
  function round(x: number, z: number, radius: number, bottom: number, h: number, sides: number, material: Surface): void {
    const rim = Array.from({ length: sides }, (_, i): [number, number] =>
      [x + radius * Math.cos((i * 2 * Math.PI) / sides), z + radius * Math.sin((i * 2 * Math.PI) / sides)]);
    prism(rim, bottom, h, material, ["side", "trim"]);
  }
  function gable(x: number, z: number, w: number, d: number, y: number, rise: number): void {
    const a: Vec3 = [x - 1, y, z - 1], b: Vec3 = [x + w + 1, y, z - 1], c: Vec3 = [x + w + 1, y, z + d + 1], e: Vec3 = [x - 1, y, z + d + 1];
    const u: Vec3 = [x + w / 2, y + rise, z - 1], v: Vec3 = [x + w / 2, y + rise, z + d + 1];
    face([a, b, u], "wall");
    face([e, c, v], "wall");
    face([a, e, v, u], "ridge");
    face([b, c, v, u], "roof");
  }
  prism([[-19, -12], [-13, -17], [13, -17], [19, -11], [19, 11], [13, 17], [-13, 17], [-19, 11]], -1, 2.3, "ground", ["base"]);
  if (kind === "house") {
    block(-10, -7, 19, 14, 1.3, 10, "roof", undefined, 1);
    gable(-10, -7, 19, 14, 11.3, 8);
    block(3, -4, 3, 3, 15, 5, "trim", ["brick"]);
    block(-3, 7, 5, 2, 1.3, 7, "wood", ["wood"]);
    block(-5, 9, 9, 3, 1.3, 1, "paving", ["base"]);
  } else if (kind === "school") {
    block(-16, -5, 31, 13, 1.3, 8, "roof", undefined, 1);
    block(-5, -8, 10, 15, 1.3, 14, "roof", undefined, 2);
    gable(-5, -8, 10, 15, 15.3, 5);
    block(-4, 7, 8, 4, 1.3, 4, "paving", ["wall"]);
  } else if (kind === "team" || kind === "members") {
    round(0, 0, 4, 1.3, 5, 10, "trim");
    round(0, 0, 9.2, 6.3, 1.8, 12, "wood");
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3, x = 13 * Math.cos(a), z = 13 * Math.sin(a);
      block(x - 2, z - 2, 4, 4, 1.3, 3, "trim", ["trim"]);
      block(x - 2.8, z - 2.8, 5.6, 5.6, 4.3, 2.3, "roof", ["side"]);
      block(x + 2.4 * Math.cos(a) - 2, z + 2.4 * Math.sin(a) - 1.1, 4, 2.2, 6, 3, "roof", ["side"]);
    }
    block(-3, -1, 4, 2.8, 8.1, 0.2, "lit", ["lit"]);
  } else if (kind === "office") {
    block(-10, -8, 14, 14, 1.3, 25, "roof", undefined, 4);
    block(-8, -6, 10, 10, 26.3, 2, "trim", ["side"]);
    block(4, -3, 8, 14, 1.3, 11, "roof", undefined, 2);
    block(-7, 6, 11, 4, 1.3, 4, "trim", ["glass"]);
  } else {
    const city = kind === "society", district = kind === "district";
    block(-16, -11, 12, 10, 1.3, city ? 22 : district ? 7 : 16, "roof", undefined, city ? 4 : 2);
    block(0, -10, 11, 11, 1.3, city ? 29 : district ? 11 : 21, "ridge", undefined, city ? 5 : 2);
    block(-12, 4, 12, 9, 1.3, city ? 12 : 7, "roof", undefined, 2);
    block(4, 5, 9, 7, 1.3, city ? 15 : 6, "paving", undefined, 1);
    if (city) block(4, -6, 2, 2, 30.3, 6, "lit", ["trim"]);
  }
  return faces;
}

export function landmarkFaces(kind: string): readonly Face[] {
  let faces = models.get(kind);
  if (!faces) models.set(kind, (faces = build(kind)));
  return faces;
}

// A group's colour as the hex of each surface.
export function surfaceColors(color: unknown): Record<Surface, string> {
  const palette = typeof color === "string" && Object.hasOwn(palettes, color) ? palettes[color as keyof typeof palettes] : palettes.green;
  return {
    roof: palette.light, wall: palette.face, side: palette.mid, ridge: palette.mid, trim: palette.deep,
    base: "#35484a", ground: "#687b70", paving: "#d8d7b9", glass: palette.ink, lit: "#ffe6a1", brick: "#956953", wood: "#d0b077",
  };
}
