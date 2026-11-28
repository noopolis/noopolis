import { illuminated } from "./city-mesh.js";

// The mind skin cuts a robot head open at brow level: the compartments sit on the
// cut, the face with its eyes and speaker grille stays whole below it, on the +Z
// side the camera faces. The building engine draws the floor and walls on top.
export const HEAD_DROP = 3.4;

export function robotHead(m, b) {
  const { width: w, depth: d } = b, x = w / 2, z = d / 2;
  const shell = "#9fb2b1", plate = "#c6d3cd", dark = "#46575b", trim = "#7f9595";
  const glow = illuminated("#a8efe2"), lamp = illuminated("#f3d58c");
  // Shoulders and neck carry the head above the floor of the scene.
  m.box(0, -HEAD_DROP - 1.6, 1, w + 7, 0.45, d + 6, "#39474b");
  m.box(0, -HEAD_DROP - 1.15, 0.4, w * 0.48, 1.2, d * 0.5, dark);
  for (let i = 0; i < 4; i++) m.box(0, -HEAD_DROP - 1.05 + i * 0.3, 0.4, w * 0.5, 0.06, d * 0.52, trim);
  // Jaw and face under the cut, slightly wider than the floor so the seam reads.
  m.box(0, -HEAD_DROP, 0, w + 0.9, HEAD_DROP + 0.2, d + 0.9, shell);
  m.box(0, -0.35, 0, w + 1.2, 0.5, d + 1.2, trim);
  const face = z + 0.46;
  m.box(0, -HEAD_DROP + 0.25, face, w * 0.86, HEAD_DROP - 0.75, 0.12, plate);
  for (const side of [-1, 1]) {
    // Each eye is a lit visor in a dark socket with a brow bar above it.
    m.box(side * w * 0.22, -1.75, face + 0.05, w * 0.26, 1.15, 0.12, dark);
    m.box(side * w * 0.22, -1.6, face + 0.12, w * 0.21, 0.82, 0.08, glow);
    m.box(side * w * 0.22, -0.48, face + 0.08, w * 0.3, 0.16, 0.14, trim);
    // Ear housings with a status lamp on each side of the head.
    m.box(side * (x + 0.78), -2.45, 0, 0.62, 2.1, d * 0.34, trim);
    m.box(side * (x + 1.12), -1.8, 0, 0.12, 0.42, 0.42, lamp);
  }
  // The persona's speaker grille: the one voice that leaves the head.
  m.box(0, -HEAD_DROP + 0.55, face + 0.05, w * 0.36, 0.78, 0.12, dark);
  for (let i = 0; i < 5; i++)
    m.box(0, -HEAD_DROP + 0.68 + i * 0.13, face + 0.12, w * 0.32, 0.05, 0.06, i % 2 ? lamp : "#b8c2bd");
  // An antenna rises from the back of the skull, behind the cutaway walls.
  m.box(0, 0.6, -z - 0.15, 0.22, 3.4, 0.22, dark);
  m.box(0, 4, -z - 0.15, 0.55, 0.55, 0.55, lamp);
  return { height: 4.6, depth: HEAD_DROP + 1.6 };
}
