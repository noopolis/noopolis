import { illuminated } from "./city-mesh.ts";
import type { CityMesh, MeshSink } from "./city-mesh.ts";
import { chair } from "./city-interiors.ts";
import { graphite, ringPoints, shell } from "./robot-body-geometry.ts";

// The mind skin is a giant version of the small robots' helmet: a rounded shell
// cut open at brow level, a face with visors and a speaker below the cut, ears,
// and a neck into shoulders. The compartments sit on the cut, inside the cranium.
export const HEAD_DROP = 5.8;
const squareness = 0.4;
const enamel = "#a9bdb9", inner = "#d9ddcf", rim = "#7d9392", socket = "#26383a";
const glow = illuminated("#a8efe2"), voice = illuminated("#f3d58c");

// A mind building: the footprint the head is sized to.
export interface HeadBounds { width: number; depth: number }
type Rim = readonly [number, number, number, number];

export function headRadii(b: HeadBounds): [number, number] {
  return [b.width / 2 + 1.9, b.depth / 2 + 1.9];
}

// Points on the head's rounded outline; v = +1 is the face.
function outline(a: number, c: number, y: number, sides = 48): Rim[] {
  return ringPoints(sides, squareness).map(([u, v]): Rim => [u * a, y, v * c, v]);
}

// Back of the skull stands tall behind the compartments; the brow at the face stays low.
const crown = (v: number): number => 0.95 + 4.6 * ((1 - v) / 2) ** 1.5;

function cranium(m: CityMesh, a: number, c: number): void {
  const base = 0.5, thick = 0.38;
  const outer = outline(a, c, base), core = outline(a - thick, c - thick, base);
  for (let j = 0; j < outer.length; j++) {
    const k = (j + 1) % outer.length;
    const [o0, o1, i0, i1] = [outer[j], outer[k], core[j], core[k]];
    if (!o0 || !o1 || !i0 || !i1) continue;
    const h0 = crown(o0[3]), h1 = crown(o1[3]);
    const up = (p: Rim, h: number): [number, number, number] => [p[0], h, p[2]];
    m.face([up(o0, base), up(o1, base), up(o1, h1), up(o0, h0)], enamel, 0.78 + 0.18 * Math.max(0, o0[3]));
    m.face([up(i1, base), up(i0, base), up(i0, h0), up(i1, h1)], inner, 0.9);
    m.face([up(o0, h0), up(o1, h1), up(i1, h1), up(i0, h0)], rim, 1.02);
  }
  // The deck between the floor and the shell, so the cut reads as one surface.
  m.face(outline(a - thick, c - thick, 0.69).map(p => p.slice(0, 3)), "#8fa29f", 0.95);
}

function face(m: CityMesh, a: number, c: number): void {
  const front = c - 0.12;
  for (const side of [-1, 1]) {
    // Visors in dark sockets, like the small robots' optics, under a brow bar.
    m.box(side * a * 0.31, -2.95, front, a * 0.44, 2.55, 0.36, socket);
    m.box(side * a * 0.31, -2.72, front + 0.22, a * 0.38, 2.1, 0.12, glow);
    m.box(side * a * 0.31 + side * 0.4, -2.2, front + 0.3, a * 0.11, 1.0, 0.06, illuminated("#effff8"));
    m.box(side * a * 0.31, -0.2, front + 0.12, a * 0.5, 0.24, 0.28, rim);
    // Ears: a dark ring around an enamel cap with a status lamp, as on the small robots.
    shell(m, "x", [
      [side * (a - 0.4), -2.2, -0.4, 1.9, 1.9], [side * (a + 0.3), -2.2, -0.4, 1.85, 1.85],
    ], graphite, 20, 0.85);
    shell(m, "x", [
      [side * (a + 0.28), -2.2, -0.4, 1.35, 1.35], [side * (a + 0.62), -2.2, -0.4, 1.12, 1.12],
    ], enamel, 20, 0.85);
    m.box(side * (a + 0.66), -1.85, -0.4, 0.1, 0.5, 0.5, voice);
  }
  // The persona's speaker: the only voice that leaves the head.
  m.box(0, -5.0, front, a * 0.62, 1.25, 0.36, socket);
  for (let i = 0; i < 5; i++) m.box(0, -4.86 + i * 0.22, front + 0.22, a * 0.56, 0.08, 0.1, i % 2 ? voice : "#b9c4bf");
}

