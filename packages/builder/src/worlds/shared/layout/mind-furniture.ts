// The furniture of a robot mind's compartments, and the footprint its head is sized to.
import { illuminated } from "./city-solids.ts";
import type { MeshSink } from "./city-solids.ts";
import { chair } from "./city-interiors.ts";

export const glow = illuminated("#a8efe2");

// A mind building: the footprint the head is sized to.
export interface HeadBounds { width: number; depth: number }

export function headRadii(b: HeadBounds): [number, number] {
  return [b.width / 2 + 1.9, b.depth / 2 + 1.9];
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