export function robotHead(m: CityMesh, b: HeadBounds): { top: number; bottom: number } {
  const [a, c] = headRadii(b);
  // Shoulders, then a ribbed neck under the jaw.
  shell(m, "y", [
    [0, -HEAD_DROP - 2.5, 0.6, a * 1.32, c * 1.12], [0, -HEAD_DROP - 1.95, 0.6, a * 1.2, c * 1.02],
    [0, -HEAD_DROP - 1.55, 0.6, a * 0.62, c * 0.58],
  ], "#3c4a4e", 32, 0.55);
  shell(m, "y", [[0, -HEAD_DROP - 1.6, 0.2, a * 0.3, c * 0.32], [0, -HEAD_DROP + 0.2, 0.2, a * 0.28, c * 0.3]],
    graphite, 24, 0.7);
  for (let i = 0; i < 4; i++)
    shell(m, "y", [[0, -HEAD_DROP - 1.35 + i * 0.4, 0.2, a * 0.32, c * 0.34], [0, -HEAD_DROP - 1.25 + i * 0.4, 0.2, a * 0.32, c * 0.34]],
      "#6f8584", 24, 0.7);
  // Jaw to brow: a rounded block that tucks in under the chin.
  shell(m, "y", [
    [0, -HEAD_DROP, 0, a * 0.8, c * 0.78], [0, -HEAD_DROP + 0.55, 0, a * 0.95, c * 0.94],
    [0, -4.3, 0, a, c], [0, 0.5, 0, a, c],
  ], enamel, 48, squareness);
  face(m, a, c);
  cranium(m, a, c);
  // An antenna at the back of the skull with a lamp on top.
  m.box(0, crown(-1) - 0.1, -c + 0.2, 0.3, 2.4, 0.3, graphite);
  m.box(0, crown(-1) + 2.3, -c + 0.2, 0.7, 0.7, 0.7, voice);
  return { top: crown(-1) + 3, bottom: -HEAD_DROP - 2.5 };
}

// Each mind compartment holds a pod suited to whoever sits in it, around an ordinary
// seat so the robot sits exactly as it would on a chair.
export function mindPod(m: MeshSink, x: number, z: number, tint: string, person: { role?: string | null | undefined },
  heading?: number): void {
  const role = (person.role || "").toLowerCase();
  const shadow = role.includes("shadow"), persona = role.includes("persona");
  const shellColor = shadow ? "#3e3a4a" : persona ? "#c9a46a" : "#5e7f96";
  const lamp = illuminated(shadow ? "#f0a96a" : persona ? "#f3d58c" : "#9fdcf2");
  m.oval(x, 0.19, z, 1.15, 1.05, tint, 24);
  m.oval(x, 0.2, z, 0.95, 0.86, lamp, 24);
  m.oval(x, 0.205, z, 0.8, 0.72, "#2f3c3e", 24);
  chair(m, x, z, shellColor, heading);
  const back = z - 0.62;
  // A hooded shell for the shadow, a tall angular frame for the animus, a throne for the persona.
  const height = shadow ? 1.75 : persona ? 2.05 : 1.6;
  m.box(x, 0.2, back, 1.25, height, 0.16, shellColor);
  for (const side of [-1, 1]) m.box(x + side * 0.62, 0.2, back + 0.32, 0.12, height - 0.25, 0.72, shellColor);
  if (shadow) m.box(x, height + 0.05, back + 0.35, 1.37, 0.14, 0.86, shellColor);
  else if (persona) m.box(x, height + 0.2, back, 0.6, 0.32, 0.14, lamp);
  else for (const side of [-1, 1]) m.box(x + side * 0.5, height + 0.2, back, 0.12, 0.5, 0.12, lamp);
  // A small console in front shows what the occupant is thinking about.
  m.box(x + 0.85, 0.2, z + 0.25, 0.22, 0.72, 0.22, "#566b6a");
  m.box(x + 0.85, 0.9, z + 0.25, 0.42, 0.28, 0.06, lamp);
}

// The council's round table, with the chamber's ring of standing places around it.
export function councilTable(m: MeshSink, x: number, z: number, tint: string): [number, number, number] {
  m.oval(x, 0.19, z, 2.25, 1.95, tint, 32);
  m.box(x, 0.2, z, 0.42, 0.44, 0.42, "#8b7963");
  m.oval(x, 0.64, z, 1.2, 0.95, "#d2b184", 28);
  m.oval(x, 0.645, z, 0.5, 0.38, glow, 18);
  return [x, z, 1.9];
}
